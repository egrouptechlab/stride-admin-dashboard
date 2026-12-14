"use server";
/**
 * Delivering identity's countries and currencies to Collection, Payout and Finance. identity owns
 * the values and pushes its full copy to each service; the portal only asks for a delivery and
 * shows each service's outcome. Needs identity's `REFERENCE_SYNC`; identity checks it again and
 * records the request in its audit log.
 */
import { z } from "zod";
import { actionResult, invalidInput, type ActionResult } from "@/lib/api/action-result";
import { identityMode } from "@/lib/api/identity-routes";
import { withSessionApi } from "@/lib/api/session-api";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { createReferenceApi } from "./api";
import type { DeliveryResult } from "./model";

export type DeliveryActionResult = ActionResult & { result: DeliveryResult | null };

const input = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("countries"),
    code: z.string().regex(/^[A-Z]{2}$/, "Use the two-letter ISO code, e.g. KE"),
    idempotencyKey: z.uuid("Refresh the page and try again"),
  }),
  z.object({
    kind: z.literal("currencies"),
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{3}$/, "Use the three-letter ISO code, e.g. KES"),
    idempotencyKey: z.uuid("Refresh the page and try again"),
  }),
]);

/** Delivers one country (with its currency) or one currency to every connected service. */
export async function deliverReferenceAction(raw: unknown): Promise<DeliveryActionResult> {
  const session = await requireSession();
  if (!identityMode() || !hasPermission(session.grants, PERMISSIONS.referenceSync))
    return { ...actionResult(403, "You can't deliver reference data"), result: null };
  const parsed = input.safeParse(raw);
  if (!parsed.success) return { ...invalidInput(parsed.error, "Check the code"), result: null };
  const { kind, code, idempotencyKey } = parsed.data;
  try {
    const reply = await (
      await withSessionApi(createReferenceApi)
    ).deliver(kind, code, idempotencyKey);
    if (!reply.success || !reply.data)
      return { ...actionResult(reply.resultCode, reply.message), result: null };
    return { ...actionResult(200, `${code} delivery finished`), result: reply.data };
  } catch {
    return {
      ...actionResult(503, "identity-service couldn't be reached. Try again in a moment."),
      result: null,
    };
  }
}
