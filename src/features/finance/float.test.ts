import { describe, expect, it } from "vitest";
import { floatAmountProblem, plannedLines, sweepShortfall } from "./float";

// FIN-07 (spec FIN-07; contract → Float funding and sweeps): each guided form shows the two lines
// it will post before anyone confirms, and checks the amount before anything is sent.

describe("the two lines each form posts (spec FIN-07)", () => {
  it("funds the float: debit the funding account's float, credit float funding", () => {
    expect(
      plannedLines("FUND", { floatAccount: "M-Pesa B2C account float (KES)", amount: "500000" })
    ).toEqual([
      { account: "M-Pesa B2C account float (KES)", debit: "500000", credit: "0" },
      { account: "Float funding", debit: "0", credit: "500000" },
    ]);
  });

  it("starts a sweep: debit float in transit, credit the paybill's clearing", () => {
    expect(
      plannedLines("START_SWEEP", {
        clearingAccount: "Paybill 400200 clearing (KES)",
        amount: "200000",
      })
    ).toEqual([
      { account: "Float in transit", debit: "200000", credit: "0" },
      { account: "Paybill 400200 clearing (KES)", debit: "0", credit: "200000" },
    ]);
  });

  it("completes a sweep: debit the float that received it, credit float in transit", () => {
    expect(
      plannedLines("COMPLETE_SWEEP", {
        floatAccount: "M-Pesa B2C account float (KES)",
        amount: "199850",
      })
    ).toEqual([
      { account: "M-Pesa B2C account float (KES)", debit: "199850", credit: "0" },
      { account: "Float in transit", debit: "0", credit: "199850" },
    ]);
  });

  it("shows no lines until there is an amount it can read", () => {
    expect(plannedLines("FUND", { floatAccount: "Float", amount: "12.5" })).toEqual([]);
  });
});

describe("amounts", () => {
  it("takes whole amounts of at least 1, grouped or not", () => {
    expect(floatAmountProblem("500,000")).toBeNull();
    for (const text of ["", "0", "12.50", "-5", "1e3", "10000000000000"])
      expect(floatAmountProblem(text), text).toBeTruthy();
  });

  it("completes a sweep with at most what was sent", () => {
    expect(floatAmountProblem("200000", "200000")).toBeNull();
    expect(floatAmountProblem("200001", "200000")).toMatch(/more than was sent/);
  });

  it("says what stays in transit when less arrived, exactly", () => {
    expect(sweepShortfall("200000", "199850")).toBe("150");
    expect(sweepShortfall("200000", "200000")).toBe("0");
    expect(sweepShortfall("9999999999999", "1")).toBe("9999999999998");
    expect(sweepShortfall("200000", "abc")).toBeNull();
  });
});
