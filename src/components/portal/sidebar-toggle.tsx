"use client";
import { useSyncExternalStore } from "react";
import { ChevronsLeft, ChevronsRight } from "lucide-react";
import { SIDEBAR_SHORTCUT_LABEL } from "./sidebar-shortcut";

/** The platform never changes while the page is open, so there is nothing to subscribe to. */
const noSubscription = () => () => {};

/**
 * Collapses or expands the sidebar: a round button on the sidebar's right border, centred on the
 * header's height (32px down a 64px band), so it lines up with the logo and the page title.
 * Its tooltip names it and its shortcut.
 */
export function SidebarToggle({
  collapsed,
  onToggle,
}: {
  collapsed: boolean;
  onToggle: () => void;
}) {
  // Ctrl+B on the server; the browser's own name for it once hydrated (⌘B on a Mac).
  const shortcut = useSyncExternalStore(
    noSubscription,
    () => SIDEBAR_SHORTCUT_LABEL(navigator.platform),
    () => "Ctrl+B"
  );
  const label = collapsed ? "Expand sidebar" : "Collapse sidebar";
  const Icon = collapsed ? ChevronsRight : ChevronsLeft;
  return (
    <span className="group/toggle absolute top-8 -right-3.5 z-40 -translate-y-1/2">
      <button
        type="button"
        aria-label={label}
        aria-describedby="sidebar-toggle-tip"
        aria-keyshortcuts="Control+B Meta+B"
        onClick={onToggle}
        className="flex size-7 items-center justify-center rounded-full border border-psp-line-strong bg-white text-psp-body shadow-md transition-colors hover:border-psp-signal hover:bg-psp-signal hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        <Icon size={16} aria-hidden="true" />
      </button>
      <span
        id="sidebar-toggle-tip"
        role="tooltip"
        className="pointer-events-none absolute top-1/2 left-full z-50 ml-2 -translate-y-1/2 whitespace-nowrap rounded-md bg-psp-ink px-2.5 py-1.5 text-note font-semibold text-white opacity-0 shadow-lg transition-opacity group-hover/toggle:opacity-100 group-has-[:focus-visible]/toggle:opacity-100"
      >
        {label}
        <span className="ml-2 font-normal text-white/75">{shortcut}</span>
      </span>
    </span>
  );
}
