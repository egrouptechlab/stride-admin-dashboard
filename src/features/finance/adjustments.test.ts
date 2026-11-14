import { describe, expect, it } from "vitest";
import {
  adjustmentBody,
  adjustmentProblems,
  entryTotals,
  mirrorLines,
  type AdjustmentDraft,
  type DraftLine,
} from "./adjustments";

// FIN-06: the balanced-entry editor (spec FIN-06, contract → Adjustments and reversals). The
// ledger is the authority; these rules let the form say what's wrong before anything is sent.

const line = (accountId: number | null, debit = "", credit = ""): DraftLine => ({
  accountId,
  debit,
  credit,
});
const draft = (lines: DraftLine[], extra: Partial<AdjustmentDraft> = {}): AdjustmentDraft => ({
  currency: "KES",
  description: "Fee charged twice on SJK3L9XQ2P",
  source_reference: "received_payment:8812",
  lines,
  ...extra,
});
const balanced = [line(7, "500"), line(31, "", "500")];

describe("running totals", () => {
  it("adds debits and credits exactly at the ledger's largest amounts", () => {
    const totals = entryTotals([
      line(1, "9,999,999,999,999"),
      line(2, "9999999999999"),
      line(3, "", "19999999999998"),
    ]);
    expect(totals).toEqual({
      debit: "19999999999998",
      credit: "0",
      difference: "19999999999998",
      balanced: false,
    });
  });

  it("shows the difference as debits minus credits, and skips amounts it can't read", () => {
    expect(entryTotals([line(1, "1200"), line(2, "", "700"), line(3, "12.50")])).toEqual({
      debit: "1200",
      credit: "700",
      difference: "500",
      balanced: false,
    });
    expect(entryTotals([line(1, "", "300")]).difference).toBe("-300");
  });

  it("is not balanced while nothing is entered", () => {
    expect(entryTotals([line(1), line(2)]).balanced).toBe(false);
  });
});

describe("what the editor refuses (spec FIN-06)", () => {
  it("accepts a balanced, two-line, one-currency entry", () => {
    expect(adjustmentProblems(draft(balanced))).toEqual({});
  });

  it("needs at least two lines and no more than twenty", () => {
    expect(adjustmentProblems(draft([line(7, "500")])).lines).toMatch(/at least two lines/);
    const many = Array.from({ length: 21 }, (_, index) => line(index + 1, "1"));
    expect(adjustmentProblems(draft(many)).lines).toMatch(/20 lines/);
  });

  it("makes each line a debit or a credit, never both and never neither", () => {
    const problems = adjustmentProblems(
      draft([line(7, "500", "500"), line(31), line(32, "", "500")])
    );
    expect(problems["lines.0.debit"]).toMatch(/debit or a credit, not both/);
    expect(problems["lines.1.debit"]).toMatch(/Enter a debit or a credit/);
  });

  it("takes whole amounts of at least 1 only", () => {
    for (const amount of ["12.50", "0", "-5", "1e3", "10000000000000"]) {
      const problems = adjustmentProblems(draft([line(7, amount), line(31, "", "500")]));
      expect(problems["lines.0.debit"], amount).toBeTruthy();
    }
    const credit = adjustmentProblems(draft([line(7, "500"), line(31, "", "5.5")]));
    expect(credit["lines.1.credit"]).toBeTruthy();
  });

  it("needs an account on every line, each used once", () => {
    const problems = adjustmentProblems(
      draft([line(null, "500"), line(31, "", "250"), line(31, "", "250")])
    );
    expect(problems["lines.0.account_id"]).toMatch(/Choose an account/);
    expect(problems["lines.2.account_id"]).toMatch(/already on line 2/);
  });

  it("refuses an entry whose debits and credits differ, saying by how much", () => {
    const problems = adjustmentProblems(draft([line(7, "1500"), line(31, "", "1000")]));
    expect(problems.lines).toBe("Debits and credits differ by KES 500");
  });

  it("needs a currency, a description and the reference it corrects", () => {
    const problems = adjustmentProblems(
      draft(balanced, { currency: "kes", description: "  x ", source_reference: "ab" })
    );
    expect(Object.keys(problems).sort()).toEqual(["currency", "description", "source_reference"]);
    expect(
      adjustmentProblems(draft(balanced, { source_reference: "r".repeat(81) })).source_reference
    ).toBeTruthy();
    expect(
      adjustmentProblems(draft(balanced, { description: "d".repeat(256) })).description
    ).toBeTruthy();
  });
});

describe("what is sent", () => {
  it("sends each line as its account and one side, amounts ungrouped, text trimmed", () => {
    expect(
      adjustmentBody(
        draft([line(7, "12,500"), line(31, "", "12500")], {
          description: "  Fee charged twice  ",
          source_reference: " received_payment:8812 ",
        })
      )
    ).toEqual({
      currency: "KES",
      description: "Fee charged twice",
      source_reference: "received_payment:8812",
      lines: [
        { account_id: 7, debit: "12500" },
        { account_id: 31, credit: "12500" },
      ],
    });
  });

  it("sends nothing while the editor has problems", () => {
    expect(adjustmentBody(draft([line(7, "500"), line(31, "", "400")]))).toBeNull();
  });
});

describe("a reversal's lines (spec FIN-06)", () => {
  it("are the entry's lines with debit and credit swapped", () => {
    expect(
      mirrorLines([
        { account: { id: 3, name: "Clearing" }, debit: "12500", credit: "0" },
        { account: { id: 31, name: "Acme" }, debit: "0", credit: "12350" },
      ])
    ).toEqual([
      { account: { id: 3, name: "Clearing" }, debit: "0", credit: "12500" },
      { account: { id: 31, name: "Acme" }, debit: "12350", credit: "0" },
    ]);
  });
});
