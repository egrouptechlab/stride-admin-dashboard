import { describe, expect, it } from "vitest";
import { amountsTile, journalTotalsTile } from "./figures";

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

describe("a journal total, already summed by currency across every matching page", () => {
  it("formats one amount per currency, in the order given", () => {
    expect(
      journalTotalsTile(
        [
          { currency: "KES", amount: "-1.30" },
          { currency: "USD", amount: "20.00" },
        ],
        "All matching entries"
      )
    ).toEqual({ value: "−KES 1.30\nUSD 20", note: "All matching entries" });
  });

  it("distinguishes not yet loaded, a real empty match and a real zero", () => {
    expect(journalTotalsTile(undefined, "All matching entries").value).toBe("—");
    expect(journalTotalsTile([], "All matching entries").value).toBe("No entries");
    expect(journalTotalsTile([{ currency: "KES", amount: "0.00" }], "All matching entries").value).toBe(
      "KES 0"
    );
  });

  it("surfaces an amount that could not be totalled instead of hiding it", () => {
    expect(journalTotalsTile(null, "All matching entries")).toEqual({
      value: "Unavailable",
      note: "An amount cannot be totalled exactly",
    });
  });
});
