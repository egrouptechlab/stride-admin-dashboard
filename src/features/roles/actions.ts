"use server";
/**
 * Server Actions for the roles & permissions editor (contract → Roles). Each re-checks the
 * session and `backoffice.role.manage`, validates its input and calls identity through the staff API
 * client; identity enforces the same rules again (locked roles, the last holder of
 * `backoffice.role.manage`) and writes the audit row.
 */
import { revalidatePath } from "next/cache";
import { z, type ZodError } from "zod";
import { staffApi } from "@/features/staff/api";
import type { RoleWriteReply } from "@/features/staff/api";
import {
  actionResult,
  apiActionResult,
  invalidInput,
  type ActionResult,
} from "@/lib/api/action-result";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";

const NO_ACCESS = "You can't manage roles";
/** Identity field names → the form's. */
const FIELDS = {
  code: "code",
  name: "name",
  description: "description",
  permission_code: "permissionCode",
};

/**
 * identity classifies a role as MERCHANT purely by its code's prefix; this editor manages STAFF
 * roles only (spec → Non-goals). Refused here as well as in identity: a new `MERCHANT_` role would
 * land as a merchant role this editor can't then manage, and an existing one is read-only.
 */
const MERCHANT_ROLE = "Merchant roles can't be created or changed here";
const isMerchantRole = (code: string) => code.trim().toUpperCase().startsWith("MERCHANT_");
/** An existing role's code, as the editor sends it back: never a merchant role's. */
const existingRoleCode = z
  .string()
  .min(1)
  .refine((code) => !isMerchantRole(code), MERCHANT_ROLE);

const roleCode = z
  .string()
  .trim()
  .min(1, "Required")
  .max(40, "Use at most 40 characters")
  .regex(
    /^[A-Z][A-Z0-9_]*$/,
    "Use upper-case letters, digits and underscores, starting with a letter"
  )
  .refine((code) => !isMerchantRole(code), MERCHANT_ROLE);
const name = z.string().trim().min(1, "Required").max(120, "Use at most 120 characters");
const description = z.string().trim().max(255, "Use at most 255 characters");

const createInput = z.object({
  code: roleCode,
  name,
  description: description.optional(),
});
const updateInput = z.object({
  code: existingRoleCode,
  name,
  description: description.optional(),
  updatedAt: z.string().min(1),
});
const permissionInput = z.object({
  code: existingRoleCode,
  permissionCode: z.string().trim().min(1, "Choose a permission"),
});

async function allowed(): Promise<ActionResult | null> {
  const session = await requireSession();
  return hasPermission(session.grants, PERMISSIONS.roleManage)
    ? null
    : actionResult(403, NO_ACCESS);
}

/** A 422 for rejected input; a merchant-role refusal says so, rather than the form's generic hint. */
function refuse(error: ZodError, message: string): ActionResult {
  const merchant = error.issues.some((issue) => issue.message === MERCHANT_ROLE);
  return invalidInput(error, merchant ? MERCHANT_ROLE : message);
}

/** Calls identity and turns its reply into the form's result; transport failures become a 500. */
async function send(call: () => Promise<RoleWriteReply>, failure: string): Promise<ActionResult> {
  try {
    const reply = await call();
    if (reply.success) revalidatePath("/admin/roles");
    return apiActionResult(reply, FIELDS);
  } catch {
    return actionResult(500, failure);
  }
}

export async function createRoleAction(input: unknown): Promise<ActionResult> {
  const refused = await allowed();
  if (refused) return refused;
  const parsed = createInput.safeParse(input);
  if (!parsed.success) return refuse(parsed.error, "Check the role's details");
  const value = parsed.data;
  return send(
    () =>
      staffApi.createRole({
        code: value.code,
        name: value.name,
        description: value.description || undefined,
      }),
    "Could not create the role"
  );
}

export async function updateRoleAction(input: unknown): Promise<ActionResult> {
  const refused = await allowed();
  if (refused) return refused;
  const parsed = updateInput.safeParse(input);
  if (!parsed.success) return refuse(parsed.error, "Check the role's details");
  const value = parsed.data;
  return send(
    () =>
      staffApi.updateRole(value.code, {
        name: value.name,
        description: value.description,
        updatedAt: value.updatedAt,
      }),
    "Could not save the role"
  );
}

export async function grantRolePermissionAction(input: unknown): Promise<ActionResult> {
  const refused = await allowed();
  if (refused) return refused;
  const parsed = permissionInput.safeParse(input);
  if (!parsed.success) return refuse(parsed.error, "Choose a permission");
  const value = parsed.data;
  return send(
    () => staffApi.grantRolePermission(value.code, value.permissionCode),
    "Could not grant the permission"
  );
}

export async function revokeRolePermissionAction(input: unknown): Promise<ActionResult> {
  const refused = await allowed();
  if (refused) return refused;
  const parsed = permissionInput.safeParse(input);
  if (!parsed.success) return refuse(parsed.error, "Choose a permission");
  const value = parsed.data;
  return send(
    () => staffApi.revokeRolePermission(value.code, value.permissionCode),
    "Could not revoke the permission"
  );
}
