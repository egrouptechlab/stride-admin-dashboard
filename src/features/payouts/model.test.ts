import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ROLES } from "@/lib/auth/catalog";
import {
  DESTINATION_TYPE_LABELS,
  ORIGIN_LABELS,
  PAYOUT_LOOKS,
  PURPOSE_LABELS,
  RAIL_LABELS,
  originHref,
} from "./model";

const schema = readFileSync(join(process.cwd(), "docs/sql/payout_schema.sql"), "utf8");
/** The values of `column ENUM(...)` in the payout table, as the service sends them. */
function enumOf(column: string) {
  const table = schema.slice(schema.indexOf("CREATE TABLE payout ("));
  const match = table.match(new RegExp(`\\n\\s*${column}\\s+ENUM\\(([^)]*)\\)`));
  return [...match![1].matchAll(/'([A-Z_]+)'/g)].map((value) => value[1]).sort();
}

describe("payout model (PAY-01)", () => {
  it("labels every status, purpose, origin and destination type the schema allows", () => {
    expect(Object.keys(PAYOUT_LOOKS).sort()).toEqual(enumOf("status"));
    expect(Object.keys(PURPOSE_LABELS).sort()).toEqual(enumOf("purpose"));
    expect(Object.keys(ORIGIN_LABELS).sort()).toEqual(enumOf("origin_system"));
    expect(Object.keys(DESTINATION_TYPE_LABELS).sort()).toEqual(enumOf("destination_type"));
    expect(Object.keys(RAIL_LABELS).sort()).toEqual(
      ["MOBILE_MONEY", "PESALINK", "BANK_EFT", "RTGS", "B2B"].sort()
    );
  });

  it("links a suspense refund to its case and leaves other origins as text", () => {
    expect(originHref("suspense_case:42")).toBe("/collections/suspense/42");
    expect(originHref("remittance:9")).toBeNull();
    expect(originHref("suspense_case:abc")).toBeNull();
    expect(originHref(null)).toBeNull();
  });

  it("gives collections and finance read-only payout access (decided 2026-11-12)", () => {
    const actions = [
      "psp.payout.upload",
      "psp.payout.status_query",
      "psp.payout.approve",
      "psp.screening.review",
      "psp.beneficiary.manage",
      "psp.route.manage",
    ];
    for (const code of [
      "PSP_COLLECTIONS_AGENT",
      "PSP_COLLECTIONS_SUPERVISOR",
      "PSP_FINANCE_ANALYST",
      "PSP_FINANCE_CONTROLLER",
    ]) {
      const role = ROLES.find((candidate) => candidate.code === code)!;
      expect(role.permissions, code).toContain("psp.payout.view");
      expect(
        role.permissions.filter((permission) => actions.includes(permission)),
        code
      ).toEqual([]);
    }
  });
});
