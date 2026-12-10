/**
 * An ops refund as finance-service holds it, and the words the portal shows for its statuses and
 * refusals. Client-safe: nothing here reads the session or calls a service.
 */

export type OpsRefund = {
  refundId: string;
  receiptId: string;
  organisationId: number;
  /** A decimal string; whole units. */
  amount: string;
  reason: string;
  status: string;
  proposedBy: number | null;
  approvedBy: number | null;
  rejectedBy: number | null;
  rejectionReason: string | null;
  /** Why the provider refused or failed to pay it (a REFUSED or FAILED refund); null otherwise. */
  failureCode: string | null;
  createdAt: string;
};

export const REFUND_STATUS_LABELS: Readonly<Record<string, string>> = {
  PENDING_APPROVAL: "Waiting for approval",
  REJECTED: "Rejected",
  REQUESTED: "Requested",
  REFUSED: "Refused by Payout",
  HELD: "Sent — waiting for the provider",
  SUCCEEDED: "Refunded",
  FAILED: "Failed",
};

/** Every status finance-service's ops refund queue can be asked to show. */
export const REFUND_STATUSES = [
  "PENDING_APPROVAL",
  "REJECTED",
  "REQUESTED",
  "REFUSED",
  "HELD",
  "SUCCEEDED",
  "FAILED",
] as const;

const REFUSALS: Readonly<Record<string, string>> = {
  SAME_ACTOR: "You proposed this refund; another person must approve it.",
  REFUND_NOT_PENDING: "This refund was already approved or rejected. Refresh to see it.",
  REFUND_EXCEEDS_REFUNDABLE: "This is more than the payment has left to refund.",
  REFUND_MUST_BE_FULL: "A paybill (C2B) payment can only be refunded in full.",
  RECEIPT_NOT_REFUNDABLE:
    "This payment can't be refunded. It was received before refunds started, or has no payer number to refund to.",
  CONFLICTING_REPLAY: "An identical refund is already waiting for approval.",
  INSUFFICIENT_BALANCE:
    "The merchant's balance is too low for this refund and the provider's fee. The refund is back in the approval queue.",
  PAYOUT_UNAVAILABLE:
    "Payout didn't answer. The refund is back in the approval queue; try again shortly.",
};

/** A refusal in plain words followed by its code; an unknown code keeps the service's message. */
export function refundRefusalMessage(code: string | undefined, fallback: string): string {
  const words = code ? REFUSALS[code] : undefined;
  if (words) return `${words} (${code})`;
  return code ? `${fallback} (${code})` : fallback;
}

/** Only an allocated payment can be refunded, and only by someone who may propose refunds. */
export function canProposeRefund(status: string, can: boolean): boolean {
  return can && status === "ALLOCATED";
}

/** What the portal says once a refund is proposed; the propose action and its dialog share it. */
export const REFUND_PROPOSED_MESSAGE =
  "Refund proposed. Another person in Finance must approve it.";

/**
 * What the viewer may do with a refund waiting for approval: the proposer never approves their own
 * (Finance refuses it too, as SAME_ACTOR), so they see why instead of the button.
 */
export function refundDecision(
  refund: OpsRefund,
  selfId: number,
  can: { approve: boolean; reject: boolean }
): { approve: boolean; reject: boolean; note: string | null } {
  const proposer = refund.proposedBy === selfId;
  return {
    approve: can.approve && !proposer,
    reject: can.reject,
    note: can.approve && proposer ? "You proposed this; another person must approve it." : null,
  };
}
