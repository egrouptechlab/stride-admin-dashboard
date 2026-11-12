"use client";
import { useState, type FocusEvent, type MouseEvent } from "react";
import Image from "next/image";
import Link from "next/link";
// Imported, so the URL carries a hash of the file and a new logo is never served from cache.
import logo from "../../../public/onwards-logo.png";
import type { EffectiveGrant } from "@/lib/auth/grants";
import { cn } from "@/lib/utils";
import { ArrowLeftRight } from "lucide-react";
import { navigationContext, navigationFor, type NavigationItem } from "./navigation";
import { openWorkspaces } from "./workspaces";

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
  const groups = navigationFor(context, grants);
  const workspace = context.kind === "workspace" ? context.workspace : undefined;
  const canSwitch = openWorkspaces(grants).length > 1;
  // The deepest link the current page sits under is the active one, so a workspace's home
  // (`/payouts`) is not also lit on its sub-pages (`/payouts/approvals`).
  const activeHref = groups
    .flatMap((group) => group.items.flatMap((item) => [item, ...(item.children ?? [])]))
    .map((item) => item.href)
    .filter((href) => pathname === href || pathname.startsWith(href + "/"))
    .sort((a, b) => b.length - a.length)[0];
  const isOpen = (item: NavigationItem) =>
    item.href === activeHref || Boolean(item.children?.some((child) => child.href === activeHref));
  // When collapsed, each icon names itself in a tooltip beside it, on hover or keyboard focus.
  // It is fixed-positioned so the scrolling navigation does not clip it.
  const [tip, setTip] = useState<{ label: string; top: number; left: number } | null>(null);
  const showTip = (label: string) => (event: MouseEvent<HTMLElement> | FocusEvent<HTMLElement>) => {
    if (!collapsed) return;
    const box = event.currentTarget.getBoundingClientRect();
    setTip({ label, top: box.top + box.height / 2, left: box.right + 10 });
  };
  const hideTip = () => setTip(null);

  const renderLink = (item: NavigationItem, active: boolean, nested = false) => (
    <Link
      href={item.href}
      onMouseEnter={showTip(item.label)}
      onMouseLeave={hideTip}
      onFocus={showTip(item.label)}
      onBlur={hideTip}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group/nav relative flex items-center gap-3 rounded-[10px] px-3 font-semibold text-psp-ink-soft hover:bg-accent focus-visible:outline-2 focus-visible:outline-primary",
        nested ? "min-h-8 py-1.5 text-[13.5px]" : "min-h-11 py-1.5 pl-2 text-[14.5px]",
        active &&
          "bg-psp-brand-soft text-primary before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-full before:bg-psp-accent",
        collapsed && "justify-center px-2"
      )}
    >
      {!nested && (
        <span
          aria-hidden="true"
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-lg transition-colors",
            active
              ? "bg-primary text-white shadow-[0_2px_6px_-2px_rgba(47,98,192,.6)]"
              : "bg-psp-neutral-soft text-psp-body group-hover/nav:bg-white group-hover/nav:text-primary"
          )}
        >
          <item.icon size={18} strokeWidth={2} />
        </span>
      )}
      <span className={collapsed ? "sr-only" : "flex-1 whitespace-nowrap"}>{item.label}</span>
    </Link>
  );

  return (
    <div className="flex h-full flex-col bg-white">
      <div
        className={cn(
          "relative mb-1.5 flex items-center justify-center bg-psp-accent-soft",
          "h-[72px] shrink-0 pb-[3px]",
          collapsed ? "px-0" : "px-5"
        )}
      >
        {/* Continues the header's wash and stripe from their orange end; both are 72px tall. */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] bg-psp-accent"
        />
        {collapsed ? (
          <span
            aria-label="Onwards PSP Back Office"
            className="flex size-11 items-center justify-center rounded-xl bg-primary font-heading text-2xl font-bold text-white shadow-[inset_0_-3px_0_var(--psp-accent)]"
          >
            O
          </span>
        ) : (
          <Image
            src={logo}
            alt="Onwards PSP Back Office"
            width={355}
            height={120}
            sizes="136px"
            style={{ width: 136, height: "auto" }}
            preload
          />
        )}
      </div>
      {workspace && (
        <div
          className={cn(
            "mx-3.5 mb-2 flex items-center gap-3 rounded-xl border border-psp-line bg-psp-surface p-2.5",
            collapsed && "mx-2 justify-center p-2"
          )}
          style={{
            borderLeft: `4px solid ${workspace.accent}`,
            backgroundImage: `linear-gradient(135deg, color-mix(in srgb, ${workspace.accent} 14%, white), white 70%)`,
          }}
        >
          <span
            aria-hidden="true"
            className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-white"
            style={{ color: workspace.accent }}
          >
            <workspace.icon size={19} />
          </span>
          <div className={collapsed ? "sr-only" : "min-w-0 flex-1"}>
            <p className="font-heading text-[16px] font-bold leading-tight text-psp-ink">
              {workspace.name}
            </p>
            <p className="truncate text-xs text-psp-muted">{workspace.team}</p>
          </div>
        </div>
      )}
      <nav
        aria-label="Main navigation"
        className={cn("flex-1 space-y-5 overflow-y-auto px-3.5 pb-5 pt-2.5", collapsed && "px-2")}
      >
        {groups.map((group) => (
          <section key={group.label} aria-label={group.label}>
            <h2
              className={cn(
                "px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-[.12em] text-psp-faint",
                collapsed && "sr-only"
              )}
            >
              {group.label}
            </h2>
            {collapsed && <div aria-hidden="true" className="mx-2.5 mb-2 h-px bg-psp-divider" />}
            <ul className="space-y-1.5">
              {group.items.map((item) => {
                const open = isOpen(item);
                const children = !collapsed && open ? item.children : undefined;
                return (
                  <li key={item.href}>
                    {renderLink(
                      item,
                      // An open sub-page is the one lit; collapsed, its parent stands in for it.
                      (!item.children?.length && item.href === activeHref) || (open && collapsed)
                    )}
                    {children && children.length > 0 && (
                      <ul
                        aria-label={item.label}
                        className="ml-[22px] mt-0.5 space-y-0.5 border-l border-psp-divider pl-2.5"
                      >
                        {children.map((child) => (
                          <li key={child.href}>
                            {renderLink(child, child.href === activeHref, true)}
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {!groups.length && (
          <p className="px-3 text-sm text-psp-muted">No pages in this workspace for your role.</p>
        )}
      </nav>
      {collapsed && tip && (
        <span
          role="tooltip"
          className="pointer-events-none fixed z-50 -translate-y-1/2 whitespace-nowrap rounded-md bg-psp-ink px-2.5 py-1.5 text-[13px] font-semibold text-white shadow-lg"
          style={{ top: tip.top, left: tip.left }}
        >
          {tip.label}
        </span>
      )}
      {canSwitch && (
        <div className={cn("border-t border-psp-divider px-3.5 py-3", collapsed && "px-2")}>
          <Link
            href="/workspaces"
            onClick={onNavigate}
            onMouseEnter={showTip("Switch workspace")}
            onMouseLeave={hideTip}
            onFocus={showTip("Switch workspace")}
            onBlur={hideTip}
            className={cn(
              "flex min-h-10 items-center gap-3 rounded-[10px] px-3 py-2 text-[14px] font-semibold text-psp-ink-soft hover:bg-accent focus-visible:outline-2 focus-visible:outline-primary",
              collapsed && "justify-center px-2"
            )}
          >
            <ArrowLeftRight aria-hidden="true" size={18} className="shrink-0 text-psp-faint" />
            <span className={collapsed ? "sr-only" : "flex-1"}>Switch workspace</span>
          </Link>
        </div>
      )}
    </div>
  );
}
