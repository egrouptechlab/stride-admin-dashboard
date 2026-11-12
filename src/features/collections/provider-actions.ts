"use server";
/**
 * Provider and paybill status (spec COL-06; contract → Providers and paybills). Checks the session
 * and `psp.provider.manage`, then the input, before any API call; sends the idempotency key and the
 * version. A reason is required both to disable and to re-enable (decided 2026-11-12).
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
import { createCollectionsApi } from "./api";

const input = z.object({
  id: z.number().int().positive(),
  status: z.enum(["ACTIVE", "DISABLED"]),
  reason: z
    .string()
    .trim()
    .min(3, "Use at least 3 characters")
    .max(255, "Use at most 255 characters"),
  updatedAt: z.string().min(1),
  idempotencyKey: z.uuid("Refresh the page and try again"),
});

async function setStatus(kind: "provider" | "paybill", raw: unknown): Promise<ActionResult> {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.providerManage))
    return actionResult(403, "Only a collections supervisor changes providers and paybills");
  const parsed = input.safeParse(raw);
  if (!parsed.success) return invalidInput(parsed.error, "Give a reason");
  const value = parsed.data;
  try {
    const reply = await (
      await withSessionApi(createCollectionsApi)
    ).setStatus(
      kind,
      value.id,
      { status: value.status, reason: value.reason, updated_at: value.updatedAt },
      value.idempotencyKey
    );
    if (reply.success) revalidatePath("/collections/providers");
    return apiActionResult(reply, { reason: "reason" });
  } catch {
    return actionResult(500, "Could not save. Try again.");
  }
}

export async function setProviderStatusAction(raw: unknown) {
  return setStatus("provider", raw);
}

export async function setPaybillStatusAction(raw: unknown) {
  return setStatus("paybill", raw);
}
