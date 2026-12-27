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
import type { LedgerHealth } from "@/features/finance/service/model";
import { cn } from "@/lib/utils";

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
    // White with a light blur so the page scrolls softly under it, and one hairline at the foot:
    // the same height and line as the sidebar's logo area, so the two read as one band.
    <header className="sticky top-0 z-20 flex flex-wrap items-center gap-3.5 border-b border-psp-line bg-white/85 px-4 py-2.5 backdrop-blur-md backdrop-saturate-150 lg:h-16 lg:flex-nowrap lg:px-7 lg:py-0">
      {!withSidebar && (
        <>
          <BrandMark size="sm" />
          <span aria-hidden="true" className="h-6 w-px shrink-0 bg-psp-line" />
        </>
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
        </>
      )}
      <p
        className={cn(
          "min-w-0 flex-1 truncate font-heading font-bold",
          withSidebar ? "text-title text-psp-ink lg:text-heading" : "text-title text-psp-ink-soft"
        )}
      >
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
