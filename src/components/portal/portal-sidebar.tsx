"use client";
import { useState, type FocusEvent, type MouseEvent } from "react";
import Image from "next/image";
import Link from "next/link";
// Imported, so the URL carries a hash of the file and a new logo is never served from cache.
import logo from "../../../public/onwards-logo.png";
import type { EffectiveGrant } from "@/lib/auth/permissions";
import { cn } from "@/lib/utils";
import { ArrowLeftRight } from "lucide-react";
import {
  navigationContext,
  navigationFor,
  type NavigationItem,
  type NavigationStatus,
} from "./navigation";

export interface PortalSidebarProps {
  grants: readonly EffectiveGrant[];
  pathname: string;
  collapsed?: boolean;
  availableRoutes?: readonly string[];
  /** Waiting-work counts for badges and the reporting-window card. */
  status?: NavigationStatus;
  /** Reference date for the reporting window; defaults to now (tests pin it). */
  today?: Date;
  onNavigate?: () => void;
}

/** The current quarter and its last day, e.g. `{ quarter: "Q3", deadline: "30 Sep" }`. */
function reportingWindow(today: Date) {
  const quarter = Math.floor(today.getMonth() / 3) + 1;
  const lastDay = new Date(today.getFullYear(), quarter * 3, 0);
  // Fixed names: some ICU builds abbreviate September as "Sept".
  const month = ["Mar", "Jun", "Sep", "Dec"][quarter - 1];
  return { quarter: `Q${quarter}`, deadline: `${lastDay.getDate()} ${month}` };
}

export function PortalSidebar({
  grants,
  pathname,
  collapsed = false,
  availableRoutes,
  status,
  today = new Date(),
  onNavigate,
}: PortalSidebarProps) {
  const context = navigationContext(pathname);
  const groups = navigationFor(context, grants, availableRoutes);
  const pillar = context.kind === "pillar" ? context.pillar : undefined;
  // The deepest link the current page sits under is the active one, so a pillar's
  // dashboard (`/pillars/vawg`) is not also lit on its sub-pages (`/pillars/vawg/cases`).
  const activeHref = groups
    .flatMap((group) => group.items.flatMap((item) => [item, ...(item.children ?? [])]))
    .map((item) => item.href)
    .filter((href) => pathname === href || pathname.startsWith(href + "/"))
    .sort((a, b) => b.length - a.length)[0];
  const isOpen = (item: NavigationItem) =>
    item.href === activeHref || Boolean(item.children?.some((child) => child.href === activeHref));
  const showsCalendar = groups.some((group) =>
    group.items.some((item) => item.href === "/reporting")
  );
  const window = reportingWindow(today);
  const overdue = status?.overdueReports ?? 0;
  // When collapsed, each icon names itself in a tooltip beside it, on hover or keyboard focus.
  // It is fixed-positioned so the scrolling navigation does not clip it.
  const [tip, setTip] = useState<{ label: string; top: number; left: number } | null>(null);
  const showTip = (label: string) => (event: MouseEvent<HTMLElement> | FocusEvent<HTMLElement>) => {
    if (!collapsed) return;
    const box = event.currentTarget.getBoundingClientRect();
    setTip({ label, top: box.top + box.height / 2, left: box.right + 10 });
  };
  const hideTip = () => setTip(null);

  const renderLink = (item: NavigationItem, active: boolean, nested = false) => {
    const waiting = item.badge ? (status?.[item.badge] ?? 0) : 0;
    const tipLabel = waiting ? `${item.label} · ${waiting} waiting` : item.label;
    return (
      <Link
        href={item.href}
        onMouseEnter={showTip(tipLabel)}
        onMouseLeave={hideTip}
        onFocus={showTip(tipLabel)}
        onBlur={hideTip}
        aria-label={waiting ? `${item.label}, ${waiting} waiting` : undefined}
        onClick={onNavigate}
        aria-current={active ? "page" : undefined}
        className={cn(
          "relative flex items-center gap-3 rounded-[10px] px-3 font-semibold text-psp-ink-soft hover:bg-accent focus-visible:outline-2 focus-visible:outline-primary",
          nested ? "min-h-8 py-1.5 text-[13.5px]" : "min-h-10 py-2 text-[14.5px]",
          active && "bg-psp-brand-soft text-primary",
          collapsed && "justify-center px-2"
        )}
        style={active && pillar ? { backgroundColor: pillar.tint, color: pillar.color } : undefined}
      >
        {!nested && (
          <item.icon
            aria-hidden="true"
            size={20}
            className="shrink-0"
            style={{ color: item.color ?? (active ? undefined : "var(--psp-faint)") }}
          />
        )}
        <span className={collapsed ? "sr-only" : "flex-1 whitespace-nowrap"}>{item.label}</span>
        {waiting > 0 &&
          (collapsed ? (
            <span
              aria-hidden="true"
              className="absolute right-3 top-1.5 size-[7px] rounded-full bg-psp-accent"
            />
          ) : (
            <span className="rounded-full bg-psp-warning-soft px-2 py-0.5 text-[11px] font-bold text-psp-warning">
              {waiting}
            </span>
          ))}
      </Link>
    );
  };

  return (
    <div className="flex h-full flex-col bg-white">
      <div
        className={cn(
          "mb-1.5 flex items-center justify-center border-b border-psp-line bg-psp-surface",
          collapsed ? "px-0 py-2.5" : "px-5 py-2.5"
        )}
      >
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
      {pillar && (
        <div
          className={cn(
            "mx-3.5 mb-2 flex items-center gap-3 rounded-xl border p-2.5",
            collapsed && "mx-2 justify-center p-2"
          )}
          style={{ backgroundColor: pillar.tint, borderColor: pillar.color + "33" }}
        >
          <span
            aria-hidden="true"
            className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-white"
            style={{ color: pillar.color }}
          >
            <pillar.icon size={19} />
          </span>
          <div className={collapsed ? "sr-only" : "min-w-0 flex-1"}>
            <p
              className="font-heading text-[17px] font-bold leading-tight"
              style={{ color: pillar.color }}
            >
              {pillar.name}
            </p>
            <p className="truncate text-xs text-psp-ink-soft">{pillar.fullName}</p>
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
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const open = isOpen(item);
                const children = !collapsed && open ? item.children : undefined;
                return (
                  <li key={item.href}>
                    {renderLink(
                      item,
                      // An open sub-page is the one lit; collapsed, its parent stands in for it.
                      (!item.children && item.href === activeHref) || (open && collapsed)
                    )}
                    {children && (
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
          <p className="px-3 text-sm text-muted-foreground">No accessible pages.</p>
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
      {showsCalendar && !collapsed && (
        <div className="mx-4 mb-3 mt-auto flex flex-col gap-1.5 rounded-[14px] bg-psp-warning-soft p-[18px]">
          <p className="font-heading text-lg font-bold text-psp-brand-strong">
            {window.quarter} reporting window
          </p>
          <p className="text-[13px] leading-snug text-psp-ink-soft">
            {overdue} donor report{overdue === 1 ? "" : "s"} overdue. Submit before{" "}
            {window.deadline} to stay compliant.
          </p>
          <Link
            href="/reporting"
            onClick={onNavigate}
            className="mt-1.5 self-start rounded-lg bg-primary px-3.5 py-2 text-[13px] font-semibold text-white hover:bg-psp-brand-strong"
          >
            Review calendar
          </Link>
        </div>
      )}
      <div className={cn("border-t border-psp-divider px-3.5 py-3", collapsed && "px-2")}>
        <Link
          href="/pillars"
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
    </div>
  );
}
