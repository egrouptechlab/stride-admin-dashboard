"use client";
import type { Workspace } from "./workspaces";

const KEY = "psp:last-workspace";

/**
 * The workspace to offer as "Continue in …": the last one used in this browser, only while the
 * user can still open it (roles change). A per-browser convenience; nothing depends on it.
 */
export function continueTarget(
  lastId: string | null,
  open: readonly Workspace[]
): Workspace | undefined {
  return lastId ? open.find((workspace) => workspace.id === lastId) : undefined;
}

/** The last workspace id saved in this browser, or null where storage is unavailable. */
export function readLastWorkspace(): string | null {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function saveLastWorkspace(id: string): void {
  try {
    window.localStorage.setItem(KEY, id);
  } catch {
    // Private windows and blocked storage just don't remember.
  }
}
