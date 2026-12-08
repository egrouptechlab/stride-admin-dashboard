import { describe, expect, it } from "vitest";
import { statusLook } from "@/lib/status";
import { OUTCOME_NOTES, STATUSES, STATUS_LOOKS, outcomeOf, summarise } from "./model";

describe("received-payment statuses", () => {
  it("counts REFUND_PENDING and classifies it as an open receipt", () => {
    expect(STATUSES.receipts).toContain("REFUND_PENDING");
    expect(outcomeOf("receipts", "REFUND_PENDING")).toBe("open");
    expect(OUTCOME_NOTES.receipts.open).toContain("REFUND_PENDING");
  });

  it("shows a refund-pending status in the overview and includes it in the open total", () => {
    expect(statusLook(STATUS_LOOKS.receipts, "REFUND_PENDING")).toEqual({
      label: "Refund pending",
      tone: "info",
    });
    expect(
      summarise("receipts", 3, { ALLOCATED: 1, SUSPENSE: 1, REFUND_PENDING: 1 }).counts.open
    ).toBe(2);
  });
});
