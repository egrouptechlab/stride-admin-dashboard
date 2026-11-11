import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { hasAnyPermission, hasPermission } from "./grants";

describe("client-safe grant checks", () => {
  const grants = [{ permissionCode: "psp.payout.view" }, { permissionCode: "psp.payout.upload" }];

  it("match a permission code exactly", () => {
    expect(hasPermission(grants, "psp.payout.view")).toBe(true);
    expect(hasPermission(grants, "psp.payout.approve")).toBe(false);
    expect(hasPermission(grants, "psp.payout")).toBe(false);
  });

  it("open a page that any one of several codes opens", () => {
    expect(hasAnyPermission(grants, ["psp.ledger.view", "psp.payout.view"])).toBe(true);
    expect(hasAnyPermission(grants, ["psp.ledger.view"])).toBe(false);
    expect(hasAnyPermission(grants, [])).toBe(false);
  });

  it("does not pull server-only modules into client bundles", () => {
    const source = readFileSync(join(process.cwd(), "src/lib/auth/grants.ts"), "utf8");
    expect(source).not.toMatch(/mock-api|server-only|next\/headers/);
  });
});
