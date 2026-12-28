"use server";
/**
 * Server Actions for staff administration (contract → Staff and roles). Each re-checks the
 * session and `backoffice.staff.manage`, validates its input and sends the form's idempotency key; the
 * BFF enforces the same rules again (no self-changes, staff roles only) and writes the audit row.
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  actionResult,
  apiActionResult,
  invalidInput,
  type ActionResult,
} from "@/lib/api/action-result";
import type { ListResult } from "@/lib/api/list";
import { withSessionApi } from "@/lib/api/session-api";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { phoneDigitsField } from "@/lib/phone";
import { createStaffApi, type StaffWriteReply } from "./api";
import type { RoleOption, StaffListQuery, StaffView } from "./model";

const NO_ACCESS = "You can't manage users";
const api = () => withSessionApi(createStaffApi);
/** BFF field names → the form's. */
const FIELDS = {
  first_name: "firstName",
  middle_name: "middleName",
  last_name: "lastName",
  username: "username",
  email: "email",
  phone_number: "phone",
  reason: "reason",
  status: "status",
  role_code: "roleCode",
};

const id = z.number().int().positive();
const key = z.uuid("Refresh the page and try again");
const name = z.string().trim().min(1, "Required").max(80, "Use at most 80 characters");
const optional = z.string().trim().max(80, "Use at most 80 characters");
const reason = z
  .string()
  .trim()
  .min(3, "Give a reason of at least 3 characters")
  .max(255, "Use at most 255 characters");

const createInput = z.object({
  firstName: name,
  middleName: optional,
  lastName: name,
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      /^[a-z0-9][a-z0-9._-]{2,59}$/,
      "3–60 lower-case letters, digits, dots, dashes or underscores"
    ),
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address")),
  phone: phoneDigitsField.refine((value) => value !== "", "Required"),
  idempotencyKey: key,
});
const updateInput = z.object({
  id,
  firstName: name,
  middleName: optional,
  lastName: name,
  // Blank keeps what is stored: the form shows only the masked phone.
  email: z.string().trim().toLowerCase(),
  phone: phoneDigitsField,
  updatedAt: z.string().min(1),
  idempotencyKey: key,
});
const statusInput = z.object({
  id,
  status: z.enum(["ACTIVE", "SUSPENDED"]),
  reason,
  updatedAt: z.string().min(1),
  idempotencyKey: key,
});
const roleInput = z.object({
  id,
  roleCode: z.string().min(1, "Choose a role"),
  idempotencyKey: key,
});
const channelInput = z.object({
  id,
  status: z.enum(["ACTIVE", "BLOCKED"]),
  reason,
  idempotencyKey: key,
});

async function allowed(): Promise<ActionResult | null> {
  const session = await requireSession();
  return hasPermission(session.grants, PERMISSIONS.staffManage)
    ? null
    : actionResult(403, NO_ACCESS);
}

/** Calls the BFF and turns its reply into the form's result; transport failures become a 500. */
async function send(call: () => Promise<StaffWriteReply>, failure: string): Promise<ActionResult> {
  try {
    const reply = await call();
    if (reply.success) revalidatePath("/admin/users");
    return apiActionResult(reply, FIELDS);
  } catch {
    return actionResult(500, failure);
  }
}

export async function createStaffAction(input: unknown): Promise<ActionResult> {
  const refused = await allowed();
  if (refused) return refused;
  const parsed = createInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the user's details");
  const value = parsed.data;
  return send(
    async () =>
      (await api()).create(
        {
          first_name: value.firstName,
          middle_name: value.middleName || null,
          last_name: value.lastName,
          username: value.username,
          email: value.email,
          phone_number: value.phone,
        },
        value.idempotencyKey
      ),
    "Could not create the user"
  );
}

export async function updateStaffAction(input: unknown): Promise<ActionResult> {
  const refused = await allowed();
  if (refused) return refused;
  const parsed = updateInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the user's details");
  const value = parsed.data;
  const body: Record<string, unknown> = {
    first_name: value.firstName,
    // "" clears the middle name; identity reads null as "leave it unchanged".
    middle_name: value.middleName,
    last_name: value.lastName,
    updated_at: value.updatedAt,
  };
  if (value.email) body.email = value.email;
  if (value.phone) body.phone_number = value.phone;
  return send(
    async () => (await api()).update(value.id, body, value.idempotencyKey),
    "Could not save the user's details"
  );
}

export async function setStaffStatusAction(input: unknown): Promise<ActionResult> {
  const refused = await allowed();
  if (refused) return refused;
  const parsed = statusInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Give a reason for the change");
  const value = parsed.data;
  return send(
    async () =>
      (await api()).setStatus(
        value.id,
        { status: value.status, reason: value.reason, updated_at: value.updatedAt },
        value.idempotencyKey
      ),
    "Could not change the account's status"
  );
}

export async function assignStaffRoleAction(input: unknown): Promise<ActionResult> {
  const refused = await allowed();
  if (refused) return refused;
  const parsed = roleInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Choose a role");
  const value = parsed.data;
  return send(
    async () => (await api()).assignRole(value.id, value.roleCode, value.idempotencyKey),
    "Could not assign the role"
  );
}

export async function removeStaffRoleAction(input: unknown): Promise<ActionResult> {
  const refused = await allowed();
  if (refused) return refused;
  const parsed = roleInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Choose a role");
  const value = parsed.data;
  return send(
    async () => (await api()).removeRole(value.id, value.roleCode, value.idempotencyKey),
    "Could not remove the role"
  );
}

export async function setBackOfficeAccessAction(input: unknown): Promise<ActionResult> {
  const refused = await allowed();
  if (refused) return refused;
  const parsed = channelInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Give a reason for the change");
  const value = parsed.data;
  return send(
    async () =>
      (await api()).setChannel(
        value.id,
        { channel: "BACK_OFFICE", status: value.status, reason: value.reason },
        value.idempotencyKey
      ),
    "Could not change back office access"
  );
}

/** One page of the register, for paging and filters after the first server render. */
export async function loadStaffPageAction(query: StaffListQuery): Promise<ListResult<StaffView>> {
  if (await allowed()) return { success: false, message: NO_ACCESS, data: null };
  try {
    return { success: true, message: "OK", data: await (await api()).list(query) };
  } catch {
    return { success: false, message: "Could not load users", data: null };
  }
}

/** One account, fresh, for its drawer (and after a stale edit). */
export async function loadStaffAction(
  staffId: number
): Promise<{ success: boolean; message: string; data: StaffView | null }> {
  if (await allowed()) return { success: false, message: NO_ACCESS, data: null };
  if (!Number.isSafeInteger(staffId) || staffId < 1)
    return { success: false, message: "Invalid account", data: null };
  try {
    const staff = await (await api()).detail(staffId);
    return staff
      ? { success: true, message: "OK", data: staff }
      : { success: false, message: "Account not found", data: null };
  } catch {
    return { success: false, message: "Could not load the account", data: null };
  }
}

/** The platform roles, for the assign-role picker (read-only; roles are never edited here). */
export async function loadRolesAction(): Promise<{
  success: boolean;
  message: string;
  data: RoleOption[] | null;
}> {
  if (await allowed()) return { success: false, message: NO_ACCESS, data: null };
  try {
    return { success: true, message: "OK", data: await (await api()).roles() };
  } catch {
    return { success: false, message: "Could not load the roles", data: null };
  }
}

/** Replaces another staff user's password with temporary credentials sent by email. */
export async function resetStaffCredentialsAction(input: unknown): Promise<ActionResult> {
  const refused = await allowed();
  if (refused) return refused;
  const parsed = z
    .object({ id, reason, updatedAt: z.string().min(1), idempotencyKey: key })
    .safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Give a reason for the reset");
  const value = parsed.data;
  return send(
    async () =>
      (await api()).resetCredentials(
        value.id,
        { reason: value.reason, updated_at: value.updatedAt },
        value.idempotencyKey
      ),
    "Could not reset the user's credentials"
  );
}
