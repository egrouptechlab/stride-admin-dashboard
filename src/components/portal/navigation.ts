import {
  LayoutDashboard,
  Camera,
  Users,
  ArrowLeftRight,
  Receipt,
  FolderKanban,
  HandCoins,
  ClipboardCheck,
  CalendarDays,
  History,
  UserCog,
  ShieldCheck,
  Workflow,
  SlidersHorizontal,
  Contact,
  Scale,
  HeartHandshake,
  Handshake,
  CalendarCheck,
  GraduationCap,
  Building2,
  type LucideIcon,
} from "lucide-react";
import type { EffectiveGrant } from "@/lib/auth/permissions";
import { isPillarShown, pillarLookBySlug, type PillarLook } from "./pillars";
import type { PillarCode } from "@/features/pillars/schemas";

/** Work waiting in each module, shown as sidebar badges and in notifications. */
export interface NavigationStatus {
  /** Field submissions not yet approved (pending review or flagged). */
  pendingSubmissions: number;
  newReferrals: number;
  /** Grant applications still in their sign-off chain. */
  grantsAwaiting: number;
  overdueReports: number;
}

export interface NavigationItem {
  label: string;
  href: string;
  /** Any one of these opens the page. */
  permissions: string[];
  /** Further permissions the page needs as well, e.g. case work also needs participant view. */
  alsoRequires?: string[];
  icon: LucideIcon;
  pillarId?: number;
  color?: string;
  /** The waiting-work count shown as this item's badge. */
  badge?: keyof NavigationStatus;
  /** One level of sub-pages, shown under the item while it is open. */
  children?: NavigationItem[];
}

export interface NavigationGroup {
  label: string;
  items: NavigationItem[];
}

/**
 * Which menu the sidebar shows. A pillar's pages carry the pillar in their URL; the
 * admin pages and the audit log form the Administration workspace; everything else
 * belongs to the cross-pillar overview. The picker itself (`/pillars`) has no sidebar.
 */
export type NavigationContext =
  | { kind: "picker" }
  | { kind: "pillar"; pillar: PillarLook }
  | { kind: "overview" }
  | { kind: "admin" };

export function navigationContext(pathname: string): NavigationContext {
  if (pathname === "/pillars") return { kind: "picker" };
  const pillar = /^\/pillars\/([^/]+)/.exec(pathname)?.[1];
  const look = pillar ? pillarLookBySlug(pillar) : undefined;
  if (look) return { kind: "pillar", pillar: look };
  if (pathname === "/admin" || pathname.startsWith("/admin/") || pathname.startsWith("/audit"))
    return { kind: "admin" };
  return { kind: "overview" };
}

export const implementedPortalRoutes: readonly string[] = [
  "/dashboard",
  "/field-submissions",
  "/pillars/vawg",
  "/pillars/wee",
  "/pillars/srhr",
  "/pillars/wros",
  "/pillars/skilling",
  "/participants",
  "/referrals",
  "/grants",
  "/projects",
  "/donors",
  "/assessments",
  "/reporting",
  "/audit",
  "/admin/users",
  "/admin/providers",
  "/admin/permissions",
  "/admin/pipelines",
  "/admin/lookups/pillar",
];

/** The cross-pillar overview: everything across the pillars a user can see. */
export const overviewGroups: NavigationGroup[] = [
  {
    label: "Overview",
    items: [
      {
        label: "Dashboard",
        href: "/dashboard",
        permissions: ["DASHBOARD_VIEW"],
        icon: LayoutDashboard,
      },
      {
        label: "Field submissions",
        href: "/field-submissions",
        permissions: ["FIELD_SUBMISSION_VIEW"],
        icon: Camera,
        badge: "pendingSubmissions",
      },
    ],
  },
  {
    label: "Pillars",
    items: (["vawg", "wee", "srhr", "leadership", "skilling", "wros"] as const).map((slug) => {
      const look = pillarLookBySlug(slug)!;
      return {
        label: look.name,
        href: `/pillars/${slug}`,
        permissions: ["DASHBOARD_VIEW"],
        pillarId: look.id,
        icon: look.icon,
        color: `var(--pillar-${slug})`,
      };
    }),
  },
  {
    label: "Records",
    items: [
      {
        label: "Participants",
        href: "/participants",
        permissions: ["PARTICIPANT_VIEW"],
        icon: Users,
      },
      {
        label: "Referral queue",
        href: "/referrals",
        permissions: ["REFERRAL_VIEW"],
        icon: ArrowLeftRight,
        badge: "newReferrals",
      },
      {
        label: "Grants",
        href: "/grants",
        permissions: ["GRANT_APPLICATION_VIEW"],
        icon: Receipt,
        badge: "grantsAwaiting",
      },
      {
        label: "Projects",
        href: "/projects",
        permissions: ["DASHBOARD_VIEW"],
        icon: FolderKanban,
      },
      {
        label: "Donors",
        href: "/donors",
        permissions: ["DASHBOARD_VIEW"],
        icon: HandCoins,
      },
      {
        label: "Org assessments",
        href: "/assessments",
        permissions: ["ORG_ASSESSMENT_VIEW"],
        icon: ClipboardCheck,
      },
    ],
  },
  {
    label: "Reporting",
    items: [
      {
        label: "Reporting calendar",
        href: "/reporting",
        permissions: ["NARRATIVE_REPORT_MANAGE", "GRANT_REPORT_VIEW"],
        icon: CalendarDays,
        badge: "overdueReports",
      },
    ],
  },
];

/** The Administration workspace: platform set-up and oversight, outside any pillar. */
export const adminGroups: NavigationGroup[] = [
  {
    label: "Administration",
    items: [
      { label: "Users & roles", href: "/admin/users", permissions: ["USER_MANAGE"], icon: UserCog },
      {
        label: "Providers",
        href: "/admin/providers",
        permissions: ["PROVIDER_MANAGE"],
        icon: Contact,
      },
      {
        label: "Roles & permissions",
        href: "/admin/permissions",
        permissions: ["PERMISSION_MANAGE", "ROLE_MANAGE"],
        icon: ShieldCheck,
      },
      {
        label: "Pipeline config",
        href: "/admin/pipelines",
        permissions: ["PILLAR_CONFIG_MANAGE"],
        icon: Workflow,
      },
      {
        label: "Lookup tables",
        href: "/admin/lookups/pillar",
        permissions: ["LOOKUP_MANAGE"],
        icon: SlidersHorizontal,
      },
    ],
  },
  {
    label: "Oversight",
    items: [{ label: "Audit log", href: "/audit", permissions: ["AUDIT_LOG_VIEW"], icon: History }],
  },
];

/** Every page outside the pillar workspaces, overview and administration together. */
export const navigationGroups: NavigationGroup[] = [...overviewGroups, ...adminGroups];

/** A pillar menu entry; `segment` is the path under `/pillars/<pillar>`. */
interface PillarMenuItem extends Omit<NavigationItem, "href" | "children" | "pillarId"> {
  segment: string;
  children?: PillarMenuItem[];
}

/**
 * Pages built on the pillar's summary (its dashboard, case work, sessions, trainees,
 * organisations and enrolment records) need what the summary API needs.
 */
const SUMMARY = "DASHBOARD_VIEW";

/**
 * Each pillar's own work, under a heading that names it. Pillar menus carry no badges yet:
 * the waiting-work counts are organisation-wide, not per pillar.
 */
const pillarWork: Record<PillarCode, { label: string; items: PillarMenuItem[] } | null> = {
  vawg: {
    label: "Case work",
    items: [
      {
        label: "Legal cases",
        segment: "cases",
        permissions: ["CASE_VIEW"],
        alsoRequires: ["PARTICIPANT_VIEW", SUMMARY],
        icon: Scale,
      },
      {
        label: "Counselling",
        segment: "counselling",
        permissions: ["COUNSELLING_VIEW"],
        alsoRequires: ["CASE_VIEW", "PARTICIPANT_VIEW", SUMMARY],
        icon: HeartHandshake,
      },
      {
        label: "Mediation",
        segment: "mediation",
        permissions: ["MEDIATION_VIEW"],
        alsoRequires: ["CASE_VIEW", "PARTICIPANT_VIEW", SUMMARY],
        icon: Handshake,
      },
    ],
  },
  wee: {
    label: "Grants",
    items: [
      {
        label: "Grant applications",
        segment: "grants",
        permissions: ["GRANT_APPLICATION_VIEW"],
        icon: Receipt,
      },
    ],
  },
  srhr: {
    label: "Outreach",
    items: [
      {
        label: "Sessions",
        segment: "sessions",
        permissions: ["ACTIVITY_SESSION_VIEW"],
        alsoRequires: [SUMMARY],
        icon: CalendarCheck,
      },
    ],
  },
  skilling: {
    label: "Training",
    items: [
      {
        label: "Trainees",
        segment: "trainees",
        permissions: ["TRAINING_ENROLLMENT_VIEW"],
        alsoRequires: [SUMMARY],
        icon: GraduationCap,
      },
    ],
  },
  wros: {
    label: "Partners",
    items: [
      {
        label: "Organisations",
        segment: "organisations",
        permissions: ["DASHBOARD_VIEW"],
        icon: Building2,
      },
      {
        label: "Assessments",
        segment: "assessments",
        permissions: ["ORG_ASSESSMENT_VIEW"],
        icon: ClipboardCheck,
      },
      {
        label: "Sub-grants",
        segment: "grants",
        permissions: ["GRANT_APPLICATION_VIEW"],
        icon: Receipt,
      },
    ],
  },
  leadership: null,
};

/** The menu every pillar shares; each page shows only that pillar's records. */
function pillarMenu(code: PillarCode): { label: string; items: PillarMenuItem[] }[] {
  const work = pillarWork[code];
  return [
    {
      label: "Overview",
      items: [
        {
          label: "Dashboard",
          segment: "",
          permissions: ["DASHBOARD_VIEW"],
          icon: LayoutDashboard,
        },
      ],
    },
    ...(work ? [work] : []),
    {
      label: "Programme",
      items: [
        code === "wros"
          ? {
              label: "Enrolments",
              segment: "beneficiaries/enrolments",
              permissions: ["DASHBOARD_VIEW"],
              icon: Users,
            }
          : {
              label: "Beneficiaries",
              segment: "beneficiaries",
              permissions: ["PARTICIPANT_VIEW", "DASHBOARD_VIEW"],
              icon: Users,
              children: [
                {
                  label: "Registry",
                  segment: "beneficiaries",
                  permissions: ["PARTICIPANT_VIEW"],
                  icon: Users,
                },
                {
                  label: "Enrolment records",
                  segment: "beneficiaries/enrolments",
                  permissions: ["DASHBOARD_VIEW"],
                  icon: Users,
                },
              ],
            },
        {
          label: "Projects",
          segment: "projects",
          permissions: ["DASHBOARD_VIEW"],
          icon: FolderKanban,
          children: [
            {
              label: "All projects",
              segment: "projects",
              permissions: ["DASHBOARD_VIEW"],
              icon: FolderKanban,
            },
            {
              label: "Donors",
              segment: "projects/donors",
              permissions: ["DASHBOARD_VIEW"],
              icon: HandCoins,
            },
          ],
        },
        {
          label: "Referrals",
          segment: "referrals",
          permissions: ["REFERRAL_VIEW"],
          icon: ArrowLeftRight,
        },
        {
          label: "Field submissions",
          segment: "submissions",
          permissions: ["FIELD_SUBMISSION_VIEW"],
          icon: Camera,
        },
      ],
    },
  ];
}

/** The pages of one pillar's workspace, as links. */
export function pillarNavigationGroups(look: PillarLook): NavigationGroup[] {
  const base = `/pillars/${look.slug}`;
  const toItem = (item: PillarMenuItem): NavigationItem => ({
    ...item,
    href: item.segment ? `${base}/${item.segment}` : base,
    pillarId: look.id,
    children: item.children?.map(toItem),
  });
  return pillarMenu(look.slug as PillarCode).map((group) => ({
    label: group.label,
    items: group.items.map(toItem),
  }));
}

/** Every page under `/pillars/<pillar>/…`, for checks that a menu link has a page. */
export const pillarSegments: readonly string[] = [
  ...new Set(
    (Object.keys(pillarWork) as PillarCode[]).flatMap((code) =>
      pillarMenu(code).flatMap((group) =>
        group.items.flatMap((item) => [item, ...(item.children ?? [])].map((each) => each.segment))
      )
    )
  ),
];

/** Pages that check their permission platform-wide, so a pillar-scoped grant can't open them. */
const globalOnlyRoutes: ReadonlySet<string> = new Set([
  "/audit",
  "/admin/users",
  "/admin/providers",
  "/admin/permissions",
  "/admin/lookups/pillar",
]);

/** A pillar workspace's pages are built with it, so only the pillar itself must be shown. */
const isPillarPage = (href: string) => /^\/pillars\/[^/]+\//.test(href);

function permitted(
  item: NavigationItem,
  grants: readonly EffectiveGrant[],
  availableRoutes: readonly string[]
): boolean {
  const covers = (code: string) =>
    grants.some(
      (grant) =>
        grant.permissionCode === code &&
        (!globalOnlyRoutes.has(item.href) || grant.pillarId === null) &&
        (item.pillarId === undefined || grant.pillarId === null || grant.pillarId === item.pillarId)
    );
  return (
    (isPillarPage(item.href) || availableRoutes.includes(item.href)) &&
    (item.pillarId === undefined || isPillarShown(item.pillarId)) &&
    item.permissions.some(covers) &&
    (item.alsoRequires ?? []).every(covers)
  );
}

/** Keeps the items (and sub-items) these grants open; an item with no open sub-item goes. */
function filterGroups(
  groups: readonly NavigationGroup[],
  grants: readonly EffectiveGrant[],
  availableRoutes: readonly string[]
): NavigationGroup[] {
  return groups
    .map((group) => ({
      ...group,
      items: group.items.flatMap((item) => {
        if (!permitted(item, grants, availableRoutes)) return [];
        if (!item.children) return [item];
        const children = item.children.filter((child) => permitted(child, grants, availableRoutes));
        // A parent opens its first sub-page the user may use; a lone sub-page folds into it.
        if (children.length === 0) return [];
        return [
          { ...item, href: children[0].href, children: children.length > 1 ? children : undefined },
        ];
      }),
    }))
    .filter((group) => group.items.length > 0);
}

/** The overview and administration pages these grants open, as one list. */
export function permittedNavigation(
  grants: readonly EffectiveGrant[],
  availableRoutes: readonly string[] = implementedPortalRoutes
) {
  return filterGroups(navigationGroups, grants, availableRoutes);
}

/** The menu for the workspace the user is in. */
export function navigationFor(
  context: NavigationContext,
  grants: readonly EffectiveGrant[],
  availableRoutes: readonly string[] = implementedPortalRoutes
): NavigationGroup[] {
  if (context.kind === "picker") return [];
  if (context.kind === "pillar")
    return filterGroups(pillarNavigationGroups(context.pillar), grants, availableRoutes);
  return filterGroups(
    context.kind === "admin" ? adminGroups : overviewGroups,
    grants,
    availableRoutes
  );
}
