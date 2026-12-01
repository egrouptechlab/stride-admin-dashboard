"use client";
import { useState, type FocusEvent, type MouseEvent } from "react";
import Link from "next/link";
import type { EffectiveGrant } from "@/lib/auth/grants";
import { cn } from "@/lib/utils";
import { BrandMark } from "./brand-mark";
import { ChevronRight } from "lucide-react";
import { navigationContext, navigationFor, type NavigationItem } from "./navigation";

/*
 * Each section keeps its workspace colour (globals.css): the icon in that colour on a 12% tint of
 * it. None of them is a status colour, so a section never reads as paid, failed or pending; the
 * labels stay neutral and the colour stays on the section rows, never on the pages inside.
 */
const SECTION_TILE: Record<string, string> = {
  onboarding: "bg-psp-workspace-onboarding/12 text-psp-workspace-onboarding",
  collections: "bg-psp-workspace-collections/12 text-psp-workspace-collections",
  payouts: "bg-psp-workspace-payouts/12 text-psp-workspace-payouts",
  finance: "bg-psp-workspace-finance/12 text-psp-workspace-finance",
  admin: "bg-psp-workspace-admin/12 text-psp-workspace-admin",
};
const NEUTRAL_TILE = "bg-psp-pastel-grey text-psp-ink-soft";

export interface PortalSidebarProps {
  grants: readonly EffectiveGrant[];
  pathname: string;
  collapsed?: boolean;
  onNavigate?: () => void;
}

export function PortalSidebar({
  grants,
  pathname,
  collapsed = false,
  onNavigate,
}: PortalSidebarProps) {
  const context = navigationContext(pathname);
  const current = context.kind === "workspace" ? context.workspace.id : null;
  const groups = navigationFor(grants);
  // Each section opens and closes on its own; until the user says otherwise, only the one the
  // current page sits in is open.
  const [toggled, setToggled] = useState<Partial<Record<string, boolean>>>({});
  const isSectionOpen = (id: string) => toggled[id] ?? id === current;
  // The deepest link the current page sits under is the active one, so a workspace's home
  // (`/payouts`) is not also lit on its sub-pages (`/payouts/approvals`).
  const activeHref = groups
    .flatMap((group) => group.items.flatMap((item) => [item, ...(item.children ?? [])]))
    .map((item) => item.href)
    .filter((href) => pathname === href || pathname.startsWith(href + "/"))
    .sort((a, b) => b.length - a.length)[0];
  // When collapsed, each icon names itself in a tooltip beside it, on hover or keyboard focus.
  // It is fixed-positioned so the scrolling navigation does not clip it.
  const [tip, setTip] = useState<{ label: string; top: number; left: number } | null>(null);
  const showTip = (label: string) => (event: MouseEvent<HTMLElement> | FocusEvent<HTMLElement>) => {
    if (!collapsed) return;
    const box = event.currentTarget.getBoundingClientRect();
    setTip({ label, top: box.top + box.height / 2, left: box.right + 10 });
  };
  const hideTip = () => setTip(null);

  // A page inside an open section: a dot and its name on the section's white card. The current
  // page takes the brand blue, its dot ringed; hovering warms the row.
  const renderPage = (item: NavigationItem) => {
    const active = item.href === activeHref;
    return (
      <Link
        href={item.href}
        onClick={onNavigate}
        aria-current={active ? "page" : undefined}
        className={cn(
          "group/page flex min-h-9 pointer-coarse:min-h-11 items-center gap-3 rounded-lg px-3 py-1.5 text-note transition-colors focus-visible:outline-2 focus-visible:outline-primary",
          active
            ? "bg-psp-pastel-sky font-semibold text-primary"
            : "font-medium text-psp-ink-soft hover:bg-psp-canvas hover:text-psp-ink"
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "size-1.5 shrink-0 rounded-full transition-colors",
            active
              ? "bg-psp-signal ring-[3px] ring-psp-signal/20"
              : "bg-psp-line-strong group-hover/page:bg-psp-body"
          )}
        />
        <span className="min-w-0 flex-1 leading-snug">{item.label}</span>
      </Link>
    );
  };

  return (
    <div className="flex h-full flex-col bg-psp-sidebar">
      {/* The logo area: white, the header's height (64px) and its hairline, so the logo and the
          page title sit in one band across the top. */}
      <div
        className={cn(
          "flex h-16 shrink-0 items-center border-b border-psp-sidebar-line bg-white",
          collapsed ? "justify-center px-0" : "px-5"
        )}
      >
        {collapsed ? <BrandMark size="md" markOnly /> : <BrandMark size="md" />}
      </div>
      <nav
        aria-label="Main navigation"
        className={cn("flex-1 space-y-1 overflow-y-auto px-3 pb-5 pt-3", collapsed && "px-2")}
      >
        {groups.map((group) => {
          const sectionOpen = isSectionOpen(group.id);
          const here = group.id === current;
          const listId = `nav-section-${group.id}`;
          const tile = (
            <span
              aria-hidden="true"
              className={cn(
                "flex size-7 shrink-0 items-center justify-center rounded-lg",
                SECTION_TILE[group.id] ?? NEUTRAL_TILE
              )}
            >
              <group.icon size={16} strokeWidth={2} />
            </span>
          );
          const row = cn(
            "flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-body transition-colors focus-visible:outline-2 focus-visible:outline-primary",
            here
              ? "font-semibold text-psp-ink"
              : "font-medium text-psp-ink-soft hover:bg-psp-nav-hover hover:text-psp-ink",
            collapsed && "justify-center px-0",
            collapsed && here && "bg-white shadow-[0_1px_2px_rgb(26_29_46/0.06)]"
          );
          // Collapsed, a section is one icon that opens its home; its name shows on hover.
          if (collapsed)
            return (
              <Link
                key={group.id}
                href={group.href}
                onClick={onNavigate}
                aria-current={here ? "true" : undefined}
                onMouseEnter={showTip(group.label)}
                onMouseLeave={hideTip}
                onFocus={showTip(group.label)}
                onBlur={hideTip}
                className={row}
              >
                {tile}
                <span className="sr-only">{group.label}</span>
              </Link>
            );
          return (
            <section key={group.id} aria-label={group.label}>
              <h2>
                <button
                  type="button"
                  aria-expanded={sectionOpen}
                  aria-controls={listId}
                  onClick={() => setToggled({ ...toggled, [group.id]: !sectionOpen })}
                  className={row}
                >
                  {tile}
                  <span className="flex-1 truncate">{group.label}</span>
                  <ChevronRight
                    aria-hidden="true"
                    size={16}
                    className={cn(
                      "shrink-0 transition-transform duration-200 motion-reduce:transition-none",
                      here ? "text-psp-ink-soft" : "text-psp-faint",
                      sectionOpen && "rotate-90"
                    )}
                  />
                </button>
              </h2>
              {sectionOpen && (
                <ul
                  id={listId}
                  className="mb-2 mt-1 space-y-0.5 rounded-xl bg-white p-1.5 shadow-[0_1px_2px_rgb(26_29_46/0.05),0_8px_20px_-14px_rgb(26_29_46/0.25)] animate-in fade-in slide-in-from-top-1 duration-200 motion-reduce:animate-none"
                >
                  {group.items.map((item, index) => (
                    <li key={item.href}>
                      {/* A heading where the menu's group changes; the first group needs none. */}
                      {item.group && index > 0 && item.group !== group.items[index - 1].group && (
                        <p className="mt-2 border-t border-psp-divider px-3 pb-1 pt-2.5 text-caption font-semibold uppercase tracking-wide text-psp-faint">
                          {item.group}
                        </p>
                      )}
                      {renderPage(item)}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
        {!groups.length && (
          <p className="px-3 text-body text-psp-muted">No pages for your role yet.</p>
        )}
      </nav>
      {collapsed && tip && (
        <span
          role="tooltip"
          className="pointer-events-none fixed z-50 -translate-y-1/2 whitespace-nowrap rounded-md bg-psp-ink px-2.5 py-1.5 text-note font-semibold text-white shadow-lg"
          style={{ top: tip.top, left: tip.left }}
        >
          {tip.label}
        </span>
      )}
    </div>
  );
}
