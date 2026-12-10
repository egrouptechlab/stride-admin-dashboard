import { describe, expect, it } from "vitest";
import { madeColumns, payoutColumns } from "./parts";

describe("the payout list's Provider result column", () => {
  it("is visible by default on /payouts/list, not hidden behind the Columns menu", () => {
    const result = payoutColumns.find((column) => column.id === "result");
    expect(result?.optional).toBeFalsy();
  });

  it("stays absent from Payouts made, where every row is already paid", () => {
    expect(madeColumns.find((column) => column.id === "result")).toBeUndefined();
  });
});
