import { describe, expect, it } from "vitest";
import { RESULT_PAGES } from "@/features/search/model";
import { entryHref, sourceHref, statementHref } from "./model";

// FIN-02: a ledger line's `source_reference` opens its origin (spec FIN-02 rules).

describe("ledger links", () => {
  it("opens a received payment in collections and a payout in payouts", () => {
    expect(sourceHref({ kind: "RECEIVED_PAYMENT", publicId: "0193a2b5-x" })).toBe(
      "/collections/payments/0193a2b5-x"
    );
    expect(sourceHref({ kind: "PAYOUT", publicId: "0193a2c0/y" })).toBe(
      "/payouts/list/0193a2c0%2Fy"
    );
  });

  it("shows any other source as text: no link", () => {
    expect(sourceHref(null)).toBeNull();
    expect(sourceHref({ kind: "REMITTANCE", publicId: "r-1" })).toBeNull();
  });

  it("links entries and statements inside finance", () => {
    expect(entryHref(70412)).toBe("/finance/entries/70412");
    expect(statementHref(31)).toBe("/finance/accounts/31");
  });

  it("lets global search open a ledger entry for ledger viewers only (X-03)", () => {
    expect(RESULT_PAGES.LEDGER_ENTRY).toMatchObject({ permission: "psp.ledger.view" });
    expect(RESULT_PAGES.LEDGER_ENTRY!.href("70412")).toBe("/finance/entries/70412");
  });
});
