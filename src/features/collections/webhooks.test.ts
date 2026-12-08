import { describe, expect, it } from "vitest";
import { WEBHOOK_EVENTS } from "./model";
import { webhookActions } from "./webhooks";

const agent = { canResend: true, canBulkResend: false };
const supervisor = { canResend: true, canBulkResend: true };

describe("what each role may do with a webhook (spec COL-05)", () => {
  it("resends only FAILED or DEAD webhooks", () => {
    for (const status of ["FAILED", "DEAD"])
      expect(webhookActions(status, agent).resend).toBe(true);
    for (const status of ["PENDING", "DELIVERED", "SOMETHING_NEW"])
      expect(webhookActions(status, supervisor).resend).toBe(false);
  });

  it("offers the bulk resend of a merchant's dead webhooks to supervisors only", () => {
    expect(webhookActions("DEAD", agent).bulkResendDead).toBe(false);
    expect(webhookActions("DEAD", supervisor).bulkResendDead).toBe(true);
  });

  it("gives a read-only viewer nothing", () => {
    expect(webhookActions("DEAD", { canResend: false, canBulkResend: false })).toEqual({
      resend: false,
      bulkResendDead: false,
    });
  });
});

describe("webhook events", () => {
  it("refundWebhookEventsAreOffered", () => {
    expect(WEBHOOK_EVENTS).toContain("REFUND_SUCCESS");
    expect(WEBHOOK_EVENTS).toContain("REFUND_FAILED");
  });
});
