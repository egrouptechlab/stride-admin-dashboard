import { z } from "zod";
import { PERMISSIONS as P } from "../../auth/catalog";
import { toE164Digits } from "../../phone";
import { type MockContext } from "../context";
import { envelope, invalid, isCurrentVersion, nowIso, refused, type FieldProblem } from "../core";
import { featureRows } from "../merchant-state";
import { revokeMockTokensFor } from "../store";
import { personOf } from "./accounts";
import { audit, nextId, problems, reason } from "./merchant-common";
import {
  API_CLIENT_ROLE_CODES,
  MERCHANT_ROLE_CODES,
  TOKEN_TTL_MAX,
  TOKEN_TTL_MIN,
  isCidr,
} from "@/features/merchants/rules";
import { type ApiEnvelope } from "@/types/api";
import type {
  ApiClientRow,
  MockStore,
  Organisation,
  OrganisationUser,
  Person,
  UserAccount,
} from "@/types/db";

// Merchant users and API keys (spec ONB-09, ONB-10; contract → Onboarding setup and access).
// Merchant roles are assigned per merchant (role_assignment.organisation_id).

type Once = (
  write: () => ApiEnvelope<unknown>,
  remember?: (reply: ApiEnvelope<unknown>) => ApiEnvelope<unknown>
) => ApiEnvelope<unknown>;
type Can = (code: string) => boolean;

const ROLE_ORDER: readonly string[] = MERCHANT_ROLE_CODES;
/** How long a rotated-out secret keeps working (contract → Onboarding setup and access). */
export const SECRET_CHANGEOVER_MS = 24 * 3600_000;

const stale = (fresh: unknown) => envelope(409, fresh, undefined, { errorCode: "STALE_VERSION" });

const roleOptions = (store: MockStore, allowed: readonly string[]) =>
  store.role
    .filter((role) => allowed.includes(role.code) && !role.is_deleted)
    .sort((a, b) => ROLE_ORDER.indexOf(a.code) - ROLE_ORDER.indexOf(b.code))
    .map((role) => ({ code: role.code, name: role.name, description: role.description }));

/** Role codes held at this merchant, by a user or an API client. */
function rolesAt(
  store: MockStore,
  organisationId: number,
  holder: { user_account_id?: number; api_client_id?: number }
) {
  return store.role_assignment
    .filter(
      (row) =>
        !row.is_deleted &&
        row.organisation_id === organisationId &&
        (holder.user_account_id !== undefined
          ? row.user_account_id === holder.user_account_id
          : row.api_client_id === holder.api_client_id)
    )
    .map((row) => store.role.find((role) => role.id === row.role_id)?.code)
    .filter((code): code is string => Boolean(code))
    .sort((a, b) => ROLE_ORDER.indexOf(a) - ROLE_ORDER.indexOf(b));
}

/** Makes the holder's roles at this merchant exactly `codes`, leaving other merchants alone. */
function setRoles(
  store: MockStore,
  organisationId: number,
  holder: { user_account_id?: number; api_client_id?: number },
  codes: readonly string[]
) {
  const now = nowIso();
  const mine = (row: MockStore["role_assignment"][number]) =>
    row.organisation_id === organisationId &&
    (holder.user_account_id !== undefined
      ? row.user_account_id === holder.user_account_id
      : row.api_client_id === holder.api_client_id);
  for (const row of store.role_assignment) {
    if (!mine(row) || row.is_deleted) continue;
    const code = store.role.find((role) => role.id === row.role_id)?.code;
    if (!code || !codes.includes(code)) Object.assign(row, { is_deleted: true, updated_at: now });
  }
  for (const code of codes) {
    const role = store.role.find((item) => item.code === code)!;
    const existing = store.role_assignment.find((row) => mine(row) && row.role_id === role.id);
    if (existing) Object.assign(existing, { is_deleted: false, updated_at: now });
    else
      store.role_assignment.push({
        id: nextId(store.role_assignment),
        role_id: role.id,
        user_account_id: holder.user_account_id ?? null,
        api_client_id: holder.api_client_id ?? null,
        organisation_id: organisationId,
        is_deleted: false,
        created_at: now,
        updated_at: now,
      });
  }
}

/** Refuses role codes outside `allowed`: staff roles with MERCHANT_ROLE_ONLY. */
function roleProblems(
  codes: readonly string[],
  allowed: readonly string[],
  outside: string
): ApiEnvelope<unknown> | null {
  if (!codes.length) return invalid([{ field: "roles", message: "Choose at least one role" }]);
  if (codes.some((code) => !(MERCHANT_ROLE_CODES as readonly string[]).includes(code)))
    return invalid(
      [{ field: "roles", message: "Merchant roles only" }],
      "MERCHANT_ROLE_ONLY",
      "Back office roles can never be given to a merchant's users or apps"
    );
  if (codes.some((code) => !allowed.includes(code)))
    return invalid([{ field: "roles", message: outside }]);
  return null;
}

// ---------- Users (ONB-09) ----------

const linksOf = (store: MockStore, organisationId: number) =>
  store.organisation_user.filter(
    (row) => row.organisation_id === organisationId && !row.is_deleted
  );

function invitedBy(store: MockStore, link: OrganisationUser) {
  const row = store.audit_log
    .filter(
      (entry) =>
        entry.action === "MERCHANT_USER_INVITED" &&
        entry.organisation_id === link.organisation_id &&
        entry.new_values?.organisation_user_id === link.id
    )
    .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id)[0];
  if (!row?.user_account_id) return null;
  const account = store.user_account.find((user) => user.id === row.user_account_id);
  if (!account) return null;
  const person = personOf(store, account);
  return { id: account.id, name: `${person.first_name} ${person.last_name}`, at: row.created_at };
}

function userView(store: MockStore, link: OrganisationUser) {
  const account = store.user_account.find((row) => row.id === link.user_account_id)!;
  const person = personOf(store, account);
  const lock = store.failedLogins.get(`user:${account.id}`);
  return {
    id: link.id,
    user_account_id: account.id,
    person_id: person.id,
    first_name: person.first_name,
    middle_name: person.middle_name,
    last_name: person.last_name,
    email: person.email,
    phone_number: person.phone_number,
    job_title: link.job_title,
    status: link.status,
    status_description: link.status_description,
    account_status: account.status,
    locked: (lock?.lockedUntil ?? 0) > Date.now(),
    password_change_required: account.password_change_required,
    // The owner is the person linked to the merchant as a beneficial owner (decided 2026-11-12).
    owner: store.organisation_person.some(
      (row) =>
        row.organisation_id === link.organisation_id &&
        row.person_id === person.id &&
        row.relationship === "BENEFICIAL_OWNER" &&
        !row.is_deleted
    ),
    roles: rolesAt(store, link.organisation_id, { user_account_id: account.id }),
    invited_by: invitedBy(store, link),
    created_at: link.created_at,
    updated_at: link.updated_at,
  };
}

const usersView = (store: MockStore, organisation: Organisation) => ({
  items: linksOf(store, organisation.id)
    .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id - b.id)
    .map((link) => userView(store, link)),
  roles: roleOptions(store, MERCHANT_ROLE_CODES),
});

const name = (max: number) =>
  z.string().trim().min(1, "Required").max(max, `At most ${max} characters`);
const inviteInput = z.strictObject({
  first_name: name(80),
  middle_name: z.string().trim().max(80).nullish(),
  last_name: name(80),
  email: z.string().trim(),
  phone_number: z.string().trim().nullish(),
  job_title: z.string().trim().max(80, "At most 80 characters").nullish(),
  roles: z.array(z.string()).max(4),
});

function invite(ctx: MockContext, organisation: Organisation): ApiEnvelope<unknown> {
  const { store } = ctx;
  const parsed = inviteInput.safeParse(ctx.request.body);
  if (!parsed.success) return problems(parsed.error);
  const input = parsed.data;
  const codes = [...new Set(input.roles)];
  const errors: FieldProblem[] = [];
  const email = input.email.toLowerCase();
  if (!z.email().safeParse(email).success)
    errors.push({
      field: "email",
      message: "Enter a valid email address: the invitation goes there",
    });
  const phone = input.phone_number ? toE164Digits(input.phone_number) : null;
  if (input.phone_number && !phone)
    errors.push({ field: "phone_number", message: "Enter a valid phone number" });
  if (errors.length) return invalid(errors);
  const refusal = roleProblems(codes, MERCHANT_ROLE_CODES, "Merchant roles only");
  if (refusal) return refusal;

  const now = nowIso();
  // An existing person with the same phone or email is reused, never duplicated (ONB-09).
  const known = store.person.find(
    (row) => !row.is_deleted && (row.email === email || (phone && row.phone_number === phone))
  );
  const person: Person = known ?? {
    id: nextId(store.person),
    first_name: input.first_name,
    middle_name: input.middle_name || null,
    last_name: input.last_name,
    phone_number: phone ?? null,
    email,
    id_type: null,
    id_number: null,
    is_deleted: false,
    created_at: now,
    updated_at: now,
  };
  if (!known) store.person.push(person);
  let account: UserAccount | undefined = store.user_account.find(
    (row) => row.person_id === person.id && row.user_type === "ORGANISATION_USER" && !row.is_deleted
  );
  if (!account) {
    account = {
      id: nextId(store.user_account),
      user_type: "ORGANISATION_USER",
      person_id: person.id,
      username: person.email ?? email,
      password_change_required: false,
      status: "PENDING",
      status_description: null,
      is_deleted: false,
      created_at: now,
      updated_at: now,
    };
    store.user_account.push(account);
  }
  const existing = store.organisation_user.find(
    (row) => row.organisation_id === organisation.id && row.user_account_id === account.id
  );
  if (existing && !existing.is_deleted)
    return invalid([{ field: "email", message: "Already a user of this merchant" }], "DUPLICATE");
  let link: OrganisationUser;
  if (existing) {
    // Re-inviting someone removed restores their link (rule 10).
    link = Object.assign(existing, {
      job_title: input.job_title || null,
      status: "INVITED",
      status_description: null,
      is_deleted: false,
      updated_at: now,
    });
  } else {
    link = {
      id: nextId(store.organisation_user),
      organisation_id: organisation.id,
      user_account_id: account.id,
      job_title: input.job_title || null,
      status: "INVITED",
      status_description: null,
      is_deleted: false,
      created_at: now,
      updated_at: now,
    };
    store.organisation_user.push(link);
  }
  setRoles(store, organisation.id, { user_account_id: account.id }, codes);
  audit(ctx, organisation.id, "MERCHANT_USER_INVITED", {
    organisation_user_id: link.id,
    user_account_id: account.id,
    roles: codes,
  });
  return envelope(
    201,
    { id: link.id, user: userView(store, link) },
    `${person.first_name} ${person.last_name} invited`
  );
}

const userUpdate = z.strictObject({
  roles: z.array(z.string()).max(4).optional(),
  job_title: z.string().trim().max(80, "At most 80 characters").nullish(),
  updated_at: z.string(),
});

function updateUser(
  ctx: MockContext,
  organisation: Organisation,
  link: OrganisationUser
): ApiEnvelope<unknown> {
  const parsed = userUpdate.safeParse(ctx.request.body);
  if (!parsed.success) return problems(parsed.error);
  const input = parsed.data;
  if (!isCurrentVersion(input.updated_at, link.updated_at)) return stale(userView(ctx.store, link));
  const before = rolesAt(ctx.store, organisation.id, { user_account_id: link.user_account_id });
  if (input.roles) {
    const codes = [...new Set(input.roles)];
    const refusal = roleProblems(codes, MERCHANT_ROLE_CODES, "Merchant roles only");
    if (refusal) return refusal;
    setRoles(ctx.store, organisation.id, { user_account_id: link.user_account_id }, codes);
  }
  if (input.job_title !== undefined) link.job_title = input.job_title || null;
  link.updated_at = nowIso();
  audit(
    ctx,
    organisation.id,
    "MERCHANT_USER_ROLES_CHANGED",
    {
      organisation_user_id: link.id,
      roles: rolesAt(ctx.store, organisation.id, { user_account_id: link.user_account_id }),
    },
    { roles: before }
  );
  return envelope(200, { id: link.id }, "User saved");
}

const statusInput = z.strictObject({
  action: z.enum(["SUSPEND", "REACTIVATE"]),
  reason: z.string().nullish(),
  updated_at: z.string(),
});

function changeUserStatus(
  ctx: MockContext,
  organisation: Organisation,
  link: OrganisationUser
): ApiEnvelope<unknown> {
  const parsed = statusInput.safeParse(ctx.request.body);
  if (!parsed.success) return problems(parsed.error);
  const input = parsed.data;
  const why = reason.safeParse(input.reason ?? "");
  if (!why.success)
    return invalid([{ field: "reason", message: "Give a reason of at least 3 characters" }]);
  if (!isCurrentVersion(input.updated_at, link.updated_at)) return stale(userView(ctx.store, link));
  const suspend = input.action === "SUSPEND";
  if (suspend ? link.status === "SUSPENDED" : link.status !== "SUSPENDED")
    return invalid([{ field: "action", message: suspend ? "Already suspended" : "Not suspended" }]);
  Object.assign(link, {
    status: suspend ? "SUSPENDED" : "ACTIVE",
    status_description: suspend ? why.data : null,
    updated_at: nowIso(),
  });
  audit(ctx, organisation.id, suspend ? "MERCHANT_USER_SUSPENDED" : "MERCHANT_USER_REACTIVATED", {
    organisation_user_id: link.id,
    reason: why.data,
  });
  return envelope(200, { id: link.id }, suspend ? "User suspended" : "User reactivated");
}

function removeUser(
  ctx: MockContext,
  organisation: Organisation,
  link: OrganisationUser
): ApiEnvelope<unknown> {
  const now = nowIso();
  Object.assign(link, { is_deleted: true, updated_at: now });
  // This merchant's roles go with the link; the person, account and other merchants stay.
  setRoles(ctx.store, organisation.id, { user_account_id: link.user_account_id }, []);
  audit(ctx, organisation.id, "MERCHANT_USER_REMOVED", {
    organisation_user_id: link.id,
    user_account_id: link.user_account_id,
  });
  return envelope(200, null, "User removed from this merchant");
}

function unlock(
  ctx: MockContext,
  organisation: Organisation,
  link: OrganisationUser
): ApiEnvelope<unknown> {
  ctx.store.failedLogins.delete(`user:${link.user_account_id}`);
  audit(ctx, organisation.id, "MERCHANT_USER_UNLOCKED", { organisation_user_id: link.id });
  return envelope(200, null, "Account unlocked");
}

function forcePasswordChange(
  ctx: MockContext,
  organisation: Organisation,
  link: OrganisationUser
): ApiEnvelope<unknown> {
  const account = ctx.store.user_account.find((row) => row.id === link.user_account_id)!;
  Object.assign(account, { password_change_required: true, updated_at: nowIso() });
  audit(ctx, organisation.id, "MERCHANT_USER_PASSWORD_CHANGE_REQUIRED", {
    organisation_user_id: link.id,
  });
  return envelope(200, null, "They'll set a new password at their next sign-in");
}

/**
 * `POST .../users/:userId/resend-credentials` (identity MerchantUserController): a new initial
 * password for an active user, every session ended, and a password change due at sign-in.
 */
function resendCredentials(
  ctx: MockContext,
  organisation: Organisation,
  link: OrganisationUser
): ApiEnvelope<unknown> {
  const account = ctx.store.user_account.find((row) => row.id === link.user_account_id)!;
  if (account.status !== "ACTIVE" || link.status !== "ACTIVE")
    return envelope(422, null, "Only an active user can get new credentials");
  Object.assign(account, { password_change_required: true, updated_at: nowIso() });
  revokeMockTokensFor(account.id);
  audit(ctx, organisation.id, "MERCHANT_USER_CREDENTIALS_RESENT", {
    organisation_user_id: link.id,
  });
  return envelope(200, null, "New initial credentials sent");
}

// ---------- API keys (ONB-10) ----------

function clientView(store: MockStore, client: ApiClientRow) {
  return {
    id: client.id,
    name: client.name,
    environment: client.environment,
    client_key: client.client_key,
    allowed_ips: client.allowed_ips,
    access_token_ttl_seconds: client.access_token_ttl_seconds,
    roles: rolesAt(store, client.organisation_id, { api_client_id: client.id }),
    status: client.status,
    status_description: client.status_description,
    previous_secret_expires_at:
      client.previous_secret_expires_at &&
      Date.parse(client.previous_secret_expires_at) > Date.now()
        ? client.previous_secret_expires_at
        : null,
    last_used_at: client.last_used_at,
    created_at: client.created_at,
    updated_at: client.updated_at,
  };
}

const clientsView = (store: MockStore, organisation: Organisation) => ({
  items: store.api_client
    .filter((row) => row.organisation_id === organisation.id && !row.is_deleted)
    .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id)
    .map((row) => clientView(store, row)),
  roles: roleOptions(store, API_CLIENT_ROLE_CODES),
});

/** A random secret (base64url, 256 bits) and the stand-in for its argon2id hash. */
function newSecret() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const secret = Buffer.from(bytes).toString("base64url");
  return { secret, hash: `argon2id$mock$${crypto.randomUUID()}` };
}

/** Keeps a reply without its one-time secret, for idempotent replays. */
const withoutSecret = (reply: ApiEnvelope<unknown>): ApiEnvelope<unknown> => ({
  ...reply,
  data: { ...(reply.data as object), client_secret: null },
  message:
    "Already done. The secret is never shown twice: if it wasn't copied, rotate the key for a new one.",
});

const clientFields = {
  name: z.string().trim().min(1, "Required").max(100, "At most 100 characters"),
  allowed_ips: z.array(z.string().trim()).max(20, "At most 20 ranges").optional(),
  access_token_ttl_seconds: z.number().int("Whole seconds"),
  roles: z.array(z.string()).max(2),
};
const clientInput = z.strictObject({
  ...clientFields,
  environment: z.enum(["SANDBOX", "LIVE"]),
});
const clientUpdate = z.strictObject({
  name: clientFields.name.optional(),
  allowed_ips: clientFields.allowed_ips.optional(),
  access_token_ttl_seconds: clientFields.access_token_ttl_seconds.optional(),
  roles: clientFields.roles.optional(),
  updated_at: z.string(),
});

function clientProblems(input: {
  allowed_ips?: string[];
  access_token_ttl_seconds?: number;
}): FieldProblem[] {
  const errors: FieldProblem[] = [];
  const bad = (input.allowed_ips ?? []).find((range) => !isCidr(range));
  if (bad !== undefined)
    errors.push({
      field: "allowed_ips",
      message: `"${bad}" isn't a range: write it like 196.201.214.0/24`,
    });
  const ttl = input.access_token_ttl_seconds;
  if (ttl !== undefined && (ttl < TOKEN_TTL_MIN || ttl > TOKEN_TTL_MAX))
    errors.push({
      field: "access_token_ttl_seconds",
      message: `Between ${TOKEN_TTL_MIN} and ${TOKEN_TTL_MAX} seconds`,
    });
  return errors;
}
const API_ROLE_HINT = "Viewer or maker only: integration apps never approve or manage users";

function createClient(ctx: MockContext, organisation: Organisation): ApiEnvelope<unknown> {
  const { store } = ctx;
  const parsed = clientInput.safeParse(ctx.request.body);
  if (!parsed.success) return problems(parsed.error);
  const input = parsed.data;
  const errors = clientProblems(input);
  if (errors.length) return invalid(errors);
  const codes = [...new Set(input.roles)];
  const refusal = roleProblems(codes, API_CLIENT_ROLE_CODES, API_ROLE_HINT);
  if (refusal) return refusal;
  if (
    input.environment === "LIVE" &&
    !featureRows(store, organisation.id).some((row) => row.status === "ACTIVE")
  )
    return refused(
      422,
      "LIVE_NOT_ALLOWED",
      "Live keys are only for merchants with an active PSP feature. Create a sandbox key instead."
    );
  const now = nowIso();
  const { secret, hash } = newSecret();
  const prefix = input.environment === "LIVE" ? "live" : "sbx";
  const client: ApiClientRow = {
    id: nextId(store.api_client),
    client_type: "THIRD_PARTY",
    organisation_id: organisation.id,
    name: input.name,
    environment: input.environment,
    client_key: `${prefix}_${organisation.id}_${crypto.randomUUID().slice(0, 6)}`,
    client_secret_hash: hash,
    previous_secret_hash: null,
    previous_secret_expires_at: null,
    allowed_ips: [...new Set(input.allowed_ips ?? [])],
    access_token_ttl_seconds: input.access_token_ttl_seconds,
    last_used_at: null,
    status: "ACTIVE",
    status_description: null,
    is_deleted: false,
    created_at: now,
    updated_at: now,
  };
  store.api_client.push(client);
  setRoles(store, organisation.id, { api_client_id: client.id }, codes);
  audit(ctx, organisation.id, "API_CLIENT_CREATED", {
    api_client_id: client.id,
    client_key: client.client_key,
    environment: client.environment,
    roles: codes,
  });
  return envelope(
    201,
    { id: client.id, client: clientView(store, client), client_secret: secret },
    `${client.name} created. Copy the secret now: it isn't shown again.`
  );
}

const revoked = () =>
  invalid([{ field: "status", message: "This key is revoked; create a new one instead" }]);

function updateClient(
  ctx: MockContext,
  organisation: Organisation,
  client: ApiClientRow
): ApiEnvelope<unknown> {
  const parsed = clientUpdate.safeParse(ctx.request.body);
  if (!parsed.success) return problems(parsed.error);
  const input = parsed.data;
  if (!isCurrentVersion(input.updated_at, client.updated_at))
    return stale(clientView(ctx.store, client));
  if (client.status === "REVOKED") return revoked();
  const errors = clientProblems(input);
  if (errors.length) return invalid(errors);
  if (input.roles) {
    const codes = [...new Set(input.roles)];
    const refusal = roleProblems(codes, API_CLIENT_ROLE_CODES, API_ROLE_HINT);
    if (refusal) return refusal;
    setRoles(ctx.store, organisation.id, { api_client_id: client.id }, codes);
  }
  if (input.name !== undefined) client.name = input.name;
  if (input.allowed_ips) client.allowed_ips = [...new Set(input.allowed_ips)];
  if (input.access_token_ttl_seconds !== undefined)
    client.access_token_ttl_seconds = input.access_token_ttl_seconds;
  client.updated_at = nowIso();
  audit(ctx, organisation.id, "API_CLIENT_CHANGED", {
    api_client_id: client.id,
    allowed_ips: client.allowed_ips,
    access_token_ttl_seconds: client.access_token_ttl_seconds,
    roles: rolesAt(ctx.store, organisation.id, { api_client_id: client.id }),
  });
  return envelope(200, { id: client.id }, `${client.name} saved`);
}

const versionInput = z.strictObject({ updated_at: z.string() });

function rotate(
  ctx: MockContext,
  organisation: Organisation,
  client: ApiClientRow
): ApiEnvelope<unknown> {
  const parsed = versionInput.safeParse(ctx.request.body);
  if (!parsed.success) return problems(parsed.error);
  if (!isCurrentVersion(parsed.data.updated_at, client.updated_at))
    return stale(clientView(ctx.store, client));
  if (client.status === "REVOKED") return revoked();
  const now = Date.now();
  const { secret, hash } = newSecret();
  Object.assign(client, {
    // Both secrets work during the changeover, so the integration can switch without downtime.
    previous_secret_hash: client.client_secret_hash,
    previous_secret_expires_at: new Date(now + SECRET_CHANGEOVER_MS).toISOString(),
    client_secret_hash: hash,
    updated_at: new Date(now).toISOString(),
  });
  audit(ctx, organisation.id, "API_CLIENT_SECRET_ROTATED", {
    api_client_id: client.id,
    previous_secret_expires_at: client.previous_secret_expires_at,
  });
  return envelope(
    200,
    { id: client.id, client: clientView(ctx.store, client), client_secret: secret },
    "New secret issued. Copy it now: it isn't shown again."
  );
}

const clientStatusInput = z.strictObject({
  action: z.enum(["SUSPEND", "REACTIVATE", "REVOKE"]),
  reason: z.string().nullish(),
  updated_at: z.string(),
});

function changeClientStatus(
  ctx: MockContext,
  organisation: Organisation,
  client: ApiClientRow
): ApiEnvelope<unknown> {
  const parsed = clientStatusInput.safeParse(ctx.request.body);
  if (!parsed.success) return problems(parsed.error);
  const input = parsed.data;
  const why = reason.safeParse(input.reason ?? "");
  if (!why.success)
    return invalid([{ field: "reason", message: "Give a reason of at least 3 characters" }]);
  if (!isCurrentVersion(input.updated_at, client.updated_at))
    return stale(clientView(ctx.store, client));
  if (client.status === "REVOKED") return revoked();
  const allowed =
    input.action === "SUSPEND"
      ? client.status === "ACTIVE"
      : input.action === "REACTIVATE"
        ? client.status === "SUSPENDED"
        : true;
  if (!allowed)
    return invalid([
      {
        field: "action",
        message: input.action === "SUSPEND" ? "Not active" : "Not suspended",
      },
    ]);
  const status =
    input.action === "SUSPEND" ? "SUSPENDED" : input.action === "REVOKE" ? "REVOKED" : "ACTIVE";
  Object.assign(client, {
    status,
    status_description: status === "ACTIVE" ? null : why.data,
    ...(status === "REVOKED"
      ? { previous_secret_hash: null, previous_secret_expires_at: null }
      : {}),
    updated_at: nowIso(),
  });
  audit(ctx, organisation.id, `API_CLIENT_${status === "ACTIVE" ? "REACTIVATED" : status}`, {
    api_client_id: client.id,
    reason: why.data,
  });
  return envelope(
    200,
    { id: client.id },
    status === "REVOKED"
      ? `${client.name} revoked`
      : status === "SUSPENDED"
        ? `${client.name} suspended`
        : `${client.name} reactivated`
  );
}

/**
 * `/merchants/:id/users…` and `/merchants/:id/api-clients…`, after the merchant is found and
 * `psp.merchant.view` checked. Returns undefined for other paths.
 */
export function handleMerchantAccess(
  ctx: MockContext,
  organisation: Organisation,
  can: Can,
  once: Once
): ApiEnvelope<unknown> | undefined {
  const { parts, request, store } = ctx;
  const method = request.method;
  const [, , area, subId, leaf] = parts;
  const edit = (run: () => ApiEnvelope<unknown>, remember?: Parameters<Once>[1]) =>
    can(P.merchantEdit) ? once(run, remember) : envelope(403);

  if (area === "users") {
    if (parts.length === 3 && method === "GET")
      return envelope(200, usersView(store, organisation));
    if (parts.length === 3 && method === "POST") return edit(() => invite(ctx, organisation));
    const link = linksOf(store, organisation.id).find((row) => row.id === Number(subId));
    if (!link) return envelope(404);
    if (parts.length === 4 && method === "PATCH")
      return edit(() => updateUser(ctx, organisation, link));
    if (parts.length === 4 && method === "DELETE")
      return edit(() => removeUser(ctx, organisation, link));
    if (parts.length === 5 && method === "POST") {
      if (leaf === "status") return edit(() => changeUserStatus(ctx, organisation, link));
      if (leaf === "unlock") return edit(() => unlock(ctx, organisation, link));
      if (leaf === "password-change")
        return edit(() => forcePasswordChange(ctx, organisation, link));
      if (leaf === "resend-credentials")
        return edit(() => resendCredentials(ctx, organisation, link));
    }
    return envelope(422);
  }

  if (area === "api-clients") {
    if (parts.length === 3 && method === "GET")
      return envelope(200, clientsView(store, organisation));
    if (parts.length === 3 && method === "POST")
      return edit(() => createClient(ctx, organisation), withoutSecret);
    const client = store.api_client.find(
      (row) =>
        row.id === Number(subId) && row.organisation_id === organisation.id && !row.is_deleted
    );
    if (!client) return envelope(404);
    if (parts.length === 4 && method === "PATCH")
      return edit(() => updateClient(ctx, organisation, client));
    if (parts.length === 5 && method === "POST") {
      if (leaf === "rotate") return edit(() => rotate(ctx, organisation, client), withoutSecret);
      if (leaf === "status") return edit(() => changeClientStatus(ctx, organisation, client));
    }
    return envelope(422);
  }
  return undefined;
}
