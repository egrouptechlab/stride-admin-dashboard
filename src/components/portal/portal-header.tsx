"use client";
import { Menu } from "lucide-react";
import type { SessionUser } from "@/lib/auth/session";
import { hasPermission, type EffectiveGrant } from "@/lib/auth/grants";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { useHeaderTitle } from "./page-title";
import { Button } from "@/components/ui/button";
import { UserMenu } from "./user-menu";
import { openWorkspaces } from "./workspaces";
import { LedgerLight } from "./ledger-light";
import { BrandMark } from "./brand-mark";
import type { LedgerHealth } from "@/features/finance/model";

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
  onOpenMobile,
  grants,
  withSidebar = true,
  ledger = null,
}: {
  user: SessionUser;
  grants: readonly EffectiveGrant[];
  onOpenMobile: () => void;
  /** False on pages without a sidebar (the workspace picker): the logo takes the menu's place. */
  withSidebar?: boolean;
  /** The ledger light (FIN-03), for every signed-in staff member. */
  ledger?: LedgerHealth | null;
}) {
  const title = useHeaderTitle();
  return (
    <header className="sticky top-0 z-20 flex flex-wrap items-center gap-3.5 bg-linear-to-r from-psp-accent-soft to-psp-brand-soft px-4 pt-2.5 pb-[11px] lg:h-[60px] lg:flex-nowrap lg:px-7 lg:py-0 lg:pb-px">
      {/* The logo's swoosh, orange into brand blue, as a stripe along the edge: the one identity mark. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-linear-to-r from-psp-accent to-psp-brand"
      />
      {!withSidebar && <BrandMark size="sm" />}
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
        </>
      )}
      <p className="min-w-0 flex-1 truncate font-heading text-title font-bold lg:text-heading">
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
