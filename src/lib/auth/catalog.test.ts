import { describe, expect, it } from "vitest";
import {
  MERCHANT_PERMISSION_AREAS,
  PERMISSIONS as P,
  PERMISSION_AREAS,
  PERMISSION_NAMES,
  ROLES,
  type PermissionCode,
} from "./catalog";

// The platform's roles (decided 2026-11-13): CEO, COO, CBO, Finance, Super admin and Admin for
// staff; the merchant's own four roles for its users. Contract → Permission codes.

const codesOf = (code: string) => ROLES.find((role) => role.code === code)?.permissions ?? [];
const holders = (permission: PermissionCode) =>
  ROLES.filter((role) => role.permissions.includes(permission))
    .map((role) => role.code)
    .sort();

const STAFF_CODES = Object.values(P).filter((code) => code.startsWith("backoffice.")) as PermissionCode[];
const VIEWS = [P.merchantView, P.collectionView, P.payoutView, P.ledgerView, P.reportView];

describe("platform roles", () => {
  it("are the six staff roles, the three operational ones and the merchant's four", () => {
    expect(ROLES.filter((role) => role.audience === "STAFF").map((role) => role.code)).toEqual([
      "BACKOFFICE_CEO",
      "BACKOFFICE_COO",
      "BACKOFFICE_CBO",
      "BACKOFFICE_FINANCE",
      "BACKOFFICE_SUPER_ADMIN",
      "BACKOFFICE_ADMIN",
      "BACKOFFICE_PAYOUT",
      "BACKOFFICE_COLLECTIONS",
      "BACKOFFICE_ONBOARDING",
    ]);
    expect(ROLES.filter((role) => role.audience === "MERCHANT").map((role) => role.code)).toEqual([
      "MERCHANT_VIEWER",
      "MERCHANT_MAKER",
      "MERCHANT_CHECKER",
      "MERCHANT_ADMIN",
    ]);
  });

  it("let the CEO read every area and the audit log, and change nothing", () => {
    expect([...codesOf("BACKOFFICE_CEO")].sort()).toEqual([...VIEWS, P.auditView].sort());
  });

  it("let the CEO, COO, CBO and Finance read every area", () => {
    for (const role of ["BACKOFFICE_CEO", "BACKOFFICE_COO", "BACKOFFICE_CBO", "BACKOFFICE_FINANCE"])
      expect(codesOf(role)).toEqual(expect.arrayContaining(VIEWS));
  });

  it("give the CBO merchants, KYB, features, fees and enabling payouts", () => {
    for (const code of [
      P.kybApprove,
      P.featureManage,
      P.feeManage,
      P.payoutFeeManage,
      P.payoutEnable,
    ])
      expect(holders(code)).toEqual(["BACKOFFICE_CBO", "BACKOFFICE_SUPER_ADMIN"]);
  });

  it("give Onboarding merchant edits and KYB review, with the CBO and Super admin", () => {
    for (const code of [P.merchantEdit, P.kybReview])
      expect(holders(code)).toEqual(["BACKOFFICE_CBO", "BACKOFFICE_ONBOARDING", "BACKOFFICE_SUPER_ADMIN"]);
  });

  it("give the COO webhooks, providers and routes, and Payouts the payout file work", () => {
    for (const code of [
      P.webhookBulkResend,
      P.providerManage,
      P.routeManage,
      P.payoutWebhookResend,
      P.payoutWebhookBulkResend,
    ])
      expect(holders(code)).toEqual(["BACKOFFICE_COO", "BACKOFFICE_SUPER_ADMIN"]);
    for (const code of [P.payoutUpload, P.payoutStatusQuery, P.beneficiaryManage])
      expect(holders(code)).toEqual(["BACKOFFICE_COO", "BACKOFFICE_PAYOUT", "BACKOFFICE_SUPER_ADMIN"]);
  });

  it("give Collections the suspense queue and webhook resends, with the COO", () => {
    for (const code of [P.suspenseWork, P.suspenseResolve, P.webhookResend])
      expect(holders(code)).toEqual(["BACKOFFICE_COLLECTIONS", "BACKOFFICE_COO", "BACKOFFICE_SUPER_ADMIN"]);
  });

  it("give Finance payout approvals, screening, adjustments and float funding", () => {
    for (const code of [P.payoutApprove, P.screeningReview, P.ledgerAdjust, P.floatFund])
      expect(holders(code)).toEqual(["BACKOFFICE_FINANCE", "BACKOFFICE_SUPER_ADMIN"]);
  });

  it("let Operations and Finance propose platform payments, and only Finance approve them", () => {
    expect(holders(P.platformPropose)).toEqual([...holders(P.refundPropose), "BACKOFFICE_FINANCE"].sort());
    expect(holders(P.platformApprove)).toEqual(holders(P.refundApprove));
    expect(P.platformPropose).toBe("backoffice.platform.propose");
    expect(P.platformApprove).toBe("backoffice.platform.approve");
    expect(PERMISSION_NAMES["backoffice.platform.propose"]).toBe("Propose platform payments");
    expect(PERMISSION_NAMES["backoffice.platform.approve"]).toBe("Approve platform payments");
  });

  it("keep payouts maker-checker across roles: the COO prepares, Finance approves", () => {
    expect(codesOf("BACKOFFICE_COO")).not.toContain(P.payoutApprove);
    expect(codesOf("BACKOFFICE_FINANCE")).not.toContain(P.payoutUpload);
  });

  it("give the Admin staff accounts, roles and the audit log only: no area, no money", () => {
    expect([...codesOf("BACKOFFICE_ADMIN")].sort()).toEqual(
      [P.staffManage, P.roleManage, P.auditView].sort()
    );
    expect(holders(P.staffManage)).toEqual(["BACKOFFICE_ADMIN", "BACKOFFICE_SUPER_ADMIN"]);
    expect(holders(P.roleManage)).toEqual(["BACKOFFICE_ADMIN", "BACKOFFICE_SUPER_ADMIN"]);
  });

  it("give the Super admin every staff permission and no merchant one", () => {
    expect([...codesOf("BACKOFFICE_SUPER_ADMIN")].sort()).toEqual([...STAFF_CODES].sort());
  });

  it("let the Merchant admin create payouts too, alongside the Maker (decided 2026-12-25)", () => {
    expect(holders(P.merchantPayoutCreate)).toEqual(["MERCHANT_MAKER", "MERCHANT_ADMIN"].sort());
  });

  it("never mix audiences", () => {
    for (const role of ROLES)
      expect(
        role.permissions.every((code) =>
          code.startsWith(role.audience === "STAFF" ? "backoffice." : "merchant.")
        )
      ).toBe(true);
  });
});

describe("permission areas", () => {
  it("group every back-office permission somewhere, so the role editor can show and revoke it", () => {
    const grouped = new Set(PERMISSION_AREAS.flatMap((area) => area.permissions));
    const backOffice = Object.values(P).filter((code) => !code.startsWith("merchant."));
    expect(backOffice.filter((code) => !grouped.has(code))).toEqual([]);
  });

  it("group every merchant permission, for showing what a merchant role grants", () => {
    const grouped = new Set(MERCHANT_PERMISSION_AREAS.flatMap((area) => area.permissions));
    const merchant = Object.values(P).filter((code) => code.startsWith("merchant."));
    expect(merchant.filter((code) => !grouped.has(code))).toEqual([]);
  });
});
