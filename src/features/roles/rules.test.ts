import { describe, expect, it } from "vitest";
import { areaOf, audienceOf, isRoleCode, lockReason, matrixChanges, withEdits } from "./rules";

describe("permission areas and audiences", () => {
  it("groups codes into the portal's areas", () => {
    expect(areaOf("psp.kyb.approve")).toBe("Onboarding");
    expect(areaOf("psp.webhook.bulk_resend")).toBe("Collections");
    expect(areaOf("psp.screening.review")).toBe("Payouts");
    expect(areaOf("psp.float.fund")).toBe("Finance");
    expect(areaOf("psp.role.manage")).toBe("Administration");
    expect(areaOf("merchant.payout.approve")).toBe("Merchant portal");
  });

  it("gives merchant.* codes to merchant roles and psp.* codes to staff roles", () => {
    expect(audienceOf("merchant.payout.create")).toBe("MERCHANT");
    expect(audienceOf("psp.payout.approve")).toBe("STAFF");
  });
});

describe("role codes", () => {
  it("take 3 to 40 capitals, digits and underscores, starting with a letter", () => {
    expect(["PSP_RISK_ANALYST", "ABC", "OPS2"].every(isRoleCode)).toBe(true);
    expect(["AB", "psp_role", "1ROLE", "ROLE-X", "A".repeat(41)].some(isRoleCode)).toBe(false);
  });
});

describe("who may change a role (decided 2026-11-12)", () => {
  const own = new Set([7]);
  it("refuses a role you hold, so nobody widens their own access", () => {
    expect(lockReason({ id: 7, isSystem: false }, own)).toBe("You hold this role");
  });

  it("allows any other role, built-in ones included", () => {
    expect(lockReason({ id: 3, isSystem: true }, own)).toBeNull();
    expect(lockReason({ id: 9, isSystem: false }, own)).toBeNull();
  });
});

describe("the matrix save", () => {
  const roles = [
    { id: 1, updatedAt: "2026-11-01T00:00:00Z" },
    { id: 2, updatedAt: "2026-11-02T00:00:00Z" },
  ];
  it("sends, per role that changed, what to grant and what to revoke with its version", () => {
    const saved = new Set(["1:psp.merchant.view", "2:psp.payout.view"]);
    const draft = new Set(["1:psp.merchant.view", "1:psp.merchant.edit"]);
    expect(matrixChanges(roles, saved, draft)).toEqual([
      { role_id: 1, updated_at: "2026-11-01T00:00:00Z", grant: ["psp.merchant.edit"], revoke: [] },
      { role_id: 2, updated_at: "2026-11-02T00:00:00Z", grant: [], revoke: ["psp.payout.view"] },
    ]);
  });

  it("sends nothing when the draft matches what is saved", () => {
    const saved = new Set(["1:psp.merchant.view"]);
    expect(matrixChanges(roles, saved, new Set(saved))).toEqual([]);
  });
});

describe("the matrix draft: the user's toggles over what is saved now", () => {
  it("keeps the user's edits and lets others' newer changes through after a refused save", () => {
    const edits = new Map([["1:psp.merchant.edit", true]]);
    // Someone else granted psp.kyb.review to role 2 meanwhile: it must not show as my revocation.
    const savedNow = new Set(["1:psp.merchant.view", "2:psp.kyb.review"]);
    const draft = withEdits(savedNow, edits);
    expect([...draft].sort()).toEqual([
      "1:psp.merchant.edit",
      "1:psp.merchant.view",
      "2:psp.kyb.review",
    ]);
    expect(
      matrixChanges(
        [
          { id: 1, updatedAt: "v" },
          { id: 2, updatedAt: "v" },
        ],
        savedNow,
        draft
      )
    ).toEqual([{ role_id: 1, updated_at: "v", grant: ["psp.merchant.edit"], revoke: [] }]);
  });

  it("applies a toggle off to a permission that is saved", () => {
    expect(
      withEdits(new Set(["1:psp.merchant.edit"]), new Map([["1:psp.merchant.edit", false]]))
    ).toEqual(new Set());
  });
});
