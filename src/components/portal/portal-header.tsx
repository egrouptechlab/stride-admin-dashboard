"use client";
import { useSyncExternalStore } from "react";
import Image from "next/image";
// Imported, so the URL carries a hash of the file and a new logo is never served from cache.
import logo from "../../../public/onwards-logo.png";
import { Menu, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import type { SessionUser } from "@/lib/auth/session";
import { hasPermission, type EffectiveGrant } from "@/lib/auth/grants";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { useHeaderTitle } from "./page-title";
import { Button } from "@/components/ui/button";
import { UserMenu } from "./user-menu";
import { openWorkspaces } from "./workspaces";
import { SIDEBAR_SHORTCUT_LABEL } from "./sidebar-shortcut";
import { LedgerLight } from "./ledger-light";
import type { LedgerHealth } from "@/features/finance/model";

/** The workspaces the user can open, for the profile: "Payouts, Finance", or "—". */
function scopeOf(grants: readonly EffectiveGrant[]) {
  return (
    openWorkspaces(grants)
      .map((workspace) => workspace.name)
      .join(", ") || "—"
  );
}

/** The platform never changes while the page is open, so there is nothing to subscribe to. */
const noSubscription = () => () => {};

export function PortalHeader({
  user,
  collapsed,
  onToggleSidebar,
  onOpenMobile,
  grants,
  withSidebar = true,
  ledger = null,
}: {
  user: SessionUser;
  grants: readonly EffectiveGrant[];
  collapsed: boolean;
  onToggleSidebar: () => void;
  onOpenMobile: () => void;
  /** False on pages without a sidebar (the workspace picker): the logo takes the toggles' place. */
  withSidebar?: boolean;
  /** The ledger light (FIN-03), for every signed-in staff member. */
  ledger?: LedgerHealth | null;
}) {
  const title = useHeaderTitle();
  // Ctrl+B on the server; the browser's own name for it once hydrated (⌘B on a Mac).
  const shortcut = useSyncExternalStore(
    noSubscription,
    () => SIDEBAR_SHORTCUT_LABEL(navigator.platform),
    () => "Ctrl+B"
  );
  return (
    <header className="sticky top-0 z-20 flex flex-wrap items-center gap-3.5 bg-linear-to-r from-psp-accent-soft to-psp-brand-soft px-4 pt-3 pb-[15px] lg:h-[72px] lg:flex-nowrap lg:px-7 lg:py-0 lg:pb-[3px]">
      {/* The logo's swoosh, orange into brand blue, as a stripe along the edge: the one identity mark. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] bg-linear-to-r from-psp-accent to-psp-brand"
      />
      {!withSidebar && (
        <Image
          src={logo}
          alt="Onwards PSP Back Office"
          width={355}
          height={120}
          sizes="104px"
          style={{ width: 104, height: "auto" }}
        />
      )}
      {withSidebar && (
        <>
          <Button
            variant="outline"
            size="icon"
            aria-label="Open navigation"
            onClick={onOpenMobile}
            className="border-psp-line lg:hidden"
          >
            <Menu aria-hidden="true" />
          </Button>
          {/* A quiet control beside the title; its tooltip names it and its shortcut. */}
          <span className="group/toggle relative hidden lg:inline-flex">
            <Button
              variant="ghost"
              size="icon"
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              aria-describedby="sidebar-toggle-tip"
              aria-keyshortcuts="Control+B Meta+B"
              onClick={onToggleSidebar}
              className="text-psp-body hover:bg-white/70 hover:text-psp-ink"
            >
              {collapsed ? (
                <PanelLeftOpen aria-hidden="true" />
              ) : (
                <PanelLeftClose aria-hidden="true" />
              )}
            </Button>
            <span
              id="sidebar-toggle-tip"
              role="tooltip"
              className="pointer-events-none absolute left-0 top-full z-50 mt-2 whitespace-nowrap rounded-md bg-psp-ink px-2.5 py-1.5 text-note font-semibold text-white opacity-0 shadow-lg transition-opacity group-hover/toggle:opacity-100 group-has-[:focus-visible]/toggle:opacity-100"
            >
              {collapsed ? "Expand sidebar" : "Collapse sidebar"}
              <span className="ml-2 font-normal text-white/75">{shortcut}</span>
            </span>
          </span>
        </>
      )}
      <p className="min-w-0 flex-1 truncate font-heading text-heading font-bold lg:text-figure">
        {title}
      </p>
      <div className="flex items-center gap-3">
        {ledger && (
          <LedgerLight health={ledger} canOpen={hasPermission(grants, PERMISSIONS.ledgerView)} />
        )}
        <UserMenu
          user={user}
          canManageUsers={hasPermission(grants, PERMISSIONS.staffManage)}
          canViewAudit={hasPermission(grants, PERMISSIONS.auditView)}
          scope={scopeOf(grants)}
        />
      </div>
    </header>
  );
}
