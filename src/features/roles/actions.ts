"use server";
/**
 * Roles & permissions writes (contract → Roles). Each checks the session and `psp.role.manage`,
 * then its input, before any API call. The identity service refuses a change to a role the caller
 * holds (`SELF_ROLE`) and enforces every other rule again.
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  actionResult,
  apiActionResult,
  invalidInput,
  type ActionResult,
} from "@/lib/api/action-result";
import { withSessionApi } from "@/lib/api/session-api";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { createRolesApi, type RoleWriteReply } from "./api";

const key = z.uuid("Refresh the page and try again");
const name = z
  .string()
  .trim()
  .min(3, "Use at least 3 characters")
  .max(80, "Use at most 80 characters");
const description = z.string().trim().max(255, "Use at most 255 characters");
const code = z
  .string()
  .trim()
  .regex(
    /^[A-Z][A-Z0-9_]{2,39}$/,
    "3 to 40 capitals, digits or underscores, starting with a letter"
  );
const permissionCode = z.string().regex(/^[a-z]+(\.[a-z_]+)+$/);

const createInput = z.object({
  code,
  name,
  description,
  audience: z.enum(["STAFF", "MERCHANT"], { error: "Choose staff or merchant" }),
  permissions: z.array(permissionCode).max(100),
  idempotencyKey: key,
});
const updateInput = z.object({
  roleId: z.number().int().positive(),
  name,
  description,
  updatedAt: z.string().min(1),
  idempotencyKey: key,
});
const deleteInput = z.object({
  roleId: z.number().int().positive(),
  updatedAt: z.string().min(1),
  idempotencyKey: key,
});
const matrixInput = z.object({
  changes: z
    .array(
      z.object({
        role_id: z.number().int().positive(),
        updated_at: z.string().min(1),
        grant: z.array(permissionCode),
        revoke: z.array(permissionCode),
      })
    )
    .min(1, "Nothing to save"),
  idempotencyKey: key,
});

async function canManage() {
  const session = await requireSession();
  return hasPermission(session.grants, PERMISSIONS.roleManage);
}

async function send(
  call: () => Promise<RoleWriteReply>,
  fields: Record<string, string> = {}
): Promise<ActionResult> {
  try {
    const reply = await call();
    if (reply.success) revalidatePath("/admin/roles");
    return apiActionResult(reply, fields);
  } catch {
    return actionResult(500, "Could not save. Try again.");
  }
}

const api = () => withSessionApi(createRolesApi);
const refusal = () => actionResult(403, "You can't change roles");

export async function createRoleAction(input: unknown): Promise<ActionResult> {
  if (!(await canManage())) return refusal();
  const parsed = createInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the highlighted fields");
  const value = parsed.data;
  return send(
    async () =>
      (await api()).create(
        {
          code: value.code,
          name: value.name,
          description: value.description || null,
          audience: value.audience,
          permissions: value.permissions,
        },
        value.idempotencyKey
      ),
    { code: "code", name: "name", audience: "audience" }
  );
}

export async function updateRoleAction(input: unknown): Promise<ActionResult> {
  if (!(await canManage())) return refusal();
  const parsed = updateInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the highlighted fields");
  const value = parsed.data;
  return send(
    async () =>
      (await api()).update(
        value.roleId,
        { name: value.name, description: value.description || null, updated_at: value.updatedAt },
        value.idempotencyKey
      ),
    { name: "name" }
  );
}

export async function deleteRoleAction(input: unknown): Promise<ActionResult> {
  if (!(await canManage())) return refusal();
  const parsed = deleteInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Refresh the page and try again");
  const value = parsed.data;
  return send(async () =>
    (await api()).remove(value.roleId, value.updatedAt, value.idempotencyKey)
  );
}

/** The matrix save: all changes or none. */
export async function saveMatrixAction(input: unknown): Promise<ActionResult> {
  if (!(await canManage())) return refusal();
  const parsed = matrixInput.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Nothing to save");
  const value = parsed.data;
  return send(async () => (await api()).saveMatrix(value.changes, value.idempotencyKey));
}
