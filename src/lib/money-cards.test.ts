import { describe, expect, it } from "vitest";
import { moneyCard, moneyCardsSchema } from "./money-cards";

// Money cards on lists (contract → Lists → Money cards): the BFF sums, these only choose what to
// show and say what it counts.

describe("money cards", () => {
  it("shows one currency exactly, with how many rows it adds up", () => {
    expect(moneyCard([{ currency: "KES", count: 3, amount: "12500" }], "payments", false)).toEqual({
      value: "KES 12,500",
      note: "3 payments",
    });
    expect(
      moneyCard([{ currency: "KES", count: 1, amount: "9007199254740993" }], "payouts", false)
    ).toEqual({ value: "KES 9,007,199,254,740,993", note: "1 payout" });
  });

  it("says when the figure follows the list's filters", () => {
    expect(moneyCard([{ currency: "KES", count: 2, amount: "500" }], "pushes", true).note).toBe(
      "2 pushes · for these filters"
    );
  });

  it("leads with the currency most rows are in, and says more currencies are summed apart", () => {
    expect(
      moneyCard(
        [
          { currency: "UGX", count: 1, amount: "900000" },
          { currency: "KES", count: 4, amount: "2000" },
          { currency: "TZS", count: 2, amount: "15000" },
        ],
        "payments",
        false
      )
    ).toEqual({ value: "KES 2,000", note: "4 payments · +2 more currencies" });
  });

  it("shows nothing summed as a dash", () => {
    expect(moneyCard([], "payments", true)).toEqual({ value: "—", note: "None for these filters" });
  });

  it("refuses a sum that isn't whole units, so a float never reaches a card", () => {
    const row = { currency: "KES", count: 1, amount: "12.50" };
    expect(moneyCardsSchema(["paid"]).safeParse({ paid: [row] }).success).toBe(false);
    expect(
      moneyCardsSchema(["paid"]).safeParse({ paid: [{ ...row, amount: "1250" }] }).success
    ).toBe(true);
  });
});
