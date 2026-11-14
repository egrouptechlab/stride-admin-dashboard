import {
  ArrowDownToLine,
  ArrowUpFromLine,
  BookOpenCheck,
  Building2,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";
import { PERMISSIONS as P, ROLES } from "@/lib/auth/catalog";
import { hasAnyPermission, type EffectiveGrant } from "@/lib/auth/grants";

export type WorkspaceId = "onboarding" | "collections" | "payouts" | "finance" | "admin";

/** A team's workspace: its home page, its menu, and who may open it (spec X-02). */
export interface Workspace {
  id: WorkspaceId;
  name: string;
  /** The team it serves, for the picker. */
  team: string;
  description: string;
  /** A few words for the picker's card; the description is for the workspace's own page. */
  tagline: string;
  /** Its home page; every page of the workspace sits under it (Administration also owns `/audit`). */
  href: string;
  /** Any one of these opens the workspace. */
  opensWith: readonly string[];
  /** Any one of these lets the user change things here; without them the workspace is view only. */
  actsWith: readonly string[];
  /**
   * Other teams read this workspace without working in it (Payouts for collections and finance,
   * decided 2026-11-12; Collections for finance, decided 2026-11-13): it opens for them, but
   * doesn't decide where they land after sign-in.
   */
  readByOtherTeams?: true;
  /**
   * Permissions that open the workspace read-only for another team, for a few of its features
   * (Finance's balances and holds for payout viewers, decided 2026-11-13). They never decide
   * where a user lands.
   */
  readsWith?: readonly string[];
  icon: LucideIcon;
  /** CSS colour of its accent: where you are, never status. */
  accent: string;
}

export const WORKSPACES: readonly Workspace[] = [
  {
    id: "onboarding",
    tagline: "Merchants from capture to live",
    name: "Onboarding",
    team: "Onboarding team",
    description: "Take merchants from first capture through KYB to live on collection and payout.",
    href: "/onboarding",
    opensWith: [P.merchantView],
    actsWith: [P.merchantEdit, P.kybReview, P.kybApprove, P.featureManage],
    icon: Building2,
    accent: "var(--psp-workspace-onboarding)",
  },
  {
    id: "collections",
    tagline: "Money in, suspense and webhooks",
    name: "Collections",
    team: "Collections team",
    description:
      "Follow money coming in: pushes, paybill payments, suspense and merchant webhooks.",
    href: "/collections",
    opensWith: [P.collectionView],
    actsWith: [P.suspenseWork, P.suspenseResolve, P.webhookResend, P.providerManage, P.feeManage],
    readByOtherTeams: true,
    icon: ArrowDownToLine,
    accent: "var(--psp-workspace-collections)",
  },
  {
    id: "payouts",
    tagline: "Money out, approvals and float",
    name: "Payouts",
    team: "Payout team",
    description:
      "Follow money going out on every rail, approve what needs a second person, keep float funded.",
    href: "/payouts",
    opensWith: [P.payoutView],
    actsWith: [
      P.payoutUpload,
      P.payoutStatusQuery,
      P.beneficiaryManage,
      P.routeManage,
      P.payoutApprove,
      P.screeningReview,
      P.payoutEnable,
      P.payoutFeeManage,
    ],
    readByOtherTeams: true,
    icon: ArrowUpFromLine,
    accent: "var(--psp-workspace-payouts)",
  },
  {
    id: "finance",
    tagline: "Ledger, holds and reconciliation",
    name: "Finance",
    team: "Finance team",
    description:
      "Work from the ledger: balances, statements, controls, reconciliation and adjustments.",
    href: "/finance",
    opensWith: [P.ledgerView, P.reportView],
    readsWith: [P.payoutView],
    actsWith: [P.ledgerAdjust, P.floatFund],
    icon: BookOpenCheck,
    accent: "var(--psp-workspace-finance)",
  },
  {
    id: "admin",
    tagline: "Staff, roles and the audit log",
    name: "Administration",
    team: "Admins, with the CEO reading",
    description: "Staff accounts, roles and channel access, and the audit log of every change.",
    href: "/admin",
    opensWith: [P.staffManage, P.auditView, P.roleManage],
    actsWith: [P.staffManage, P.roleManage],
    icon: ShieldCheck,
    accent: "var(--psp-workspace-admin)",
  },
];

/** Every permission that opens a workspace: its own team's and other teams' read-only ones. */
export const openingPermissions = (workspace: Workspace) => [
  ...workspace.opensWith,
  ...(workspace.readsWith ?? []),
];

/** The workspaces these grants open, in the picker's order. */
export function openWorkspaces(grants: readonly EffectiveGrant[]): Workspace[] {
  return WORKSPACES.filter((workspace) => hasAnyPermission(grants, openingPermissions(workspace)));
}

export const workspaceById = (id: string) => WORKSPACES.find((workspace) => workspace.id === id);

/**
 * Where a signed-in user starts: straight into their only workspace; otherwise the picker, which
 * also explains why a user with no workspace has nothing to open. A workspace other teams only
 * read doesn't count unless the user can act in it, so someone who works collections and reads
 * payouts still lands in Collections.
 */
export function landingPath(grants: readonly EffectiveGrant[]): string {
  const open = openWorkspaces(grants);
  const own = open.filter(
    (workspace) =>
      hasAnyPermission(grants, workspace.opensWith) &&
      (!workspace.readByOtherTeams || hasAnyPermission(grants, workspace.actsWith))
  );
  if (own.length === 1) return own[0].href;
  return open.length === 1 ? open[0].href : "/workspaces";
}

/** One feature of the spec, as a workspace home lists it. */
export interface WorkspaceFeature {
  /** The spec's id, e.g. "PAY-03". */
  id: string;
  name: string;
  summary: string;
  /** Any one of these lets the user use it (the spec's "Users" line). */
  opensWith: readonly string[];
  /** Its page once it is built; until then the home shows it as coming. */
  href?: string;
}

/** The spec's features per workspace. A feature brief sets `href` when it ships the page. */
export const WORKSPACE_FEATURES: Readonly<Record<WorkspaceId, readonly WorkspaceFeature[]>> = {
  onboarding: [
    {
      id: "ONB-01",
      name: "Merchants",
      summary: "Every merchant as a table or a board by onboarding stage",
      opensWith: [P.merchantView],
      href: "/onboarding",
    },
    {
      id: "ONB-03",
      name: "Capture a merchant",
      summary: "Organisation, addresses and people, without duplicates",
      opensWith: [P.merchantEdit],
      href: "/onboarding/merchants/new",
    },
    {
      id: "ONB-04",
      name: "Documents and checks",
      summary: "Upload, review and run registry, sanctions and ID checks",
      opensWith: [P.kybReview],
    },
    {
      id: "ONB-05",
      name: "KYB decisions",
      summary: "Approve or reject KYB, never on a merchant you captured",
      opensWith: [P.kybApprove],
    },
    {
      id: "ONB-06",
      name: "PSP features",
      summary: "Switch collection and payout on, suspend or reactivate them",
      opensWith: [P.featureManage],
    },
    {
      id: "ONB-07",
      name: "Collection setup",
      summary: "Merchant code, services, paybill links and fee plans",
      opensWith: [P.merchantEdit],
    },
    {
      id: "ONB-08",
      name: "Payout setup",
      summary: "Approvals, limits, fee plans and the settlement account",
      opensWith: [P.merchantEdit],
    },
    {
      id: "ONB-09",
      name: "Merchant users",
      summary: "Invite users, assign merchant roles, unlock accounts",
      opensWith: [P.merchantEdit],
    },
    {
      id: "ONB-10",
      name: "API keys",
      summary: "Sandbox and live clients, IP ranges, rotation and revocation",
      opensWith: [P.merchantEdit],
    },
  ],
  collections: [
    {
      id: "COL-08",
      name: "Collections dashboard",
      summary: "Push success, money received, suspense and webhook health",
      opensWith: [P.collectionView],
      href: "/collections",
    },
    {
      id: "COL-01",
      name: "Payments",
      summary: "Payment requests and received payments with their timelines",
      opensWith: [P.collectionView],
      href: "/collections/payments",
    },
    {
      id: "COL-02",
      name: "Reference lookup",
      summary: "Find a reference as the customer typed it, Damm-checked",
      opensWith: [P.collectionView],
      href: "/collections/references",
    },
    {
      id: "COL-03",
      name: "Provider callbacks",
      summary: "C2B validation and confirmation callbacks, read-only",
      opensWith: [P.collectionView],
      href: "/collections/callbacks",
    },
    {
      id: "COL-04",
      name: "Suspense queue",
      summary: "Unmatched money: take cases, allocate, refund or write off",
      opensWith: [P.suspenseWork, P.suspenseResolve],
      href: "/collections/suspense",
    },
    {
      id: "COL-05",
      name: "Merchant webhooks",
      summary: "Deliveries and their attempts; resend failed or dead ones",
      opensWith: [P.collectionView],
      href: "/collections/webhooks",
    },
    {
      id: "COL-06",
      name: "Providers and paybills",
      summary: "Shared paybills, linked merchants, disable or re-enable",
      opensWith: [P.collectionView],
      href: "/collections/providers",
    },
    {
      id: "COL-07",
      name: "Collection fee plans",
      summary: "Fee bands, previews from the service, plan usage",
      opensWith: [P.feeManage],
      href: "/collections/fee-plans",
    },
  ],
  payouts: [
    {
      id: "PAY-11",
      name: "Payouts dashboard",
      summary: "Status, success rates, approvals waiting and float health",
      opensWith: [P.payoutView],
    },
    {
      id: "PAY-01",
      name: "Payouts",
      summary: "Every payout with its attempts, approvals, screening and hold",
      opensWith: [P.payoutView],
      href: "/payouts/list",
    },
    {
      id: "PAY-02",
      name: "Bulk payout files",
      summary: "Upload a file, see each row's validation, follow the batch",
      // Readable by every payout viewer; the payout team uploads and cancels.
      opensWith: [P.payoutView],
      href: "/payouts/batches",
    },
    {
      id: "PAY-03",
      name: "Approval queue",
      summary: "Approve or reject payouts and batches made by someone else",
      // Read-only for every payout viewer; approvers decide (decided 2026-11-12).
      opensWith: [P.payoutView],
      href: "/payouts/approvals",
    },
    {
      id: "PAY-04",
      name: "Needing attention",
      summary: "Unknown and stuck payouts: status queries and safe retries",
      // Readable by every payout viewer; the payout team acts (as the approval queue).
      opensWith: [P.payoutView],
      href: "/payouts/attention",
    },
    {
      id: "PAY-05",
      name: "Screening review",
      summary: "Close sanctions, PEP and fraud hits",
      // Readable by every payout viewer; approvers close results (as the approval queue).
      opensWith: [P.payoutView],
      href: "/payouts/screening",
    },
    {
      id: "PAY-06",
      name: "Beneficiaries",
      summary: "Destinations, name enquiries and verification",
      opensWith: [P.payoutView],
      href: "/payouts/beneficiaries",
    },
    {
      id: "PAY-07",
      name: "Float",
      summary: "Funding account balances against their thresholds",
      opensWith: [P.payoutView],
      href: "/payouts/float",
    },
    {
      id: "PAY-08",
      name: "Routes and funding",
      summary: "Routes, funding accounts and banks, with a route preview",
      opensWith: [P.routeManage],
      href: "/payouts/routes",
    },
    {
      id: "PAY-09",
      name: "Payout fee plans",
      summary: "Fee bands per merchant and destination type",
      opensWith: [P.payoutFeeManage],
      href: "/payouts/fee-plans",
    },
    {
      id: "PAY-10",
      name: "Payout webhooks",
      summary: "Payout event deliveries; resend failed or dead ones",
      opensWith: [P.payoutView],
      href: "/payouts/webhooks",
    },
  ],
  finance: [
    {
      id: "FIN-03",
      name: "Ledger controls",
      summary: "Trial balance and integrity checks, as a status light",
      opensWith: [P.ledgerView],
      href: "/finance/controls",
    },
    {
      id: "FIN-01",
      name: "Merchant balances",
      summary: "Available, reserved and holds; freeze or unfreeze",
      opensWith: [P.ledgerView, P.payoutView],
      href: "/finance/balances",
    },
    {
      id: "FIN-02",
      name: "Statements and entries",
      summary: "Account statements and every entry's lines",
      opensWith: [P.ledgerView],
      href: "/finance/accounts",
    },
    {
      id: "FIN-04",
      name: "Reconciliation",
      summary: "Collections, suspense, holds and float against the ledger",
      opensWith: [P.ledgerView],
      href: "/finance/reconciliation",
    },
    {
      id: "FIN-05",
      name: "Holds",
      summary: "Active holds by age, chased through their payouts",
      opensWith: [P.ledgerView, P.payoutView],
      href: "/finance/holds",
    },
    {
      id: "FIN-06",
      name: "Adjustments and reversals",
      summary: "Balanced adjustments approved by a second person, and one-time reversals",
      // A posting screen: the card is Finance's. Ledger viewers read the list from the menu.
      opensWith: [P.ledgerAdjust],
      href: "/finance/adjustments",
    },
    {
      id: "FIN-07",
      name: "Float funding and sweeps",
      summary: "Fund the float, start and complete sweeps",
      // A posting screen: the card is Finance's. Ledger viewers read the page from the menu.
      opensWith: [P.floatFund],
      href: "/finance/float",
    },
    {
      id: "FIN-08",
      name: "Revenue and costs",
      summary: "Fees earned and provider charges for a period, checked against the ledger",
      // Ledger figures: psp.ledger.view, like the rest of Finance. Export needs psp.report.view.
      opensWith: [P.ledgerView],
      href: "/finance/revenue",
    },
  ],
  admin: [
    {
      id: "STAFF",
      name: "Staff accounts",
      summary: "Create staff, assign platform roles, block channels",
      opensWith: [P.staffManage],
      href: "/admin/staff",
    },
    {
      id: "ROLES",
      name: "Roles & permissions",
      summary: "Roles, the permission catalogue and the role × permission matrix",
      opensWith: [P.roleManage, P.staffManage, P.auditView],
      href: "/admin/roles",
    },
    {
      id: "X-05",
      name: "Audit log",
      summary: "Every change made through the back office, read-only",
      opensWith: [P.auditView],
      href: "/audit",
    },
  ],
};

/** The features of a workspace these grants let the user use; none for a workspace they can't open. */
export function featuresFor(
  workspaceId: string,
  grants: readonly EffectiveGrant[]
): WorkspaceFeature[] {
  const workspace = workspaceById(workspaceId);
  if (!workspace || !hasAnyPermission(grants, openingPermissions(workspace))) return [];
  return WORKSPACE_FEATURES[workspace.id].filter((feature) =>
    hasAnyPermission(grants, feature.opensWith)
  );
}

/** The pages a workspace home lists: its features these grants use that exist as a page. */
export function builtFeatures(
  workspaceId: string,
  grants: readonly EffectiveGrant[]
): WorkspaceFeature[] {
  return featuresFor(workspaceId, grants).filter((feature) => feature.href);
}

/** One step of a page's breadcrumb; with `href` it links back. */
export interface Crumb {
  label: string;
  href?: string;
}

/**
 * A page's breadcrumb from its section ("Collections / Fee plans"): the workspace links to its
 * home and the picker to itself; the parts below are text, and the page itself follows them.
 */
export function breadcrumbFor(section: string): Crumb[] {
  return section.split(" / ").map((label, index) => {
    if (index > 0) return { label };
    if (label === "Workspaces") return { label, href: "/workspaces" };
    const workspace = WORKSPACES.find((item) => item.name === label);
    return workspace ? { label, href: workspace.href } : { label };
  });
}

/**
 * What a workspace card says about the user's access: which of their roles open it, and whether
 * those roles only let them look. Role names are the ones `/auth/me` returns.
 */
export function workspaceAccess(
  workspaceId: string,
  roleNames: readonly string[]
): { roles: string[]; viewOnly: boolean } {
  const workspace = workspaceById(workspaceId);
  if (!workspace) return { roles: [], viewOnly: true };
  const held = ROLES.filter((role) => roleNames.includes(role.name));
  const opening = held.filter((role) =>
    role.permissions.some((code) => openingPermissions(workspace).includes(code))
  );
  const acts = opening.some((role) =>
    role.permissions.some((code) => workspace.actsWith.includes(code))
  );
  return { roles: opening.map((role) => role.name), viewOnly: !acts };
}
