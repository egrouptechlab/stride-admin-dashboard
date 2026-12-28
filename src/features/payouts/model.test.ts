import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ROLES } from "@/lib/auth/catalog";
import { DESTINATION_TYPE_LABELS, RAIL_LABELS } from "./model";

// docs/sql/* is local reference material (.gitignore: "local documentation and Claude Code
// configuration") and never reaches CI's checkout, so the schema-conformance check below only
// runs where the file is actually present (a dev machine with docs/ checked out).
const schemaPath = join(process.cwd(), "docs/sql/payout_schema.sql");
const schema = existsSync(schemaPath) ? readFileSync(schemaPath, "utf8") : null;
/** The values of `column ENUM(...)` in the payout table, as the service sends them. */
function enumOf(column: string) {
  const table = schema!.slice(schema!.indexOf("CREATE TABLE payout ("));
  const match = table.match(new RegExp(`\\n\\s*${column}\\s+ENUM\\(([^)]*)\\)`));
  return [...match![1].matchAll(/'([A-Z_]+)'/g)].map((value) => value[1]).sort();
}

describe("payout model (PAY-01)", () => {
  it.skipIf(!schema)("labels every destination type the schema allows, and every rail", () => {
    expect(Object.keys(DESTINATION_TYPE_LABELS).sort()).toEqual(enumOf("destination_type"));
    expect(Object.keys(RAIL_LABELS).sort()).toEqual(
      ["MOBILE_MONEY", "PESALINK", "BANK_EFT", "RTGS", "B2B"].sort()
    );
  });

  it("lets the CEO and CBO read payouts without operating them (decided 2026-11-13)", () => {
    const actions = [
      "backoffice.payout.upload",
      "backoffice.payout.status_query",
      "backoffice.payout.approve",
      "backoffice.screening.review",
      "backoffice.beneficiary.manage",
      "backoffice.route.manage",
    ];
    for (const code of ["BACKOFFICE_CEO", "BACKOFFICE_CBO"]) {
      const role = ROLES.find((candidate) => candidate.code === code)!;
      expect(role.permissions, code).toContain("backoffice.payout.view");
      expect(
        role.permissions.filter((permission) => actions.includes(permission)),
        code
      ).toEqual([]);
    }
  });
});
