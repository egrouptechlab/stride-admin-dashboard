"use client";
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

/** The workspaces the user can open, for the profile: "Payouts, Finance", or "—". */
function scopeOf(grants: readonly EffectiveGrant[]) {
  return (
    openWorkspaces(grants)
      .map((workspace) => workspace.name)
      .join(", ") || "—"
  );
}

export function PortalHeader({
  user,
  collapsed,
  onToggleSidebar,
  onOpenMobile,
  grants,
  withSidebar = true,
}: {
  user: SessionUser;
  grants: readonly EffectiveGrant[];
  collapsed: boolean;
  onToggleSidebar: () => void;
  onOpenMobile: () => void;
  /** False on pages without a sidebar (the workspace picker): the logo takes the toggles' place. */
  withSidebar?: boolean;
}) {
  const title = useHeaderTitle();
  return (
    <header className="sticky top-0 z-20 flex flex-wrap items-center gap-3.5 bg-linear-to-r from-psp-accent-soft to-psp-brand-soft px-4 pt-3 pb-[15px] lg:h-[72px] lg:flex-nowrap lg:px-7 lg:py-0 lg:pb-[3px]">
      {/* The logo's swoosh, orange into brand blue: a soft wash behind, a stripe along the edge. */}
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
          <Button
            variant="outline"
            size="icon"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={onToggleSidebar}
            className="hidden border-psp-line lg:inline-flex"
          >
            {collapsed ? (
              <PanelLeftOpen aria-hidden="true" />
            ) : (
              <PanelLeftClose aria-hidden="true" />
            )}
          </Button>
        </>
      )}
      <p className="min-w-0 flex-1 truncate font-heading text-xl font-bold lg:text-2xl">{title}</p>
      <div className="flex items-center gap-3">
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
