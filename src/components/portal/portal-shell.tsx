"use client";
import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import type { Session } from "@/lib/auth/session";
import type { LedgerHealth } from "@/features/finance/service/model";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { PortalSidebar } from "./portal-sidebar";
import { PortalHeader } from "./portal-header";
import { SidebarToggle } from "./sidebar-toggle";
import { PageTitleProvider } from "./page-title";
import { PortalNavigationProvider } from "./portal-navigation";
import { isSidebarShortcut } from "./sidebar-shortcut";
import { isMerchantOnlySession } from "./workspaces";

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
  // Every page has the sidebar, except a merchant's own user: Merchant is the only workspace
  // they can open, so its one page carries its own tabs instead (decided 2026-12-26).
  const merchantOnly = isMerchantOnlySession(session.grants);
  // Ctrl+B / ⌘B collapses or expands the sidebar, wherever the user is (not while typing).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!isSidebarShortcut(event)) return;
      event.preventDefault();
      setCollapsed((value) => !value);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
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
            {!merchantOnly && (
              <aside
                className={cn(
                  "sticky top-0 z-30 hidden h-screen shrink-0 border-r border-psp-sidebar-line transition-[width] duration-200 lg:block",
                  collapsed ? "w-[84px]" : "w-[264px]"
                )}
              >
                <PortalSidebar {...sidebarProps} collapsed={collapsed} />
                <SidebarToggle
                  collapsed={collapsed}
                  onToggle={() => setCollapsed((value) => !value)}
                />
              </aside>
            )}
            <div className="page-wash min-w-0 flex-1">
              <PortalHeader
                user={session.user}
                onOpenMobile={() => setMobileOpen(true)}
                grants={session.grants}
                withSidebar={!merchantOnly}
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
            {!merchantOnly && (
              <Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
                <DialogContent className="left-0 top-0 h-dvh w-[340px] max-w-[88vw] translate-x-0 translate-y-0 gap-0 overflow-y-auto rounded-none p-0 sm:max-w-[340px]">
                  <DialogTitle className="sr-only">Navigation</DialogTitle>
                  <DialogDescription className="sr-only">Portal navigation</DialogDescription>
                  <PortalSidebar {...sidebarProps} onNavigate={() => setMobileOpen(false)} />
                </DialogContent>
              </Dialog>
            )}
          </div>
        )}
      </PortalNavigationProvider>
    </PageTitleProvider>
  );
}
