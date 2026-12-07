import { describe, expect, it } from "vitest";
import { amountsTile } from "./figures";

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
