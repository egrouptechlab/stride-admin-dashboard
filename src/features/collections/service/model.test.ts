import { describe, expect, it } from "vitest";
import { statusLook } from "@/lib/status";
import { OUTCOME_NOTES, STATUSES, STATUS_LOOKS, outcomeOf, summarise } from "./model";

describe("received-payment statuses", () => {
  it("counts REVERSAL_PENDING and classifies it as an open receipt", () => {
    expect(STATUSES.receipts).toContain("REVERSAL_PENDING");
    expect(outcomeOf("receipts", "REVERSAL_PENDING")).toBe("open");
    expect(OUTCOME_NOTES.receipts.open).toContain("REVERSAL_PENDING");
  });

  it("shows a reversal-pending status in the overview and includes it in the open total", () => {
    expect(statusLook(STATUS_LOOKS.receipts, "REVERSAL_PENDING")).toEqual({
      label: "Reversal pending",
      tone: "info",
    });
    expect(
      summarise("receipts", 3, { ALLOCATED: 1, SUSPENSE: 1, REVERSAL_PENDING: 1 }).counts.open
    ).toBe(2);
  });
});
