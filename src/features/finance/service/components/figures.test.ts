import { describe, expect, it } from "vitest";
import { amountsTile, journalPageTile } from "./figures";

describe("an amount card from the service's per-currency sums", () => {
  it("shows the first currency and names the others, never adding them", () => {
    expect(
      amountsTile(
        [
          { currency: "KES", amount: "1500.00" },
          { currency: "USD", amount: "20.00" },
        ],
        false
      )
    ).toEqual({ value: "KES 1,500", note: "Also USD 20" });
  });

  it("says None only once the service answered, and a dash before", () => {
    expect(amountsTile([], true)).toEqual({ value: "None", note: "For these filters" });
    expect(amountsTile(undefined, false)).toEqual({ value: "—" });
  });
});

describe("journal amounts on the displayed page", () => {
  it("adds exact amounts only for the requested source, beyond safe JS integers", () => {
    const rows = [
      { sourceSystem: "COLLECTION", currency: "KES", totalAmount: "90071992547409931.25" },
      { sourceSystem: "COLLECTION", currency: "KES", totalAmount: "0.75" },
      { sourceSystem: "PAYOUT", currency: "KES", totalAmount: "50.00" },
      { sourceSystem: null, currency: "KES", totalAmount: "100.00" },
    ];
    expect(journalPageTile(rows, "COLLECTION")).toEqual({
      value: "KES 90,071,992,547,409,932",
      note: "This page only",
    });
    expect(journalPageTile(rows, "PAYOUT").value).toBe("KES 50");
  });

  it("keeps currencies separate and preserves signed fractional amounts", () => {
    expect(
      journalPageTile(
        [
          { sourceSystem: "PAYOUT", currency: "KES", totalAmount: "-0.10" },
          { sourceSystem: "PAYOUT", currency: "USD", totalAmount: "20.00" },
          { sourceSystem: "PAYOUT", currency: "KES", totalAmount: "-1.20" },
        ],
        "PAYOUT"
      )
    ).toEqual({ value: "−KES 1.30\nUSD 20", note: "This page only" });
  });

  it("distinguishes no matching postings, a real zero and missing data", () => {
    expect(journalPageTile([], "COLLECTION").value).toBe("No entries");
    expect(journalPageTile(undefined, "COLLECTION").value).toBe("—");
    expect(
      journalPageTile(
        [{ sourceSystem: "COLLECTION", currency: "KES", totalAmount: "0.00" }],
        "COLLECTION"
      ).value
    ).toBe("KES 0");
  });

  it("surfaces an unsupported amount instead of silently omitting or rounding it", () => {
    expect(
      journalPageTile(
        [
          { sourceSystem: "COLLECTION", currency: "KES", totalAmount: "100.00" },
          { sourceSystem: "COLLECTION", currency: "KES", totalAmount: "0.001" },
        ],
        "COLLECTION"
      )
    ).toEqual({
      value: "Unavailable",
      note: "A page amount cannot be totalled exactly",
    });
  });
});
