import { describe, expect, it } from "vitest";
import { ROLES } from "@/lib/auth/catalog";
import type { EffectiveGrant } from "@/lib/auth/grants";
import { navigationContext, navigationFor } from "./navigation";
import { featuresFor, landingPath, openWorkspaces, workspaceAccess } from "./workspaces";

/** The grants a set of platform roles gives, as the BFF resolves them. */
function grantsOf(...codes: string[]): EffectiveGrant[] {
  const permissions = new Set(
    codes.flatMap((code) => ROLES.find((role) => role.code === code)!.permissions)
  );
  return [...permissions].map((permissionCode) => ({ permissionCode }));
}
const ids = (grants: EffectiveGrant[]) => openWorkspaces(grants).map((workspace) => workspace.id);

describe("workspaces", () => {
  it("open for the team whose view permission the user holds", () => {
    expect(ids(grantsOf("PSP_ONBOARDING_OFFICER"))).toEqual(["onboarding"]);
    // Collections and finance also read payouts (spec PAY-01; decided 2026-11-12), and payout
    // viewers read Finance's balances and holds (spec FIN-01, FIN-05; decided 2026-11-13).
    expect(ids(grantsOf("PSP_COLLECTIONS_AGENT"))).toEqual(["collections", "payouts", "finance"]);
    expect(ids(grantsOf("PSP_PAYOUT_OPERATOR"))).toEqual(["payouts", "finance"]);
    // Finance also reads collections, for both sides of a break (spec FIN-04; decided 2026-11-13).
    expect(ids(grantsOf("PSP_FINANCE_CONTROLLER"))).toEqual(["collections", "payouts", "finance"]);
    expect(ids(grantsOf("PSP_ADMIN"))).toEqual(["admin"]);
  });

  it("open onboarding to the collections supervisor and payout approver, for their setup on the merchant profile (ONB-07, ONB-08)", () => {
    expect(ids(grantsOf("PSP_COLLECTIONS_SUPERVISOR"))).toEqual([
      "onboarding",
      "collections",
      "payouts",
      "finance",
    ]);
    expect(ids(grantsOf("PSP_PAYOUT_APPROVER"))).toEqual(["onboarding", "payouts", "finance"]);
  });

  it("open every workspace to the auditor, and several to a user with several roles", () => {
    expect(ids(grantsOf("PSP_AUDITOR"))).toEqual([
      "onboarding",
      "collections",
      "payouts",
      "finance",
      "admin",
    ]);
    expect(ids(grantsOf("PSP_PAYOUT_OPERATOR", "PSP_FINANCE_ANALYST"))).toEqual([
      "collections",
      "payouts",
      "finance",
    ]);
  });

  it("open none for a merchant's role", () => {
    expect(ids(grantsOf("MERCHANT_MAKER"))).toEqual([]);
  });
});

describe("landingPath", () => {
  it("goes straight into a user's only workspace", () => {
    expect(landingPath(grantsOf("PSP_COLLECTIONS_AGENT"))).toBe("/collections");
    expect(landingPath(grantsOf("PSP_ADMIN"))).toBe("/admin");
  });

  it("doesn't count another team's read-only Payouts when choosing where to land", () => {
    expect(landingPath(grantsOf("PSP_COLLECTIONS_AGENT"))).toBe("/collections");
    expect(landingPath(grantsOf("PSP_FINANCE_ANALYST"))).toBe("/finance");
    expect(landingPath(grantsOf("PSP_FINANCE_CONTROLLER"))).toBe("/finance");
    expect(landingPath(grantsOf("PSP_PAYOUT_OPERATOR"))).toBe("/payouts");
  });

  it("goes to the picker when there is a choice, or nothing to open", () => {
    expect(landingPath(grantsOf("PSP_PAYOUT_OPERATOR", "PSP_FINANCE_ANALYST"))).toBe("/workspaces");
    expect(landingPath([])).toBe("/workspaces");
  });
});

describe("featuresFor", () => {
  const featureIds = (workspace: string, grants: EffectiveGrant[]) =>
    featuresFor(workspace, grants).map((feature) => feature.id);

  it("lists only the features the user's permissions allow, in the spec's terms", () => {
    const agent = featureIds("collections", grantsOf("PSP_COLLECTIONS_AGENT"));
    expect(agent).toContain("COL-04");
    expect(agent).not.toContain("COL-07");
    expect(featureIds("collections", grantsOf("PSP_COLLECTIONS_SUPERVISOR"))).toContain("COL-07");
  });

  it("keeps approval and posting screens from users who can't act on them", () => {
    // The approval queue is readable by every payout viewer; only approvers decide (PAY-03,
    // decided 2026-11-12).
    expect(featureIds("payouts", grantsOf("PSP_PAYOUT_OPERATOR"))).toContain("PAY-03");
    expect(featureIds("payouts", grantsOf("PSP_PAYOUT_APPROVER"))).toContain("PAY-03");
    expect(featureIds("payouts", grantsOf("PSP_FINANCE_ANALYST"))).toContain("PAY-06");
    expect(featureIds("payouts", grantsOf("PSP_FINANCE_ANALYST"))).toContain("PAY-07");
    expect(featureIds("payouts", grantsOf("PSP_PAYOUT_OPERATOR"))).toContain("PAY-08");
    expect(featureIds("payouts", grantsOf("PSP_FINANCE_ANALYST"))).not.toContain("PAY-08");
    expect(featureIds("payouts", grantsOf("PSP_PAYOUT_OPERATOR"))).toContain("PAY-10");
    expect(featureIds("payouts", grantsOf("PSP_FINANCE_ANALYST"))).toContain("PAY-10");
    expect(featureIds("payouts", grantsOf("PSP_PAYOUT_APPROVER"))).toContain("PAY-09");
    expect(featureIds("payouts", grantsOf("PSP_PAYOUT_OPERATOR"))).not.toContain("PAY-09");
    expect(
      featuresFor("payouts", grantsOf("PSP_PAYOUT_APPROVER")).find(
        (feature) => feature.id === "PAY-09"
      )?.href
    ).toBe("/payouts/fee-plans");
    expect(featureIds("finance", grantsOf("PSP_FINANCE_ANALYST"))).not.toContain("FIN-06");
    expect(featureIds("onboarding", grantsOf("PSP_ONBOARDING_OFFICER"))).not.toContain("ONB-05");
  });

  it("is empty for a workspace the user can't open", () => {
    expect(featureIds("finance", grantsOf("PSP_ONBOARDING_OFFICER"))).toEqual([]);
  });

  it("shows payout viewers only Finance's balances and holds, linked (decided 2026-11-13)", () => {
    expect(featureIds("finance", grantsOf("PSP_PAYOUT_OPERATOR"))).toEqual(["FIN-01", "FIN-05"]);
    const built = featuresFor("finance", grantsOf("PSP_FINANCE_ANALYST"));
    expect(
      Object.fromEntries(built.filter((feature) => feature.href).map((f) => [f.id, f.href]))
    ).toEqual({
      "FIN-03": "/finance/controls",
      "FIN-01": "/finance/balances",
      "FIN-02": "/finance/accounts",
      "FIN-04": "/finance/reconciliation",
      "FIN-05": "/finance/holds",
    });
  });
});

describe("navigation", () => {
  it("maps a path to its workspace, the picker or the shared pages", () => {
    expect(navigationContext("/payouts")).toMatchObject({
      kind: "workspace",
      workspace: { id: "payouts" },
    });
    expect(navigationContext("/payouts/approvals")).toMatchObject({ workspace: { id: "payouts" } });
    expect(navigationContext("/audit")).toMatchObject({ workspace: { id: "admin" } });
    expect(navigationContext("/workspaces")).toEqual({ kind: "picker" });
    expect(navigationContext("/search")).toEqual({ kind: "shared" });
    // A path that only starts with the same letters is not inside the workspace.
    expect(navigationContext("/payoutsx")).toEqual({ kind: "shared" });
  });

  it("shows a menu item only when the user holds one of its permissions (X-02)", () => {
    const admin = navigationFor(navigationContext("/admin"), grantsOf("PSP_ADMIN"));
    const auditor = navigationFor(navigationContext("/admin"), grantsOf("PSP_AUDITOR"));
    const hrefs = (groups: typeof admin) =>
      groups.flatMap((group) => group.items.map((item) => item.href));
    expect(hrefs(admin)).toContain("/admin");
    expect(hrefs(auditor)).toContain("/admin");
    expect(
      hrefs(navigationFor(navigationContext("/payouts"), grantsOf("PSP_FINANCE_ANALYST")))
    ).toContain("/payouts/beneficiaries");
    expect(
      hrefs(navigationFor(navigationContext("/payouts"), grantsOf("PSP_FINANCE_ANALYST")))
    ).toContain("/payouts/float");
    expect(
      hrefs(navigationFor(navigationContext("/payouts"), grantsOf("PSP_PAYOUT_OPERATOR")))
    ).toContain("/payouts/webhooks");
    expect(
      hrefs(navigationFor(navigationContext("/payouts"), grantsOf("PSP_FINANCE_ANALYST")))
    ).toContain("/payouts/webhooks");
    expect(
      hrefs(navigationFor(navigationContext("/payouts"), grantsOf("PSP_PAYOUT_OPERATOR")))
    ).toContain("/payouts/routes");
    expect(
      hrefs(navigationFor(navigationContext("/payouts"), grantsOf("PSP_PAYOUT_APPROVER")))
    ).toContain("/payouts/fee-plans");
    expect(
      hrefs(navigationFor(navigationContext("/payouts"), grantsOf("PSP_PAYOUT_OPERATOR")))
    ).not.toContain("/payouts/fee-plans");
    expect(
      hrefs(navigationFor(navigationContext("/payouts"), grantsOf("PSP_FINANCE_ANALYST")))
    ).not.toContain("/payouts/routes");
    expect(
      hrefs(navigationFor(navigationContext("/payouts"), grantsOf("PSP_ONBOARDING_OFFICER")))
    ).not.toContain("/payouts/float");
    expect(navigationFor(navigationContext("/admin"), grantsOf("PSP_COLLECTIONS_AGENT"))).toEqual(
      []
    );
    // STK pushes (contract → STK pushes) read with psp.collection.view, like requests.
    expect(
      hrefs(navigationFor(navigationContext("/collections"), grantsOf("PSP_COLLECTIONS_AGENT")))
    ).toContain("/collections/pushes");
    expect(
      hrefs(navigationFor(navigationContext("/collections"), grantsOf("PSP_PAYOUT_OPERATOR")))
    ).not.toContain("/collections/pushes");
    // Reconciliation (FIN-04) reads with psp.ledger.view only, not with payout view.
    expect(
      hrefs(navigationFor(navigationContext("/finance"), grantsOf("PSP_FINANCE_ANALYST")))
    ).toContain("/finance/reconciliation");
    expect(
      hrefs(navigationFor(navigationContext("/finance"), grantsOf("PSP_PAYOUT_OPERATOR")))
    ).not.toContain("/finance/reconciliation");
  });

  it("has no menu on the picker", () => {
    expect(navigationFor({ kind: "picker" }, grantsOf("PSP_AUDITOR"))).toEqual([]);
  });
});

describe("workspaceAccess", () => {
  it("names the user's roles that open the workspace", () => {
    expect(workspaceAccess("payouts", ["Payout approver", "Onboarding officer"])).toMatchObject({
      roles: ["Payout approver"],
    });
  });

  it("says when the user can only look, not act", () => {
    expect(workspaceAccess("payouts", ["Auditor"])).toEqual({ roles: ["Auditor"], viewOnly: true });
    expect(workspaceAccess("payouts", ["Payout operator"]).viewOnly).toBe(false);
    expect(workspaceAccess("finance", ["Finance analyst"]).viewOnly).toBe(true);
    expect(workspaceAccess("finance", ["Finance controller"]).viewOnly).toBe(false);
    expect(workspaceAccess("admin", ["Auditor"]).viewOnly).toBe(true);
    expect(workspaceAccess("admin", ["PSP administrator"]).viewOnly).toBe(false);
  });

  it("ignores role names it doesn't know", () => {
    expect(workspaceAccess("payouts", ["Someone else"])).toEqual({ roles: [], viewOnly: true });
  });
});
