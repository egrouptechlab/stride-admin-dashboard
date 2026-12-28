import {
  ArrowDownToLine,
  ArrowUpFromLine,
  BookOpenCheck,
  Building2,
  ShieldCheck,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { PERMISSIONS as P, ROLES } from "@/lib/auth/catalog";
import { hasAnyPermission, type EffectiveGrant } from "@/lib/auth/grants";

export type WorkspaceId =
  "onboarding" | "collections" | "payouts" | "finance" | "admin" | "merchant";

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
    tagline: "Users, roles, reference data and the audit log",
    name: "Administration",
    team: "Admins, with the CEO reading",
    description: "Users, roles and channel access, and the audit log of every change.",
    href: "/admin",
    opensWith: [P.staffManage, P.auditView, P.roleManage, P.referenceSync],
    actsWith: [P.staffManage, P.roleManage, P.referenceSync],
    icon: ShieldCheck,
    accent: "var(--psp-workspace-admin)",
  },
  {
    id: "merchant",
    tagline: "Your balance, payouts and collections",
    name: "Merchant",
    team: "A merchant's own users",
    description:
      "A merchant's own balance, its payout history and the payments it has received, scoped to " +
      "its one organisation.",
    href: "/merchant",
    // Every merchant role holds this (merchantViewer), so any of the four opens the workspace.
    opensWith: [P.merchantDashboardView],
    actsWith: [P.merchantPayoutCreate],
    icon: Wallet,
    accent: "var(--psp-workspace-merchant)",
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

/**
 * True when Merchant is the only workspace these grants open: a merchant's own user, never a
 * staff member. The shell drops the sidebar for them (decided 2026-12-26) since there is nowhere
 * else to switch to; its one page carries its own tabs instead.
 */
export function isMerchantOnlySession(grants: readonly EffectiveGrant[]): boolean {
  const open = openWorkspaces(grants);
  return open.length === 1 && open[0].id === "merchant";
}

export const workspaceById = (id: string) => WORKSPACES.find((workspace) => workspace.id === id);

/**
 * Where a signed-in user starts: their own team's workspace (the first, when they work in several),
 * else the first they may read; `/workspaces` explains that a user with none has nothing to open.
 * The sidebar lists every workspace they may open, so there is no picker. A workspace other teams only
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
  // No picker: the first workspace of the user's own team, else the first they may read.
  return (own[0] ?? open[0])?.href ?? "/workspaces";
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
      id: "COL-01",
      name: "Payments",
      summary: "Payment requests and received payments, live from collection-service",
      opensWith: [P.collectionView],
      href: "/collections/payments",
    },
    {
      id: "COL-07",
      name: "Collection fee plans",
      summary: "Fee plans and their bands, live from collection-service",
      opensWith: [P.collectionView],
      href: "/collections/fee-plans",
    },
    {
      id: "COL-CR",
      name: "Collection charges",
      summary:
        "Fees priced on payment requests, totalled per currency, live from collection-service",
      opensWith: [P.collectionView],
      href: "/collections/charges-report",
    },
  ],
  payouts: [
    {
      id: "PAY-11",
      name: "Payouts dashboard",
      summary: "Money paid out, success rates, providers and the latest payouts",
      opensWith: [P.payoutView],
    },
    {
      id: "PAY-01",
      name: "Payout requests",
      summary: "Every payout with its attempts, charges and callbacks",
      opensWith: [P.payoutView],
      href: "/payouts/list",
    },
    {
      id: "PAY-09",
      name: "Payout fee plans",
      summary: "Fee bands per merchant and destination type",
      opensWith: [P.payoutFeeManage],
      href: "/payouts/fee-plans",
    },
    {
      id: "PAY-TAR",
      name: "Provider tariffs",
      summary: "The provider fee each payout type adds, and the dates it applies",
      opensWith: [P.payoutView],
      href: "/payouts/provider-tariffs",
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
      summary: "Available, reserved and active holds per merchant and currency",
      opensWith: [P.ledgerView, P.payoutView],
      href: "/finance/balances",
    },
    {
      id: "FIN-02",
      name: "Statements and entries",
      summary: "Ledger accounts, their statements, and every journal entry's lines",
      opensWith: [P.ledgerView],
      href: "/finance/accounts",
    },
    {
      id: "FIN-04",
      name: "Reconciliation",
      summary: "Where providers' balances and the ledger disagree",
      opensWith: [P.ledgerView],
      href: "/finance/reconciliation",
    },
    {
      id: "FIN-05",
      name: "Holds",
      summary: "Payout and refund holds, the longest held first",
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
      name: "Float",
      summary: "Money held at providers beside what they last reported",
      // The card is Finance's. Ledger viewers read the page from the menu.
      opensWith: [P.floatFund],
      href: "/finance/float",
    },
    {
      id: "FIN-REF",
      name: "Refunds",
      summary: "Refunds of allocated payments, approved by a second person",
      opensWith: [P.refundPropose, P.refundApprove],
      href: "/finance/refunds",
    },
    {
      id: "FIN-VEN",
      name: "Platform payments",
      summary: "Payments to platforms from a payout float, approved by a second person",
      opensWith: [P.platformPropose, P.platformApprove],
      href: "/finance/platform-payments",
    },
    {
      id: "FIN-08",
      name: "Revenue and costs",
      summary: "Fee revenue, provider fees, excise duty and commission for a period",
      // Ledger figures: backoffice.ledger.view, like the rest of Finance. Export needs backoffice.report.view.
      opensWith: [P.ledgerView],
      href: "/finance/revenue",
    },
  ],
  admin: [
    {
      id: "STAFF",
      name: "Users",
      summary: "Create users, assign platform roles, block channels",
      opensWith: [P.staffManage],
      href: "/admin/users",
    },
    {
      id: "ROLES",
      name: "Roles & permissions",
      summary: "Roles, the permission catalogue and the role × permission matrix",
      opensWith: [P.roleManage, P.staffManage, P.auditView],
      href: "/admin/roles",
    },
    {
      id: "REFERENCE",
      name: "Reference data",
      summary: "Deliver identity's countries and currencies to Collection, Payout and Finance",
      opensWith: [P.referenceSync],
      href: "/admin/reference-data",
    },
    {
      id: "X-05",
      name: "Audit log",
      summary: "Every change made through the back office, read-only",
      opensWith: [P.auditView],
      href: "/audit",
    },
  ],
  merchant: [
    {
      id: "MER-01",
      name: "Overview",
      summary: "Balance, recent payouts and recent collections at a glance",
      opensWith: [P.merchantDashboardView],
      href: "/merchant",
    },
    {
      id: "MER-02",
      name: "Payouts",
      summary: "Full payout history, and initiating a new one",
      opensWith: [P.merchantPayoutView],
      href: "/merchant/payouts",
    },
    {
      id: "MER-03",
      name: "Collections",
      summary: "Full history of payments received, with each one's detail",
      opensWith: [P.merchantCollectionView],
      href: "/merchant/collections",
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
