import {
  BadgeCheck,
  BadgePercent,
  BanknoteArrowDown,
  BanknoteArrowUp,
  BookOpen,
  ChartColumn,
  Coins,
  FilePenLine,
  GitCompareArrows,
  HandCoins,
  Hourglass,
  Landmark,
  LayoutDashboard,
  Lock,
  MessageSquareText,
  NotebookText,
  PiggyBank,
  Plus,
  Receipt,
  ReceiptText,
  Rows3,
  Scale,
  ScrollText,
  Settings2,
  ShieldUser,
  Globe2,
  SmartphoneNfc,
  Store,
  Undo2,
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
  /** The menu group it sits in, when a workspace's menu has more than one: a heading above it. */
  group?: string;
}

export interface NavigationGroup {
  label: string;
  items: NavigationItem[];
}

/** One section of the sidebar: a workspace, its icon, and the pages in it the user may open. */
export interface NavigationSection extends NavigationGroup {
  id: WorkspaceId;
  icon: LucideIcon;
  href: string;
}

/** The section a page belongs to, or none for shared pages (search). */
export type NavigationContext = { kind: "workspace"; workspace: Workspace } | { kind: "shared" };

/** Paths a workspace owns besides its home, e.g. the audit log in Administration. */
const EXTRA_ROOTS: Partial<Record<WorkspaceId, readonly string[]>> = { admin: ["/audit"] };

const within = (pathname: string, root: string) =>
  pathname === root || pathname.startsWith(`${root}/`);

export function navigationContext(pathname: string): NavigationContext {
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
          label: "Received payments",
          href: "/collections/payments",
          permissions: [PERMISSIONS.collectionView],
          icon: BanknoteArrowDown,
        },
        {
          label: "Collection charges",
          href: "/collections/charges-report",
          permissions: [PERMISSIONS.collectionView],
          icon: Coins,
        },
        {
          label: "Paybill messages",
          href: "/collections/messages",
          permissions: [PERMISSIONS.collectionView],
          icon: MessageSquareText,
        },
        {
          label: "Webhooks",
          href: "/collections/webhooks",
          permissions: [PERMISSIONS.collectionView],
          icon: Webhook,
        },
        {
          label: "Suspense",
          href: "/collections/suspense",
          permissions: [PERMISSIONS.collectionView],
          icon: Hourglass,
        },
      ],
    },
    {
      label: "Setup",
      items: [
        {
          label: "Merchants",
          href: "/collections/merchants",
          permissions: [PERMISSIONS.collectionView],
          icon: Store,
        },
        {
          label: "Fee plans",
          href: "/collections/fee-plans",
          permissions: [PERMISSIONS.collectionView],
          icon: BadgePercent,
        },
        {
          label: "Fee bands",
          href: "/collections/fee-bands",
          permissions: [PERMISSIONS.collectionView],
          icon: Rows3,
        },
        {
          label: "Service charges",
          href: "/collections/service-charges",
          permissions: [PERMISSIONS.collectionView],
          icon: Coins,
        },
        {
          label: "Charge types",
          href: "/collections/charge-types",
          permissions: [PERMISSIONS.collectionView],
          icon: Receipt,
        },
        {
          label: "Paybills",
          href: "/collections/paybills",
          permissions: [PERMISSIONS.collectionView],
          icon: Landmark,
        },
        {
          label: "Configuration",
          href: "/collections/configuration",
          permissions: [PERMISSIONS.collectionView],
          icon: Settings2,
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
          label: "Payout requests",
          href: "/payouts/list",
          permissions: [PERMISSIONS.payoutView],
          icon: BanknoteArrowUp,
        },
        {
          label: "Payouts made",
          href: "/payouts/made",
          permissions: [PERMISSIONS.payoutView],
          icon: BadgeCheck,
        },
        {
          label: "Payout charges",
          href: "/payouts/charges",
          permissions: [PERMISSIONS.payoutView],
          icon: ReceiptText,
        },
        {
          label: "Payout accounts",
          href: "/payouts/accounts",
          permissions: [PERMISSIONS.payoutView],
          icon: Landmark,
        },
      ],
    },
    {
      label: "Setup",
      items: [
        {
          label: "Merchants",
          href: "/payouts/merchants",
          permissions: [PERMISSIONS.payoutView],
          icon: Store,
        },
        {
          label: "Fee plans",
          href: "/payouts/fee-plans",
          permissions: [PERMISSIONS.payoutFeeManage],
          icon: BadgePercent,
        },
        {
          label: "Fee bands",
          href: "/payouts/fee-bands",
          permissions: [PERMISSIONS.payoutView],
          icon: Rows3,
        },
        {
          label: "Service charges",
          href: "/payouts/service-charges",
          permissions: [PERMISSIONS.payoutView],
          icon: Coins,
        },
        {
          label: "Charge types",
          href: "/payouts/charge-types",
          permissions: [PERMISSIONS.payoutView],
          icon: Receipt,
        },
        {
          label: "Provider tariffs",
          href: "/payouts/provider-tariffs",
          permissions: [PERMISSIONS.payoutView],
          icon: Landmark,
        },
        {
          label: "Configuration",
          href: "/payouts/configuration",
          permissions: [PERMISSIONS.payoutView],
          icon: Settings2,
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
          label: "Journal entries",
          href: "/finance/entries",
          permissions: [PERMISSIONS.ledgerView],
          icon: NotebookText,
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
          label: "Refunds",
          href: "/finance/refunds",
          permissions: [PERMISSIONS.refundPropose, PERMISSIONS.refundApprove],
          icon: Undo2,
        },
        {
          label: "Platform payments",
          href: "/finance/platform-payments",
          permissions: [PERMISSIONS.platformPropose, PERMISSIONS.platformApprove],
          icon: HandCoins,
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
        {
          label: "Users",
          href: "/admin/users",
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
          // identity-service only: nobody holds REFERENCE_SYNC with the PSP BFF.
          label: "Reference data",
          href: "/admin/reference-data",
          permissions: [PERMISSIONS.referenceSync],
          icon: Globe2,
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
  merchant: [
    {
      label: "Merchant",
      items: [
        overview("merchant"),
        {
          label: "Payouts",
          href: "/merchant/payouts",
          permissions: [PERMISSIONS.merchantPayoutView],
          icon: BanknoteArrowUp,
        },
        {
          label: "Collections",
          href: "/merchant/collections",
          permissions: [PERMISSIONS.merchantCollectionView],
          icon: BanknoteArrowDown,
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

const permitted =
  (grants: readonly EffectiveGrant[]) =>
  (item: NavigationItem): NavigationItem | undefined =>
    hasAnyPermission(grants, item.permissions)
      ? {
          ...item,
          children: item.children
            ?.map(permitted(grants))
            .filter((child): child is NavigationItem => Boolean(child)),
        }
      : undefined;

/**
 * The whole sidebar: a section per workspace these grants open, in the usual order, each holding
 * only the pages they may open. Sections with nothing to open are left out.
 */
export function navigationFor(grants: readonly EffectiveGrant[]): NavigationSection[] {
  return WORKSPACES.filter((workspace) => hasAnyPermission(grants, openingPermissions(workspace)))
    .map((workspace) => ({
      id: workspace.id,
      label: workspace.name,
      icon: workspace.icon,
      href: workspace.href,
      items: WORKSPACE_MENUS[workspace.id]
        .flatMap((group, _, groups) =>
          groups.length > 1
            ? group.items.map((item) => ({ ...item, group: group.label }))
            : group.items
        )
        .map(permitted(grants))
        .filter((item): item is NavigationItem => Boolean(item)),
    }))
    .filter((section) => section.items.length > 0);
}

/** The first page of a workspace these grants may open: where its home sends a user it can't show. */
export function firstPageFor(id: WorkspaceId, grants: readonly EffectiveGrant[]): string | null {
  return navigationFor(grants).find((section) => section.id === id)?.items[0]?.href ?? null;
}
