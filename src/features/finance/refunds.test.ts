import { describe, expect, it } from "vitest";
import { REFUND_STATUS_LABELS, refundRefusalMessage } from "./refunds";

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
