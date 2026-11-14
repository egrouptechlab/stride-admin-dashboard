import {
  BadgeCheck,
  BadgePercent,
  BanknoteArrowDown,
  BanknoteArrowUp,
  BellRing,
  BookOpen,
  ChartColumn,
  ClipboardCheck,
  Coins,
  FileQuestionMark,
  FilePenLine,
  FileSpreadsheet,
  GitCompareArrows,
  LayoutDashboard,
  Lock,
  PiggyBank,
  MessageSquareText,
  Plus,
  RadioTower,
  Scale,
  ScanSearch,
  ScrollText,
  ShieldAlert,
  ShieldUser,
  SmartphoneNfc,
  Store,
  TriangleAlert,
  UserCog,
  Wallet,
  Webhook,
  type LucideIcon,
} from "lucide-react";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasAnyPermission, type EffectiveGrant } from "@/lib/auth/grants";
import { openingPermissions, WORKSPACES, type Workspace, type WorkspaceId } from "./workspaces";

export interface NavigationItem {
  label: string;
  href: string;
  /** Any one of these shows the item (spec X-02). */
  permissions: readonly string[];
  icon: LucideIcon;
  /** One level of sub-pages, shown under the item while it is open. */
  children?: NavigationItem[];
}

export interface NavigationGroup {
  label: string;
  items: NavigationItem[];
}

/**
 * Which menu the sidebar shows: a workspace's own, none on the picker, and none on the shared
 * pages (search) that belong to no workspace.
 */
export type NavigationContext =
  { kind: "picker" } | { kind: "workspace"; workspace: Workspace } | { kind: "shared" };

/** Paths a workspace owns besides its home, e.g. the audit log in Administration. */
const EXTRA_ROOTS: Partial<Record<WorkspaceId, readonly string[]>> = { admin: ["/audit"] };

const within = (pathname: string, root: string) =>
  pathname === root || pathname.startsWith(`${root}/`);

export function navigationContext(pathname: string): NavigationContext {
  if (pathname === "/workspaces") return { kind: "picker" };
  const workspace = WORKSPACES.find((candidate) =>
    [candidate.href, ...(EXTRA_ROOTS[candidate.id] ?? [])].some((root) => within(pathname, root))
  );
  return workspace ? { kind: "workspace", workspace } : { kind: "shared" };
}

/**
 * Each workspace's menu. Only pages that exist are listed; a feature brief adds its page here
 * (and its `href` in `WORKSPACE_FEATURES`) when it ships.
 */
export const WORKSPACE_MENUS: Readonly<Record<WorkspaceId, readonly NavigationGroup[]>> = {
  onboarding: [
    {
      label: "Onboarding",
      items: [
        {
          label: "Merchants",
          href: "/onboarding",
          permissions: [PERMISSIONS.merchantView],
          icon: Store,
        },
        {
          label: "Capture a merchant",
          href: "/onboarding/merchants/new",
          permissions: [PERMISSIONS.merchantEdit],
          icon: Plus,
        },
      ],
    },
  ],
  collections: [
    {
      label: "Collections",
      items: [
        overview("collections"),
        {
          label: "Payment requests",
          href: "/collections/requests",
          permissions: [PERMISSIONS.collectionView],
          icon: SmartphoneNfc,
        },
        {
          label: "STK pushes",
          href: "/collections/pushes",
          permissions: [PERMISSIONS.collectionView],
          icon: BellRing,
        },
        {
          label: "Received payments",
          href: "/collections/payments",
          permissions: [PERMISSIONS.collectionView],
          icon: BanknoteArrowDown,
        },
        {
          label: "Reference lookup",
          href: "/collections/references",
          permissions: [PERMISSIONS.collectionView],
          icon: ScanSearch,
        },
        {
          label: "Provider callbacks",
          href: "/collections/callbacks",
          permissions: [PERMISSIONS.collectionView],
          icon: MessageSquareText,
        },
        {
          label: "Suspense queue",
          href: "/collections/suspense",
          permissions: [PERMISSIONS.collectionView],
          icon: FileQuestionMark,
        },
        {
          label: "Providers and paybills",
          href: "/collections/providers",
          permissions: [PERMISSIONS.collectionView],
          icon: RadioTower,
        },
        {
          label: "Fee plans",
          href: "/collections/fee-plans",
          permissions: [PERMISSIONS.collectionView],
          icon: BadgePercent,
        },
        {
          label: "Merchant webhooks",
          href: "/collections/webhooks",
          permissions: [PERMISSIONS.collectionView],
          icon: Webhook,
        },
      ],
    },
  ],
  payouts: [
    {
      label: "Payouts",
      items: [
        overview("payouts"),
        {
          label: "All payouts",
          href: "/payouts/list",
          permissions: [PERMISSIONS.payoutView],
          icon: BanknoteArrowUp,
        },
        {
          label: "Bulk files",
          href: "/payouts/batches",
          permissions: [PERMISSIONS.payoutView],
          icon: FileSpreadsheet,
        },
        {
          label: "Approval queue",
          href: "/payouts/approvals",
          permissions: [PERMISSIONS.payoutView],
          icon: ClipboardCheck,
        },
        {
          label: "Needing attention",
          href: "/payouts/attention",
          permissions: [PERMISSIONS.payoutView],
          icon: TriangleAlert,
        },
        {
          label: "Screening review",
          href: "/payouts/screening",
          permissions: [PERMISSIONS.payoutView],
          icon: ShieldAlert,
        },
        {
          label: "Beneficiaries",
          href: "/payouts/beneficiaries",
          permissions: [PERMISSIONS.payoutView],
          icon: BadgeCheck,
        },
        {
          label: "Float",
          href: "/payouts/float",
          permissions: [PERMISSIONS.payoutView],
          icon: Coins,
        },
        {
          label: "Routes and funding",
          href: "/payouts/routes",
          permissions: [PERMISSIONS.routeManage],
          icon: RadioTower,
        },
        {
          label: "Fee plans",
          href: "/payouts/fee-plans",
          permissions: [PERMISSIONS.payoutFeeManage],
          icon: BadgePercent,
        },
        {
          label: "Payout webhooks",
          href: "/payouts/webhooks",
          permissions: [PERMISSIONS.payoutView],
          icon: Webhook,
        },
      ],
    },
  ],
  finance: [
    {
      label: "Finance",
      items: [
        overview("finance"),
        {
          label: "Ledger controls",
          href: "/finance/controls",
          permissions: [PERMISSIONS.ledgerView],
          icon: Scale,
        },
        {
          label: "Merchant balances",
          href: "/finance/balances",
          permissions: [PERMISSIONS.ledgerView, PERMISSIONS.payoutView],
          icon: Wallet,
        },
        {
          label: "Ledger accounts",
          href: "/finance/accounts",
          permissions: [PERMISSIONS.ledgerView],
          icon: BookOpen,
        },
        {
          label: "Reconciliation",
          href: "/finance/reconciliation",
          permissions: [PERMISSIONS.ledgerView],
          icon: GitCompareArrows,
        },
        {
          label: "Adjustments",
          href: "/finance/adjustments",
          permissions: [PERMISSIONS.ledgerView],
          icon: FilePenLine,
        },
        {
          label: "Revenue and costs",
          href: "/finance/revenue",
          permissions: [PERMISSIONS.ledgerView],
          icon: ChartColumn,
        },
        {
          label: "Float",
          href: "/finance/float",
          permissions: [PERMISSIONS.ledgerView],
          icon: PiggyBank,
        },
        {
          label: "Holds",
          href: "/finance/holds",
          permissions: [PERMISSIONS.ledgerView, PERMISSIONS.payoutView],
          icon: Lock,
        },
      ],
    },
  ],
  admin: [
    {
      label: "Administration",
      items: [
        overview("admin"),
        {
          label: "Staff accounts",
          href: "/admin/staff",
          permissions: [PERMISSIONS.staffManage],
          icon: UserCog,
        },
        {
          label: "Roles & permissions",
          href: "/admin/roles",
          permissions: [PERMISSIONS.roleManage, PERMISSIONS.staffManage, PERMISSIONS.auditView],
          icon: ShieldUser,
        },
        {
          label: "Audit log",
          href: "/audit",
          permissions: [PERMISSIONS.auditView],
          icon: ScrollText,
        },
      ],
    },
  ],
};

function overview(id: WorkspaceId): NavigationItem {
  const workspace = WORKSPACES.find((candidate) => candidate.id === id)!;
  return {
    label: "Overview",
    href: workspace.href,
    permissions: openingPermissions(workspace),
    icon: LayoutDashboard,
  };
}

/** The menu for this page, holding only what these grants may open. */
export function navigationFor(
  context: NavigationContext,
  grants: readonly EffectiveGrant[]
): NavigationGroup[] {
  if (context.kind !== "workspace") return [];
  const permitted = (item: NavigationItem): NavigationItem | undefined =>
    hasAnyPermission(grants, item.permissions)
      ? {
          ...item,
          children: item.children
            ?.map(permitted)
            .filter((child): child is NavigationItem => Boolean(child)),
        }
      : undefined;
  return WORKSPACE_MENUS[context.workspace.id]
    .map((group) => ({
      ...group,
      items: group.items.map(permitted).filter((item): item is NavigationItem => Boolean(item)),
    }))
    .filter((group) => group.items.length > 0);
}
