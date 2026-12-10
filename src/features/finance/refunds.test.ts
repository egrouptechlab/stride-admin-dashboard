import { describe, expect, it } from "vitest";
import {
  canProposeRefund,
  refundDecision,
  REFUND_STATUS_LABELS,
  REFUND_STATUSES,
  refundRefusalMessage,
  type OpsRefund,
} from "./refunds";

describe("refund wording", () => {
  it("labels every status finance-service can report", () => {
    expect(REFUND_STATUSES).toEqual([
      "PENDING_APPROVAL",
      "REJECTED",
      "REQUESTED",
      "REFUSED",
      "HELD",
      "SUCCEEDED",
      "FAILED",
    ]);
    for (const status of REFUND_STATUSES) expect(REFUND_STATUS_LABELS[status]).toBeTruthy();
  });

  it.each([
    ["SAME_ACTOR", "You proposed this refund; another person must approve it."],
    ["REFUND_NOT_PENDING", "This refund was already approved or rejected. Refresh to see it."],
    ["REFUND_EXCEEDS_REFUNDABLE", "This is more than the payment has left to refund."],
    ["REFUND_MUST_BE_FULL", "A paybill (C2B) payment can only be refunded in full."],
    [
      "RECEIPT_NOT_REFUNDABLE",
      "This payment can't be refunded. It was received before refunds started, or has no payer number to refund to.",
    ],
    ["CONFLICTING_REPLAY", "An identical refund is already waiting for approval."],
    [
      "INSUFFICIENT_BALANCE",
      "The merchant's balance is too low for this refund and the provider's fee. The refund is back in the approval queue.",
    ],
    [
      "PAYOUT_UNAVAILABLE",
      "Payout didn't answer. The refund is back in the approval queue; try again shortly.",
    ],
  ])("puts %s in plain words followed by its code", (code, words) => {
    expect(refundRefusalMessage(code, "the service's words")).toBe(`${words} (${code})`);
  });

  it("falls back to the service's message with its code for an unknown code", () => {
    expect(refundRefusalMessage("SOMETHING_NEW", "The service said no")).toBe(
      "The service said no (SOMETHING_NEW)"
    );
    expect(refundRefusalMessage(undefined, "The service said no")).toBe("The service said no");
  });
});

describe("proposing a refund", () => {
  it("onlyAnAllocatedPaymentCanBeProposed", () => {
    expect(canProposeRefund("ALLOCATED", true)).toBe(true);
    for (const status of ["SUSPENSE", "REFUNDED", "REVERSED"])
      expect(canProposeRefund(status, true)).toBe(false);
    expect(canProposeRefund("ALLOCATED", false)).toBe(false);
  });
});

describe("deciding a waiting refund", () => {
  const refund: OpsRefund = {
    refundId: "6f1c0a52-3f0e-4a57-9a58-0d4f6e2d9b11",
    receiptId: "7d0c2b1e-0d6f-4c2f-9d55-2f0a1d6c1b11",
    organisationId: 12,
    amount: "1500",
    reason: "Paid twice",
    status: "PENDING_APPROVAL",
    proposedBy: 7,
    approvedBy: null,
    rejectedBy: null,
    rejectionReason: null,
    failureCode: null,
    createdAt: "2026-12-08T08:00:00",
  };
  const both = { approve: true, reject: true };

  it("theProposerCannotApprove", () => {
    expect(refundDecision(refund, 7, both)).toEqual({
      approve: false,
      reject: true,
      note: "You proposed this; another person must approve it.",
    });
  });

  it("aDifferentApproverCan", () => {
    expect(refundDecision(refund, 9, both)).toEqual({ approve: true, reject: true, note: null });
  });

  it("rejectNeedsAPermission", () => {
    expect(refundDecision(refund, 9, { approve: false, reject: false })).toEqual({
      approve: false,
      reject: false,
      note: null,
    });
  });

  it("aProposerWithoutApproveGetsNoNote", () => {
    expect(refundDecision(refund, 7, { approve: false, reject: true }).note).toBeNull();
  });
});
