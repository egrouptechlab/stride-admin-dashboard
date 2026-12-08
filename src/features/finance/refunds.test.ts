import { describe, expect, it } from "vitest";
import {
  canProposeRefund,
  refundDecision,
  REFUND_STATUS_LABELS,
  refundRefusalMessage,
  type OpsRefund,
} from "./refunds";

const STATUSES = [
  "PENDING_APPROVAL",
  "REJECTED",
  "REQUESTED",
  "REFUSED",
  "HELD",
  "SUCCEEDED",
  "FAILED",
];

describe("refund wording", () => {
  it("labels every status finance-service can report", () => {
    for (const status of STATUSES) expect(REFUND_STATUS_LABELS[status]).toBeTruthy();
  });

  it("puts each known refusal in plain words followed by its code", () => {
    expect(refundRefusalMessage("SAME_ACTOR", "x")).toBe(
      "You proposed this refund; another person must approve it. (SAME_ACTOR)"
    );
    expect(refundRefusalMessage("CONFLICTING_REPLAY", "x")).toBe(
      "An identical refund is already waiting for approval. (CONFLICTING_REPLAY)"
    );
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
    createdAt: "2026-12-08T08:00:00Z",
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
