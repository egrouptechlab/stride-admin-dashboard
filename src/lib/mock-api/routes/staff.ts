import { z } from "zod";
import { PERMISSIONS as P } from "../../auth/catalog";
import { hasPermission } from "../../auth/grants";
import { toE164Digits } from "../../phone";
import { type MockContext } from "../context";
import {
  envelope,
  idempotent,
  invalid,
  isCurrentVersion,
  newestFirst,
  sortedBy,
  nowIso,
  pageOf,
  pageParams,
  refused,
  writeAudit,
  type FieldProblem,
} from "../core";
import { maskMsisdn } from "../seed";
import { revokeMockTokensFor } from "../store";
import { personOf } from "./accounts";
import { type ApiEnvelope } from "@/types/api";
import type { MockStore, Person, UserAccount } from "@/types/db";

// Staff administration (contract → Staff and roles): psp.staff.manage, never on yourself.

const BACK_OFFICE = "BACK_OFFICE";
const USERNAME = /^[a-z0-9][a-z0-9._-]{2,59}$/;
const LIST_KEYS = new Set(["sort", "page", "pageSize", "search", "status", "from", "to"]);
type StaffRow = ReturnType<typeof staffView>;
// Sort fields (contract → Staff); anything else is 422.
const STAFF_SORTS = {
  username: (row: StaffRow) => row.username,
  created_at: (row: StaffRow) => row.created_at,
  status: (row: StaffRow) => row.status,
  updated_at: (row: StaffRow) => row.updated_at,
};
const SELF = "You can't change your own access. Ask another Admin.";

const name = (max: number) =>
  z.string().trim().min(1, "Required").max(max, `At most ${max} characters`);
const createBody = z.strictObject({
  first_name: name(80),
  middle_name: z.string().trim().max(80).nullish(),
  last_name: name(80),
  username: z.string(),
  email: z.string(),
  phone_number: z.string(),
});
const updateBody = z.strictObject({
  first_name: name(80).optional(),
  middle_name: z.string().trim().max(80).nullish(),
  last_name: name(80).optional(),
  email: z.string().optional(),
  phone_number: z.string().optional(),
  updated_at: z.string(),
});
const reason = z.string().trim().min(3, "At least 3 characters").max(255, "At most 255 characters");
const statusBody = z.strictObject({
  status: z.enum(["ACTIVE", "SUSPENDED"]),
  reason,
  updated_at: z.string(),
});
const resetBody = z.strictObject({ reason, updated_at: z.string() });
const channelBody = z.strictObject({
  channel: z.literal(BACK_OFFICE),
  status: z.enum(["ACTIVE", "BLOCKED"]),
  reason,
});

/** A Zod failure as the contract's field errors (or `UNKNOWN_FIELD`). */
function problems(error: z.ZodError): ApiEnvelope<unknown> {
  const unknown = error.issues.find((issue) => issue.code === "unrecognized_keys");
  if (unknown)
    return refused(422, "UNKNOWN_FIELD", "This request has a field the route doesn't accept");
  return invalid(
    error.issues.map((issue) => ({
      field: String(issue.path[0] ?? "body"),
      message: issue.message,
    }))
  );
}

/** A staff account as the contract returns it: masked phone, roles, channel access. */
function staffView(store: MockStore, account: UserAccount) {
  const person = personOf(store, account);
  const roleIds = store.role_assignment
    .filter((row) => row.user_account_id === account.id && !row.is_deleted)
    .map((row) => row.role_id);
  return {
    id: account.id,
    username: account.username,
    first_name: person.first_name,
    middle_name: person.middle_name,
    last_name: person.last_name,
    email: person.email,
    phone_number_masked: person.phone_number ? maskMsisdn(person.phone_number) : null,
    status: account.status,
    status_description: account.status_description,
    roles: roleIds
      .map((id) => store.role.find((role) => role.id === id && !role.is_deleted))
      .filter((role) => role !== undefined)
      .map((role) => ({ code: role.code, name: role.name })),
    channel_access: store.user_channel_access
      .filter((row) => row.user_account_id === account.id && !row.is_deleted)
      .map((row) => ({
        channel: row.channel,
        status: row.status,
        status_description: row.status_description,
      })),
    created_at: account.created_at,
    updated_at: account.updated_at,
  };
}

const staffAccount = (store: MockStore, id: number) =>
  store.user_account.find((row) => row.id === id && row.user_type === "STAFF" && !row.is_deleted);

/** Email and phone in stored form, or the fields at fault. */
function contacts(input: { email?: string; phone_number?: string }) {
  const errors: FieldProblem[] = [];
  let email: string | undefined;
  let phone: string | undefined;
  if (input.email !== undefined) {
    email = input.email.trim().toLowerCase();
    if (!z.email().safeParse(email).success || email.length > 254)
      errors.push({ field: "email", message: "Enter a valid email address" });
  }
  if (input.phone_number !== undefined) {
    phone = toE164Digits(input.phone_number);
    if (!phone) errors.push({ field: "phone_number", message: "Enter a valid phone number" });
  }
  return { email, phone, errors };
}

/** Whether another staff account already uses this person. */
const hasStaffAccount = (store: MockStore, person: Person | undefined, except?: number) =>
  Boolean(
    person &&
    store.user_account.some(
      (row) =>
        row.person_id === person.id &&
        row.user_type === "STAFF" &&
        !row.is_deleted &&
        row.id !== except
    )
  );

function bump(account: UserAccount) {
  account.updated_at = nowIso();
}

export function handleStaff(ctx: MockContext): ApiEnvelope<unknown> | undefined {
  const { parts, request, store, grants } = ctx;
  if (parts[0] !== "users") return undefined;
  if (!hasPermission(grants, P.staffManage)) return envelope(403);
  if (parts.length === 1)
    return request.method === "GET"
      ? list(ctx)
      : request.method === "POST"
        ? create(ctx)
        : envelope(422);

  const account = staffAccount(store, Number(parts[1]));
  if (!account) return envelope(404);
  const self = account.id === ctx.userId;
  const body = request.body;
  const once = (write: () => ApiEnvelope<unknown>) =>
    idempotent(store, ctx.userId, request.idempotencyKey, { path: ctx.url.pathname, body }, write);

  if (parts.length === 2) {
    if (request.method === "GET") return envelope(200, staffView(store, account));
    if (request.method === "PATCH") return once(() => update(ctx, account));
    return envelope(422);
  }
  if (parts[2] === "status" && parts.length === 3 && request.method === "POST")
    return self ? refused(403, "SELF_ACCESS", SELF) : once(() => setStatus(ctx, account));
  if (parts[2] === "roles" && parts.length === 3 && request.method === "POST")
    return self ? refused(403, "SELF_ACCESS", SELF) : once(() => assignRole(ctx, account));
  if (parts[2] === "roles" && parts.length === 4 && request.method === "DELETE")
    return self
      ? refused(403, "SELF_ACCESS", SELF)
      : once(() => removeRole(ctx, account, decodeURIComponent(parts[3])));
  if (parts[2] === "channel-access" && parts.length === 3 && request.method === "POST")
    return self ? refused(403, "SELF_ACCESS", SELF) : once(() => setChannel(ctx, account));
  if (parts[2] === "reset-credentials" && parts.length === 3 && request.method === "POST")
    return self ? refused(403, "SELF_ACCESS", SELF) : once(() => resetCredentials(ctx, account));
  return envelope(422);
}

/**
 * `POST /users/:id/reset-credentials` (identity UserController): a new initial password goes to
 * the person, every session ends and they must set their own password at the next sign-in.
 */
function resetCredentials(ctx: MockContext, account: UserAccount): ApiEnvelope<unknown> {
  const { store, request } = ctx;
  const parsed = resetBody.safeParse(request.body);
  if (!parsed.success) return problems(parsed.error);
  if (!isCurrentVersion(parsed.data.updated_at, account.updated_at))
    return envelope(409, staffView(store, account), undefined, { errorCode: "STALE_VERSION" });
  if (account.status !== "ACTIVE")
    return invalid([{ field: "status", message: "Only an active account can be reset" }]);
  account.password_change_required = true;
  bump(account);
  revokeMockTokensFor(account.id);
  writeAudit(store, {
    user_account_id: ctx.userId,
    action: "STAFF_CREDENTIALS_RESET",
    entity_type: "user_account",
    entity_id: account.id,
    old_values: null,
    new_values: { reason: parsed.data.reason, password_change_required: true },
  });
  return envelope(200, staffView(store, account), "New initial credentials sent");
}

function list({ store, query }: MockContext): ApiEnvelope<unknown> {
  const paging = pageParams(query);
  if (!paging || [...query.keys()].some((key) => !LIST_KEYS.has(key))) return envelope(422);
  const search = query.get("search")?.trim().toLowerCase();
  const from = query.get("from") ? Date.parse(query.get("from")!) : null;
  const to = query.get("to") ? Date.parse(query.get("to")!) : null;
  if (Number.isNaN(from) || Number.isNaN(to)) return envelope(422);
  const rows = store.user_account
    .filter((row) => row.user_type === "STAFF" && !row.is_deleted)
    .map((row) => staffView(store, row))
    .filter((row) => !query.get("status") || row.status === query.get("status"))
    .filter((row) => from === null || Date.parse(row.created_at) >= from)
    .filter((row) => to === null || Date.parse(row.created_at) < to)
    // Identity's search: the username's start, nothing else.
    .filter((row) => !search || row.username.toLowerCase().startsWith(search))
    .sort(newestFirst);
  const sorted = sortedBy(rows, query, STAFF_SORTS, newestFirst);
  if (!sorted) return envelope(422, null, "The list can't be sorted by that");
  const everyone = store.user_account.filter((row) => row.user_type === "STAFF" && !row.is_deleted);
  return envelope(200, {
    ...pageOf(sorted, paging.page, paging.pageSize),
    totals: everyone.reduce<Record<string, number>>((counts, row) => {
      counts[row.status] = (counts[row.status] ?? 0) + 1;
      return counts;
    }, {}),
  });
}

function create(ctx: MockContext): ApiEnvelope<unknown> {
  const { store, request } = ctx;
  return idempotent(
    store,
    ctx.userId,
    request.idempotencyKey,
    { path: "/users", body: request.body },
    () => {
      const parsed = createBody.safeParse(request.body);
      if (!parsed.success) return problems(parsed.error);
      const input = parsed.data;
      const username = input.username.trim().toLowerCase();
      const { email, phone, errors } = contacts(input);
      if (!USERNAME.test(username))
        errors.push({
          field: "username",
          message: "3–60 lower-case letters, digits, dots, dashes or underscores",
        });
      if (errors.length) return invalid(errors);

      const duplicates: FieldProblem[] = [];
      if (store.user_account.some((row) => row.username === username && !row.is_deleted))
        duplicates.push({ field: "username", message: "Already in use" });
      const byEmail = store.person.find((row) => !row.is_deleted && row.email === email);
      const byPhone = store.person.find((row) => !row.is_deleted && row.phone_number === phone);
      if (hasStaffAccount(store, byEmail))
        duplicates.push({ field: "email", message: "Already in use" });
      if (hasStaffAccount(store, byPhone) || (byEmail && byPhone && byEmail.id !== byPhone.id))
        duplicates.push({ field: "phone_number", message: "Already in use" });
      if (duplicates.length)
        return invalid(duplicates, "DUPLICATE", "Some details are already in use");

      const now = nowIso();
      // An existing person is reused, never duplicated (spec ONB-03, ONB-09).
      let person = byEmail ?? byPhone;
      if (!person) {
        person = {
          id: Math.max(0, ...store.person.map((row) => row.id)) + 1,
          first_name: input.first_name,
          middle_name: input.middle_name || null,
          last_name: input.last_name,
          phone_number: phone ?? null,
          email: email ?? null,
          is_deleted: false,
          created_at: now,
          updated_at: now,
        };
        store.person.push(person);
      }
      const account: UserAccount = {
        id: Math.max(0, ...store.user_account.map((row) => row.id)) + 1,
        user_type: "STAFF",
        person_id: person.id,
        username,
        password_change_required: false,
        status: "PENDING",
        status_description: "Invited; waiting for a first password",
        is_deleted: false,
        created_at: now,
        updated_at: now,
      };
      store.user_account.push(account);
      writeAudit(store, {
        user_account_id: ctx.userId,
        action: "STAFF_CREATED",
        entity_type: "user_account",
        entity_id: account.id,
        new_values: { username, email, phone_number: phone, status: "PENDING" },
      });
      return envelope(201, staffView(store, account), "User created; a set-password code was sent");
    }
  );
}

function update(ctx: MockContext, account: UserAccount): ApiEnvelope<unknown> {
  const { store, request } = ctx;
  const parsed = updateBody.safeParse(request.body);
  if (!parsed.success) return problems(parsed.error);
  const input = parsed.data;
  if (!isCurrentVersion(input.updated_at, account.updated_at))
    return envelope(409, staffView(store, account), undefined, { errorCode: "STALE_VERSION" });
  const { email, phone, errors } = contacts(input);
  if (errors.length) return invalid(errors);
  const person = personOf(store, account);
  const duplicates: FieldProblem[] = [];
  if (
    email &&
    store.person.some((row) => row.id !== person.id && !row.is_deleted && row.email === email)
  )
    duplicates.push({ field: "email", message: "Already in use" });
  if (
    phone &&
    store.person.some(
      (row) => row.id !== person.id && !row.is_deleted && row.phone_number === phone
    )
  )
    duplicates.push({ field: "phone_number", message: "Already in use" });
  if (duplicates.length) return invalid(duplicates, "DUPLICATE", "Some details are already in use");

  const before = staffView(store, account);
  if (input.first_name !== undefined) person.first_name = input.first_name;
  if (input.middle_name !== undefined) person.middle_name = input.middle_name || null;
  if (input.last_name !== undefined) person.last_name = input.last_name;
  if (email !== undefined) person.email = email;
  if (phone !== undefined) person.phone_number = phone;
  person.updated_at = nowIso();
  bump(account);
  const after = staffView(store, account);
  const changed = (
    ["first_name", "middle_name", "last_name", "email", "phone_number_masked"] as const
  ).filter((key) => before[key] !== after[key]);
  writeAudit(store, {
    user_account_id: ctx.userId,
    action: "STAFF_UPDATED",
    entity_type: "user_account",
    entity_id: account.id,
    old_values: Object.fromEntries(changed.map((key) => [key, before[key]])),
    new_values: Object.fromEntries(changed.map((key) => [key, after[key]])),
  });
  return envelope(200, after, "User details saved");
}

function setStatus(ctx: MockContext, account: UserAccount): ApiEnvelope<unknown> {
  const { store, request } = ctx;
  const parsed = statusBody.safeParse(request.body);
  if (!parsed.success) return problems(parsed.error);
  const { status, reason: why, updated_at } = parsed.data;
  if (!isCurrentVersion(updated_at, account.updated_at))
    return envelope(409, staffView(store, account), undefined, { errorCode: "STALE_VERSION" });
  if (account.status === status)
    return invalid([{ field: "status", message: `Already ${status.toLowerCase()}` }]);
  if (status === "ACTIVE" && account.status === "PENDING")
    return invalid([
      {
        field: "status",
        message: "An invited account becomes active when its owner sets a password",
      },
    ]);
  const previous = account.status;
  account.status = status;
  account.status_description = why;
  bump(account);
  if (status === "SUSPENDED") revokeMockTokensFor(account.id);
  writeAudit(store, {
    user_account_id: ctx.userId,
    action: "STAFF_STATUS_CHANGED",
    entity_type: "user_account",
    entity_id: account.id,
    old_values: { status: previous },
    new_values: { status, status_description: why },
  });
  return envelope(
    200,
    staffView(store, account),
    status === "SUSPENDED" ? "Account suspended" : "Account reactivated"
  );
}

function assignRole(ctx: MockContext, account: UserAccount): ApiEnvelope<unknown> {
  const { store, request } = ctx;
  const code = (request.body as { role_code?: unknown } | null)?.role_code;
  const role = store.role.find((row) => row.code === code && !row.is_deleted);
  if (!role) return invalid([{ field: "role_code", message: "Choose a platform role" }]);
  if (role.audience !== "STAFF")
    return refused(
      422,
      "STAFF_ROLE_ONLY",
      `${role.name} is a merchant role and can't be given to staff`
    );
  const existing = store.role_assignment.find(
    (row) => row.user_account_id === account.id && row.role_id === role.id
  );
  if (existing && !existing.is_deleted)
    return invalid(
      [{ field: "role_code", message: "Already assigned" }],
      "DUPLICATE",
      "That role is already assigned"
    );
  const now = nowIso();
  // Re-adding a removed role restores its row (spec rule 10).
  if (existing) {
    existing.is_deleted = false;
    existing.updated_at = now;
  } else
    store.role_assignment.push({
      id: Math.max(0, ...store.role_assignment.map((row) => row.id)) + 1,
      role_id: role.id,
      user_account_id: account.id,
      is_deleted: false,
      created_at: now,
      updated_at: now,
    });
  bump(account);
  writeAudit(store, {
    user_account_id: ctx.userId,
    action: "STAFF_ROLE_ASSIGNED",
    entity_type: "user_account",
    entity_id: account.id,
    new_values: { role_code: role.code },
  });
  return envelope(200, staffView(store, account), `${role.name} assigned`);
}

function removeRole(ctx: MockContext, account: UserAccount, code: string): ApiEnvelope<unknown> {
  const { store } = ctx;
  const role = store.role.find((row) => row.code === code && !row.is_deleted);
  const assignment =
    role &&
    store.role_assignment.find(
      (row) => row.user_account_id === account.id && row.role_id === role.id && !row.is_deleted
    );
  if (!role || !assignment) return envelope(404);
  assignment.is_deleted = true;
  assignment.updated_at = nowIso();
  bump(account);
  writeAudit(store, {
    user_account_id: ctx.userId,
    action: "STAFF_ROLE_REMOVED",
    entity_type: "user_account",
    entity_id: account.id,
    old_values: { role_code: role.code },
  });
  return envelope(200, staffView(store, account), `${role.name} removed`);
}

function setChannel(ctx: MockContext, account: UserAccount): ApiEnvelope<unknown> {
  const { store, request } = ctx;
  const parsed = channelBody.safeParse(request.body);
  if (!parsed.success) return problems(parsed.error);
  const { channel, status, reason: why } = parsed.data;
  const now = nowIso();
  let row = store.user_channel_access.find(
    (access) => access.user_account_id === account.id && access.channel === channel
  );
  const previous = row && !row.is_deleted ? row.status : "ACTIVE";
  if (previous === status)
    return invalid([{ field: "status", message: `Already ${status.toLowerCase()}` }]);
  if (!row) {
    row = {
      id: Math.max(0, ...store.user_channel_access.map((access) => access.id)) + 1,
      user_account_id: account.id,
      channel,
      status,
      status_description: why,
      is_deleted: false,
      created_at: now,
      updated_at: now,
    };
    store.user_channel_access.push(row);
  } else
    Object.assign(row, { status, status_description: why, is_deleted: false, updated_at: now });
  bump(account);
  if (status === "BLOCKED") revokeMockTokensFor(account.id);
  writeAudit(store, {
    user_account_id: ctx.userId,
    action: status === "BLOCKED" ? "CHANNEL_BLOCKED" : "CHANNEL_UNBLOCKED",
    entity_type: "user_account",
    entity_id: account.id,
    old_values: { channel, status: previous },
    new_values: { channel, status, status_description: why },
  });
  return envelope(
    200,
    staffView(store, account),
    status === "BLOCKED" ? "Back office access blocked" : "Back office access restored"
  );
}
