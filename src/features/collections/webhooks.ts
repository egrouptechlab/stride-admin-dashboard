/** Webhook rules (spec COL-05; contract → Merchant webhooks). The BFF refuses the rest again. */

const RESENDABLE = new Set(["FAILED", "DEAD"]);

/**
 * What the caller may do with a webhook: resend one that FAILED or is DEAD (`psp.webhook.resend`),
 * and resend every DEAD webhook of its merchant (`psp.webhook.bulk_resend`, supervisors only).
 */
export function webhookActions(
  status: string,
  access: { canResend: boolean; canBulkResend: boolean }
) {
  return {
    resend: RESENDABLE.has(status) && access.canResend,
    bulkResendDead: access.canBulkResend,
  };
}
