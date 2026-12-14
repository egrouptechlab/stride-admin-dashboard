/**
 * Ctrl+B (⌘B on a Mac) collapses or expands the sidebar, the shortcut most apps use for it. It is
 * ignored while the user is typing in a field, where the keys belong to the field.
 */
export function isSidebarShortcut(event: KeyboardEvent): boolean {
  if (event.key?.toLowerCase() !== "b" || event.shiftKey || event.altKey) return false;
  if (!(event.ctrlKey || event.metaKey)) return false;
  const target = event.target as HTMLElement | null;
  return !target?.closest?.("input, textarea, select, [contenteditable]");
}

/** The shortcut as the user's keyboard names it, for the button's tooltip. */
export const SIDEBAR_SHORTCUT_LABEL = (platform: string) =>
  /mac|iphone|ipad/i.test(platform) ? "⌘B" : "Ctrl+B";
