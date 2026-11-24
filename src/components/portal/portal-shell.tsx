"use client";
import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import type { Session } from "@/lib/auth/session";
import type { LedgerHealth } from "@/features/finance/model";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { PortalSidebar } from "./portal-sidebar";
import { PortalHeader } from "./portal-header";
import { PageTitleProvider } from "./page-title";
import { navigationContext } from "./navigation";
import { saveLastWorkspace } from "./last-workspace";
import { PortalNavigationProvider } from "./portal-navigation";
import { isSidebarShortcut } from "./sidebar-shortcut";

/** The workspace homes that open on a dashboard (COL-08, PAY-11, FIN-09). */
const OVERVIEW_PATHS = new Set(["/collections", "/payouts", "/finance"]);

export function PortalShell({
  session,
  ledger = null,
  children,
}: {
  session: Session;
  /** The ledger light (FIN-03); null when it couldn't be read. */
  ledger?: LedgerHealth | null;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false),
    [mobileOpen, setMobileOpen] = useState(false);
  const sidebarProps = { grants: session.grants, pathname };
  const context = navigationContext(pathname);
  // The workspace picker is where a user chooses a sidebar, so it has none of its own.
  const withSidebar = context.kind !== "picker";
  const workspaceId = context.kind === "workspace" ? context.workspace.id : null;
  // The workspace overview pages with a dashboard sit on a soft wash; every other page is flat.
  const overview = OVERVIEW_PATHS.has(pathname);
  // Remembered per browser for the picker's "Continue where you left off".
  useEffect(() => {
    if (workspaceId) saveLastWorkspace(workspaceId);
  }, [workspaceId]);
  // Ctrl+B / ⌘B collapses or expands the sidebar, wherever the user is (not while typing).
  useEffect(() => {
    if (!withSidebar) return;
    const onKey = (event: KeyboardEvent) => {
      if (!isSidebarShortcut(event)) return;
      event.preventDefault();
      setCollapsed((value) => !value);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [withSidebar]);
  return (
    <PageTitleProvider>
      <PortalNavigationProvider>
        {(pending) => (
          <div className="flex min-h-screen bg-background">
            <a
              href="#portal-content"
              className="sr-only fixed left-3 top-3 z-[100] rounded bg-white p-3 text-primary focus:not-sr-only"
            >
              Skip to content
            </a>
            {withSidebar && (
              <aside
                className={cn(
                  "sticky top-0 hidden h-screen shrink-0 border-r border-psp-line transition-[width] duration-200 lg:block",
                  collapsed ? "w-[84px]" : "w-[264px]"
                )}
              >
                <PortalSidebar {...sidebarProps} collapsed={collapsed} />
              </aside>
            )}
            <div className={cn("min-w-0 flex-1", overview && "dashboard-wash")}>
              <PortalHeader
                user={session.user}
                collapsed={collapsed}
                onToggleSidebar={() => setCollapsed((value) => !value)}
                onOpenMobile={() => setMobileOpen(true)}
                grants={session.grants}
                withSidebar={withSidebar}
                ledger={ledger}
              />
              {pending && (
                <div
                  role="status"
                  className="fixed inset-x-0 top-0 z-[60] h-[3px] overflow-hidden bg-psp-brand-soft"
                >
                  <span className="sr-only">Updating…</span>
                  <div className="h-full w-1/3 animate-[portal-progress_1.1s_ease-in-out_infinite] bg-primary" />
                </div>
              )}
              <main
                id="portal-content"
                tabIndex={-1}
                aria-busy={pending}
                className={cn(
                  "mx-auto max-w-[1800px] px-4 pb-24 pt-4 outline-none transition-opacity md:px-7 md:pt-[26px]",
                  pending && "pointer-events-none opacity-60"
                )}
              >
                {children}
              </main>
            </div>
            <Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
              <DialogContent className="left-0 top-0 h-dvh w-[340px] max-w-[88vw] translate-x-0 translate-y-0 gap-0 overflow-y-auto rounded-none p-0 sm:max-w-[340px]">
                <DialogTitle className="sr-only">Navigation</DialogTitle>
                <DialogDescription className="sr-only">Portal navigation</DialogDescription>
                <PortalSidebar {...sidebarProps} onNavigate={() => setMobileOpen(false)} />
              </DialogContent>
            </Dialog>
          </div>
        )}
      </PortalNavigationProvider>
    </PageTitleProvider>
  );
}
