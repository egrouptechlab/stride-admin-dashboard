import { describe, expect, it } from "vitest";
import { PERMISSIONS as P, ROLES } from "@/lib/auth/catalog";
import type { EffectiveGrant } from "@/lib/auth/grants";
import { navigationContext, navigationFor } from "./navigation";
import {
  breadcrumbFor,
  builtFeatures,
  featuresFor,
  isMerchantOnlySession,
  landingPath,
  openWorkspaces,
  workspaceAccess,
} from "./workspaces";

/** The grants a set of platform roles gives, as the BFF resolves them. */
function grantsOf(...codes: string[]): EffectiveGrant[] {
  const permissions = new Set(
    codes.flatMap((code) => ROLES.find((role) => role.code === code)!.permissions)
  );
  return [...permissions].map((permissionCode) => ({ permissionCode }));
}
/** Grants no built-in role has, as a custom role made on the Roles page would give. */
const grantsWith = (...codes: string[]): EffectiveGrant[] =>
  codes.map((permissionCode) => ({ permissionCode }));
const ids = (grants: EffectiveGrant[]) => openWorkspaces(grants).map((workspace) => workspace.id);
const AREAS = ["onboarding", "collections", "payouts", "finance"];

describe("workspaces", () => {
  it("open every area to the CEO, COO, CBO and Finance, and Administration to the CEO (decided 2026-11-13)", () => {
    expect(ids(grantsOf("BACKOFFICE_CEO"))).toEqual([...AREAS, "admin"]);
    for (const role of ["BACKOFFICE_COO", "BACKOFFICE_CBO", "BACKOFFICE_FINANCE"])
      expect(ids(grantsOf(role)), role).toEqual(AREAS);
  });

  it("open only Administration to the Admin, and everything to the Super admin", () => {
    expect(ids(grantsOf("BACKOFFICE_ADMIN"))).toEqual(["admin"]);
    expect(ids(grantsOf("BACKOFFICE_SUPER_ADMIN"))).toEqual([...AREAS, "admin"]);
  });

  it("open for the team whose view permission the user holds, and its read-only neighbours", () => {
    expect(ids(grantsWith(P.merchantView))).toEqual(["onboarding"]);
    // Payout viewers read Finance's balances and holds (spec FIN-01, FIN-05; decided 2026-11-13).
    expect(ids(grantsWith(P.payoutView))).toEqual(["payouts", "finance"]);
    expect(ids(grantsWith(P.collectionView))).toEqual(["collections"]);
  });

  it("open only Merchant for a merchant's role, never a staff area", () => {
    for (const role of ["MERCHANT_VIEWER", "MERCHANT_MAKER", "MERCHANT_CHECKER", "MERCHANT_ADMIN"])
      expect(ids(grantsOf(role)), role).toEqual(["merchant"]);
  });
});

describe("isMerchantOnlySession", () => {
  it("is true for a merchant's own role, which opens Merchant and nothing else", () => {
    expect(isMerchantOnlySession(grantsOf("MERCHANT_VIEWER"))).toBe(true);
    expect(isMerchantOnlySession(grantsOf("MERCHANT_ADMIN"))).toBe(true);
  });

  it("is false for staff, even a role that opens only one area", () => {
    expect(isMerchantOnlySession(grantsOf("BACKOFFICE_ADMIN"))).toBe(false);
    expect(isMerchantOnlySession(grantsWith(P.collectionView))).toBe(false);
  });

  it("is false for a custom role that somehow combines Merchant with a staff area", () => {
    expect(isMerchantOnlySession(grantsWith(P.merchantDashboardView, P.collectionView))).toBe(
      false
    );
  });

  it("is false with no grants at all", () => {
    expect(isMerchantOnlySession([])).toBe(false);
  });
});

describe("landingPath", () => {
  it("goes straight into a user's only workspace", () => {
    expect(landingPath(grantsOf("BACKOFFICE_ADMIN"))).toBe("/admin");
    expect(landingPath(grantsWith(P.merchantView))).toBe("/onboarding");
  });

  it("doesn't count another team's read-only Payouts when choosing where to land", () => {
    expect(landingPath(grantsWith(P.collectionView, P.suspenseWork, P.payoutView))).toBe(
      "/collections"
    );
    expect(landingPath(grantsWith(P.payoutView, P.payoutUpload))).toBe("/payouts");
  });

  it("opens the first of several workspaces (no picker), and explains when there is nothing", () => {
    for (const role of ["BACKOFFICE_CEO", "BACKOFFICE_COO", "BACKOFFICE_CBO", "BACKOFFICE_FINANCE", "BACKOFFICE_SUPER_ADMIN"])
      expect(landingPath(grantsOf(role)), role).not.toBe("/workspaces");
    expect(landingPath([])).toBe("/workspaces");
  });

  it("lands a merchant's user in its own workspace", () => {
    expect(landingPath(grantsOf("MERCHANT_VIEWER"))).toBe("/merchant");
  });
});

describe("featuresFor", () => {
  const featureIds = (workspace: string, grants: EffectiveGrant[]) =>
    featuresFor(workspace, grants).map((feature) => feature.id);

  it("lists only the features the user's permissions allow, in the spec's terms", () => {
    // Collections reads collection-service live: its pages open with backoffice.collection.view, and
    // the screens the service has no route for (COL-02 to COL-06, COL-08) are hidden.
    expect(featureIds("collections", grantsOf("BACKOFFICE_COO"))).toEqual(["COL-01", "COL-07", "COL-CR"]);
    expect(featureIds("collections", grantsOf("BACKOFFICE_CBO"))).toContain("COL-07");
    expect(featureIds("collections", grantsOf("BACKOFFICE_ADMIN"))).toEqual([]);
  });

  it("keeps approval and posting screens from users who can't act on them", () => {
    expect(featureIds("payouts", grantsOf("BACKOFFICE_COO"))).toEqual(["PAY-11", "PAY-01", "PAY-TAR"]);
    expect(featureIds("payouts", grantsOf("BACKOFFICE_CBO"))).toContain("PAY-09");
    expect(featureIds("payouts", grantsOf("BACKOFFICE_COO"))).not.toContain("PAY-09");
    expect(
      featuresFor("payouts", grantsOf("BACKOFFICE_COO")).find((feature) => feature.id === "PAY-TAR")?.href
    ).toBe("/payouts/provider-tariffs");
    expect(
      featuresFor("payouts", grantsOf("BACKOFFICE_CBO")).find((feature) => feature.id === "PAY-09")?.href
    ).toBe("/payouts/fee-plans");
    expect(featureIds("finance", grantsOf("BACKOFFICE_FINANCE"))).toContain("FIN-06");
    expect(featureIds("finance", grantsOf("BACKOFFICE_CEO"))).not.toContain("FIN-06");
    expect(featureIds("onboarding", grantsOf("BACKOFFICE_CBO"))).toContain("ONB-05");
    expect(featureIds("onboarding", grantsOf("BACKOFFICE_COO"))).not.toContain("ONB-05");
  });

  it("is empty for a workspace the user can't open", () => {
    expect(featureIds("finance", grantsOf("BACKOFFICE_ADMIN"))).toEqual([]);
  });

  it("lists Merchant's three features for any merchant role, all three now built", () => {
    const merchant = featuresFor("merchant", grantsOf("MERCHANT_VIEWER"));
    expect(merchant.map((feature) => feature.id)).toEqual(["MER-01", "MER-02", "MER-03"]);
    expect(
      builtFeatures("merchant", grantsOf("MERCHANT_VIEWER")).map((feature) => feature.id)
    ).toEqual(["MER-01", "MER-02", "MER-03"]);
  });

  it("shows payout viewers only Finance's balances and holds, linked (decided 2026-11-13)", () => {
    expect(featureIds("finance", grantsWith(P.payoutView))).toEqual(["FIN-01", "FIN-05"]);
    const built = featuresFor("finance", grantsOf("BACKOFFICE_CEO"));
    expect(
      Object.fromEntries(built.filter((feature) => feature.href).map((f) => [f.id, f.href]))
    ).toEqual({
      "FIN-03": "/finance/controls",
      "FIN-01": "/finance/balances",
      "FIN-02": "/finance/accounts",
      "FIN-04": "/finance/reconciliation",
      "FIN-05": "/finance/holds",
      "FIN-08": "/finance/revenue",
    });
    expect(
      featuresFor("finance", grantsOf("BACKOFFICE_FINANCE")).find((feature) => feature.id === "FIN-06")
        ?.href
    ).toBe("/finance/adjustments");
  });
});

describe("navigation", () => {
  it("maps a path to its workspace, the picker or the shared pages", () => {
    expect(navigationContext("/payouts")).toMatchObject({
      kind: "workspace",
      workspace: { id: "payouts" },
    });
    expect(navigationContext("/payouts/charges")).toMatchObject({ workspace: { id: "payouts" } });
    expect(navigationContext("/audit")).toMatchObject({ workspace: { id: "admin" } });
    expect(navigationContext("/workspaces")).toEqual({ kind: "shared" });
    expect(navigationContext("/search")).toEqual({ kind: "shared" });
    // A path that only starts with the same letters is not inside the workspace.
    expect(navigationContext("/payoutsx")).toEqual({ kind: "shared" });
  });

  it("shows a menu item only when the user holds one of its permissions (X-02)", () => {
    // The items of the section a path sits in.
    const hrefs = (path: string, grants: EffectiveGrant[]) => {
      const context = navigationContext(path);
      const id = context.kind === "workspace" ? context.workspace.id : null;
      return navigationFor(grants)
        .filter((section) => section.id === id)
        .flatMap((section) => section.items.map((item) => item.href));
    };
    expect(hrefs("/admin", grantsOf("BACKOFFICE_ADMIN"))).toContain("/admin/users");
    expect(hrefs("/admin", grantsOf("BACKOFFICE_CEO"))).toContain("/audit");
    expect(hrefs("/admin", grantsOf("BACKOFFICE_COO"))).toEqual([]);
    expect(hrefs("/payouts", grantsOf("BACKOFFICE_FINANCE"))).toContain("/payouts/accounts");
    expect(hrefs("/payouts", grantsOf("BACKOFFICE_COO"))).toContain("/payouts/charges");
    expect(hrefs("/payouts", grantsOf("BACKOFFICE_CBO"))).toContain("/payouts/fee-plans");
    expect(hrefs("/payouts", grantsOf("BACKOFFICE_COO"))).not.toContain("/payouts/fee-plans");
    expect(hrefs("/payouts", grantsOf("BACKOFFICE_ADMIN"))).not.toContain("/payouts/accounts");
    // Payment requests read with backoffice.collection.view; STK pushes are hidden while
    // collection-service has no route for them.
    expect(hrefs("/collections", grantsOf("BACKOFFICE_COO"))).toContain("/collections/requests");
    expect(hrefs("/collections", grantsOf("BACKOFFICE_COO"))).not.toContain("/collections/pushes");
    expect(hrefs("/collections", grantsOf("BACKOFFICE_ADMIN"))).not.toContain("/collections/requests");
    // Reconciliation (FIN-04) reads with backoffice.ledger.view only, not with payout view.
    expect(hrefs("/finance", grantsOf("BACKOFFICE_FINANCE"))).toContain("/finance/reconciliation");
    expect(hrefs("/finance", grantsWith(P.payoutView))).not.toContain("/finance/reconciliation");
    // Float (FIN-07): ledger viewers read the page; the card is Finance's (backoffice.float.fund).
    expect(hrefs("/finance", grantsOf("BACKOFFICE_CEO"))).toContain("/finance/float");
    expect(
      featuresFor("finance", grantsOf("BACKOFFICE_FINANCE")).find((feature) => feature.id === "FIN-07")
        ?.href
    ).toBe("/finance/float");
    expect(featuresFor("finance", grantsOf("BACKOFFICE_CEO")).map((feature) => feature.id)).not.toContain(
      "FIN-07"
    );
    // Adjustments (FIN-06): ledger viewers read the list; Finance prepares and decides.
    expect(hrefs("/finance", grantsOf("BACKOFFICE_CEO"))).toContain("/finance/adjustments");
    expect(hrefs("/finance", grantsWith(P.payoutView))).not.toContain("/finance/adjustments");

    // Refunds: anyone who proposes or approves them; ledger viewers alone don't get the card.
    for (const code of [P.refundPropose, P.refundApprove])
      expect(
        featuresFor("finance", grantsWith(P.ledgerView, code)).map((feature) => feature.href)
      ).toContain("/finance/refunds");
    expect(hrefs("/finance", grantsWith(P.ledgerView))).not.toContain("/finance/refunds");

    // Platform payments: anyone who proposes or approves them; ledger viewers alone don't get the card.
    for (const code of [P.platformPropose, P.platformApprove])
      expect(
        featuresFor("finance", grantsWith(P.ledgerView, code)).map((feature) => feature.href)
      ).toContain("/finance/platform-payments");
    expect(hrefs("/finance", grantsWith(P.ledgerView))).not.toContain("/finance/platform-payments");

    // Revenue and costs (FIN-08) reads with backoffice.ledger.view; report view alone doesn't open it.
    expect(hrefs("/finance", grantsOf("BACKOFFICE_CEO"))).toContain("/finance/revenue");
    expect(hrefs("/finance", grantsWith(P.reportView))).not.toContain("/finance/revenue");
    expect(
      featuresFor("finance", grantsWith(P.reportView)).map((feature) => feature.id)
    ).not.toContain("FIN-08");
  });

  it("lists every section the user may open in one sidebar, whatever the page", () => {
    const sections = (grants: EffectiveGrant[]) =>
      navigationFor(grants).map((section) => section.id);
    expect(sections(grantsOf("BACKOFFICE_ADMIN"))).toEqual(["admin"]);
    expect(sections(grantsOf("BACKOFFICE_FINANCE"))).toEqual(
      expect.arrayContaining(["payouts", "finance"])
    );
    expect(sections([])).toEqual([]);
  });

  it("shows all three of Merchant's pages", () => {
    const sections = navigationFor(grantsOf("MERCHANT_VIEWER"));
    expect(sections).toHaveLength(1);
    expect(sections[0]).toMatchObject({ id: "merchant" });
    expect(sections[0].items.map((item) => item.href)).toEqual([
      "/merchant",
      "/merchant/payouts",
      "/merchant/collections",
    ]);
  });
});

describe("workspaceAccess", () => {
  it("names the user's roles that open the workspace", () => {
    expect(workspaceAccess("payouts", ["Finance", "Admin"])).toMatchObject({
      roles: ["Finance"],
    });
  });

  it("says when the user can only look, not act", () => {
    expect(workspaceAccess("payouts", ["CEO"])).toEqual({ roles: ["CEO"], viewOnly: true });
    expect(workspaceAccess("payouts", ["COO"]).viewOnly).toBe(false);
    expect(workspaceAccess("finance", ["COO"]).viewOnly).toBe(true);
    expect(workspaceAccess("finance", ["Finance"]).viewOnly).toBe(false);
    expect(workspaceAccess("onboarding", ["Finance"]).viewOnly).toBe(true);
    expect(workspaceAccess("onboarding", ["CBO"]).viewOnly).toBe(false);
    expect(workspaceAccess("admin", ["CEO"]).viewOnly).toBe(true);
    expect(workspaceAccess("admin", ["Admin"]).viewOnly).toBe(false);
  });

  it("ignores role names it doesn't know", () => {
    expect(workspaceAccess("payouts", ["Someone else"])).toEqual({ roles: [], viewOnly: true });
  });
});

describe("builtFeatures", () => {
  it("lists only the pages that exist: a workspace home shows no 'coming soon' cards", () => {
    const all = featuresFor("finance", grantsOf("BACKOFFICE_FINANCE"));
    const built = builtFeatures("finance", grantsOf("BACKOFFICE_FINANCE"));
    expect(built.length).toBeGreaterThan(0);
    expect(built.every((feature) => feature.href)).toBe(true);
    expect(built).toEqual(all.filter((feature) => feature.href));
  });

  it("lists nothing for a workspace the user can't open", () => {
    expect(builtFeatures("admin", grantsOf("BACKOFFICE_FINANCE"))).toEqual([]);
  });
});

describe("breadcrumbFor", () => {
  it("links a workspace to its home, and leaves the parts below it as text", () => {
    expect(breadcrumbFor("Finance")).toEqual([{ label: "Finance", href: "/finance" }]);
    expect(breadcrumbFor("Collections / Fee plans")).toEqual([
      { label: "Collections", href: "/collections" },
      { label: "Fee plans" },
    ]);
    expect(breadcrumbFor("Administration")).toEqual([{ label: "Administration", href: "/admin" }]);
  });

  it("leaves a section that isn't a workspace as text", () => {
    expect(breadcrumbFor("Workspaces")).toEqual([{ label: "Workspaces" }]);
    expect(breadcrumbFor("Records")).toEqual([{ label: "Records" }]);
  });
});
