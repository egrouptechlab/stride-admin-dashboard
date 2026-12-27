"use client";
import { useSyncExternalStore } from "react";
import { Columns3 } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { DataColumn } from "./data-table";

const storageKey = (table: string) => `psp:columns:${table}`;

/** The column's name for the menu: its header when that is text, its id otherwise. */
const nameOf = <T,>(column: DataColumn<T>) =>
  typeof column.header === "string" ? column.header : column.id;

const CHANGED = "psp:columns-changed";

/** Re-reads on a change here or in another tab. */
function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** The stored text (a string, so React compares snapshots by value). */
function read(table: string): string | null {
  try {
    return window.localStorage.getItem(storageKey(table));
  } catch {
    return null;
  }
}

function parse(text: string | null): readonly string[] | null {
  if (!text) return null;
  try {
    const value: unknown = JSON.parse(text);
    return Array.isArray(value)
      ? value.filter((item): item is string => typeof item === "string")
      : null;
  } catch {
    return null;
  }
}

/** Which columns start shown: all but the `optional` ones. */
const defaults = <T,>(columns: readonly DataColumn<T>[]) =>
  columns.filter((column) => !column.optional).map((column) => column.id);

/**
 * Which of a wide table's columns are on screen, and the toolbar's "Columns" menu to change them.
 * Columns marked `optional` start hidden; pinned columns always show. The choice is remembered in
 * this browser per table (`table` names it), and "Reset" goes back to the defaults.
 */
export function useColumnChoice<T>(table: string, columns: readonly DataColumn<T>[]) {
  // The saved choice, read from this browser's storage; the server renders the defaults.
  const saved = useSyncExternalStore(
    subscribe,
    () => read(table),
    () => null
  );
  const shown = parse(saved);

  const ids = shown ?? defaults(columns);
  const visible = columns.filter((column) => column.pinned || ids.includes(column.id));
  const choosable = columns.filter((column) => !column.pinned);

  const save = (next: readonly string[] | null) => {
    try {
      if (next) window.localStorage.setItem(storageKey(table), JSON.stringify(next));
      else window.localStorage.removeItem(storageKey(table));
    } catch {
      // A blocked store: the choice can't be kept.
    }
    window.dispatchEvent(new Event(CHANGED));
  };
  const toggle = (id: string, on: boolean) => {
    const next = on ? [...ids, id] : ids.filter((item) => item !== id);
    // Keep at least one column besides the pinned ones.
    if (!next.some((item) => choosable.some((column) => column.id === item))) return;
    save(next);
  };

  const menu =
    choosable.length > 1 ? (
      <DropdownMenu>
        <DropdownMenuTrigger className="inline-flex h-11 items-center gap-2 rounded-[10px] border border-psp-field-line bg-white px-3.5 text-body font-medium text-psp-ink-soft hover:bg-psp-surface focus-visible:outline-2 focus-visible:outline-primary">
          <Columns3 size={16} aria-hidden="true" />
          Columns
          <span className="figures text-caption text-psp-muted">
            {visible.length}/{columns.length}
          </span>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="max-h-96 min-w-56 overflow-y-auto rounded-xl border border-psp-paper-line p-1.5 ring-0"
        >
          <DropdownMenuGroup>
            <DropdownMenuLabel className="px-2.5 text-caption text-psp-muted">
              Show columns
            </DropdownMenuLabel>
            {choosable.map((column) => (
              <DropdownMenuCheckboxItem
                key={column.id}
                checked={ids.includes(column.id)}
                onCheckedChange={(on) => toggle(column.id, on)}
                closeOnClick={false}
                className="min-h-9 pointer-coarse:min-h-11 rounded-lg px-2.5 text-note text-psp-ink-soft"
              >
                {nameOf(column)}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuGroup>
          <DropdownMenuSeparator className="bg-psp-divider" />
          <DropdownMenuItem
            onClick={() => save(null)}
            className="min-h-9 pointer-coarse:min-h-11 rounded-lg px-2.5 text-note font-medium text-primary"
          >
            Reset to default
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    ) : null;

  return { visible, menu };
}
