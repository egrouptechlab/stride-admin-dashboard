/**
 * Roles & permissions rules (contract → Roles), shared by the page, its actions and the mock BFF.
 * The identity service enforces them again.
 */

export type Audience = "STAFF" | "MERCHANT";

/** The matrix's groups, in the order the page shows them. */
export const AREAS = [
  "Onboarding",
  "Collections",
  "Payouts",
  "Finance",
  "Administration",
  "Merchant portal",
] as const;
export type Area = (typeof AREAS)[number];

const AREA_OF_PREFIX: Readonly<Record<string, Area>> = {
  merchant: "Onboarding",
  kyb: "Onboarding",
  feature: "Onboarding",
  collection: "Collections",
  suspense: "Collections",
  webhook: "Collections",
  provider: "Collections",
  fee: "Collections",
  payout: "Payouts",
  beneficiary: "Payouts",
  route: "Payouts",
  screening: "Payouts",
  ledger: "Finance",
  report: "Finance",
  float: "Finance",
  audit: "Administration",
  staff: "Administration",
  role: "Administration",
};

/** `psp.kyb.approve` → Onboarding; every `merchant.*` code → Merchant portal. */
export function areaOf(code: string): Area {
  if (code.startsWith("merchant.")) return "Merchant portal";
  return AREA_OF_PREFIX[code.split(".")[1] ?? ""] ?? "Administration";
}

/** Who a permission is for: `merchant.*` codes for merchant roles, the rest for staff roles. */
export const audienceOf = (code: string): Audience =>
  code.startsWith("merchant.") ? "MERCHANT" : "STAFF";

const ROLE_CODE = /^[A-Z][A-Z0-9_]{2,39}$/;
export const isRoleCode = (code: string) => ROLE_CODE.test(code);

/**
 * Why the caller can't change a role, or null when they can. Any role may be edited, built-in
 * ones included (decided 2026-11-12), except one the caller holds: nobody widens their own access.
 */
export function lockReason(
  role: { id: number; isSystem: boolean },
  ownRoleIds: ReadonlySet<number>
): string | null {
  return ownRoleIds.has(role.id) ? "You hold this role" : null;
}

/** One matrix cell: `"<roleId>:<permission code>"`. */
export const cellKey = (roleId: number, code: string) => `${roleId}:${code}`;

export interface RoleChange {
  role_id: number;
  updated_at: string;
  grant: string[];
  revoke: string[];
}

/** The `POST /roles/permissions` body: per changed role, its grants, revocations and version. */
export function matrixChanges(
  roles: readonly { id: number; updatedAt: string }[],
  saved: ReadonlySet<string>,
  draft: ReadonlySet<string>
): RoleChange[] {
  const codesOf = (cells: ReadonlySet<string>, roleId: number) =>
    [...cells]
      .filter((cell) => cell.startsWith(`${roleId}:`))
      .map((cell) => cell.slice(String(roleId).length + 1));
  return roles
    .map((role) => {
      const before = new Set(codesOf(saved, role.id));
      const after = new Set(codesOf(draft, role.id));
      return {
        role_id: role.id,
        updated_at: role.updatedAt,
        grant: [...after].filter((code) => !before.has(code)).sort(),
        revoke: [...before].filter((code) => !after.has(code)).sort(),
      };
    })
    .filter((change) => change.grant.length || change.revoke.length);
}

/**
 * The matrix as the user sees it: their toggles (`cell → wanted`) laid over what is saved now. Kept
 * as edits rather than a full copy, so after a refused stale save the newer changes of others come
 * through instead of showing as the user's own revocations.
 */
export function withEdits(
  saved: ReadonlySet<string>,
  edits: ReadonlyMap<string, boolean>
): Set<string> {
  const draft = new Set(saved);
  for (const [cell, wanted] of edits) {
    if (wanted) draft.add(cell);
    else draft.delete(cell);
  }
  return draft;
}
