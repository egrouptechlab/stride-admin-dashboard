"use server";
/**
 * On-demand resync of one merchant to Collection, Payout and Finance. identity re-sends its own
 * copy and reports what each service said; the portal only starts the call and shows that visit's
 * outcome, the same way reference delivery works. Needs identity's `backoffice.merchant.sync`; identity
 * checks it again and records the request in its audit log.
 */
import { z } from "zod";
import { actionResult, invalidInput, type ActionResult } from "@/lib/api/action-result";
import { identityMode } from "@/lib/api/identity-routes";
import { withSessionApi } from "@/lib/api/session-api";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { createMerchantsApi } from "./api";
import type { MerchantSyncResult } from "./service-links";

export type ResyncMerchantActionResult = ActionResult & { result: MerchantSyncResult | null };

const input = z.object({
  merchantId: z.coerce.number().int().positive(),
  idempotencyKey: z.uuid("Refresh the page and try again"),
});

export async function resyncMerchantAction(raw: unknown): Promise<ResyncMerchantActionResult> {
  const session = await requireSession();
  if (!identityMode() || !hasPermission(session.grants, PERMISSIONS.merchantSync))
    return { ...actionResult(403, "You can't resync this merchant"), result: null };
  const parsed = input.safeParse(raw);
  if (!parsed.success) return { ...invalidInput(parsed.error, "Check the merchant"), result: null };
  const { merchantId, idempotencyKey } = parsed.data;
  try {
    const reply = await (
      await withSessionApi(createMerchantsApi)
    ).resync(merchantId, idempotencyKey);
    if (!reply.success || !reply.data)
      return { ...actionResult(reply.resultCode, reply.message), result: null };
    return {
      ...actionResult(200, "Resync finished"),
      result: { organisationId: reply.data.organisation_id, results: reply.data.results },
    };
  } catch {
    return {
      ...actionResult(503, "identity-service couldn't be reached. Try again in a moment."),
      result: null,
    };
  }
}
