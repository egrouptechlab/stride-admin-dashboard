"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Briefcase,
  Eye,
  Landmark,
  Lock,
  MoreHorizontal,
  Pencil,
  PlusCircle,
  Search,
  Settings2,
  ShieldCheck,
  Store,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { FilterSelect } from "@/components/data-table/list-toolbar";
import { FormBanner } from "@/components/ui/form-banner";
import { StatusBadge } from "@/components/ui/status-badge";
import { MERCHANT_PERMISSION_AREAS, PERMISSION_AREAS, PERMISSION_NAMES } from "@/lib/auth/catalog";
import type { RoleOption } from "@/features/staff/model";
import { grantRolePermissionAction, revokeRolePermissionAction } from "../actions";
import { RoleFormDialog } from "./role-form-dialog";

/** A permission code's readable name; codes the portal doesn't know show as they are. */
const permissionName = (code: string) => (PERMISSION_NAMES as Record<string, string>)[code] ?? code;

/**
 * A small icon per permission area heading, tinted so each area is also distinguishable by colour
 * while scanning a long list, not just by its label. Colours are drawn from tokens the app already
 * uses for exactly this — categorical distinction (the chart series palette) or an area with its
 * own established identity elsewhere (the merchant workspace colour) — never from the
 * success/danger tokens the Granted/Not-granted state itself uses, so the two meanings never mix.
 * "Other permissions" stays uncoloured: a catch-all has no identity of its own.
 */
const AREA_ICONS: Record<string, { icon: LucideIcon; color: string }> = {
  Views: { icon: Eye, color: "text-psp-series-blue" },
  "Business operations": { icon: Briefcase, color: "text-psp-series-teal" },
  Operations: { icon: Settings2, color: "text-psp-series-orange" },
  "Finance operations": { icon: Landmark, color: "text-psp-series-amber" },
  Administration: { icon: ShieldCheck, color: "text-psp-series-violet" },
  "Merchant portal": { icon: Store, color: "text-psp-workspace-merchant" },
  "Other permissions": { icon: MoreHorizontal, color: "text-psp-muted" },
};

const GRANT_FILTERS = [
  { value: "", label: "All" },
  { value: "granted", label: "Granted" },
  { value: "not-granted", label: "Not granted" },
];

export interface RolePermissionEditorProps {
  /**
   * The identity-service role catalogue. Every role is listed; only unlocked `STAFF`-audience
   * roles are editable, the rest (locked and `MERCHANT` roles) show read-only.
   */
  roles: RoleOption[];
  /**
   * Called when a permission's toggle is clicked, after the toggle is added to (or taken out of)
   * the editor's draft. A toggle saves nothing by itself: the draft is saved or discarded from the
   * editor's own "Review & save" bar.
   */
  onToggle?: (roleCode: string, permissionCode: string) => void;
}

/** Whether a role is shown without controls: built-in (locked) roles, and every merchant role. */
const isReadOnly = (role: RoleOption) => role.locked || role.audience !== "STAFF";

/** A toggle switch for one permission; omitted for a read-only (locked or merchant) role. */
function PermissionSwitch({
  granted,
  label,
  onClick,
}: {
  granted: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={granted}
      aria-label={label}
      onClick={onClick}
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
        // The same green StatusBadge uses for a locked role's "Granted" pill, so granted reads
        // the same whether the role is editable or read-only.
        granted ? "bg-psp-success" : "bg-psp-line-strong"
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "inline-block size-4 translate-x-1 rounded-full bg-white shadow transition-transform",
          granted && "translate-x-6"
        )}
      />
    </button>
  );
}

/**
 * The areas a role's permissions show under: the back-office areas for a STAFF role, the merchant
 * portal's for a MERCHANT one. Any permission the role holds outside them (a code the portal
 * doesn't know) shows under "Other permissions", so nothing it grants is hidden — or, on an
 * editable role, beyond revoking.
 */
function areasFor(role: RoleOption): { label: string; permissions: readonly string[] }[] {
  const areas = role.audience === "STAFF" ? PERMISSION_AREAS : MERCHANT_PERMISSION_AREAS;
  const known = new Set<string>(areas.flatMap((area) => area.permissions));
  const other = role.permissions.filter((code) => !known.has(code));
  return other.length > 0 ? [...areas, { label: "Other permissions", permissions: other }] : areas;
}

/** Whether a role or permission's text matches a search term. */
const matches = (term: string, ...values: string[]) =>
  !term || values.some((value) => value.toLowerCase().includes(term));

/**
 * Groups items two at a time, in order (the last group may hold just one): how a two-column
 * permission list is striped by visual row rather than by grid cell, so the band runs under both
 * columns of one row instead of checkering individual cells.
 */
function pairs<T>(items: readonly T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += 2) out.push(items.slice(i, i + 2));
  return out;
}

/**
 * The unsaved draft: per role, each toggled permission's intended state once saved (true to
 * grant, false to revoke). The target is fixed when toggled, never recomputed from the role's
 * current permissions, so a refresh that lands mid-draft can't silently flip a grant into a revoke.
 */
type Draft = Record<string, Map<string, boolean>>;

/**
 * Drops what a draft no longer needs against the latest roles: entries already in their target
 * state (saved, or changed by someone else) and roles that are gone or no longer editable.
 * Returns the same draft when nothing changed.
 */
function pruneDraft(draft: Draft, roles: RoleOption[]): Draft {
  let changed = false;
  const next: Draft = {};
  for (const [roleCode, targets] of Object.entries(draft)) {
    const role = roles.find((r) => r.code === roleCode);
    const kept = new Map(
      role && !isReadOnly(role)
        ? [...targets].filter(([code, grant]) => grant !== role.permissions.includes(code))
        : []
    );
    if (kept.size !== targets.size) changed = true;
    if (kept.size > 0) next[roleCode] = kept;
    else changed = true;
  }
  return changed ? next : draft;
}

/** One unsaved grant or revoke, derived from {@link RolePermissionEditor}'s draft. */
interface PendingChange {
  roleCode: string;
  roleName: string;
  permissionCode: string;
  /** The target state once saved: true to grant, false to revoke. */
  grant: boolean;
}

/** Keys a pending change (and its save outcome) by role + permission. */
const changeKey = (roleCode: string, permissionCode: string) => `${roleCode}:${permissionCode}`;

/** A generic message for a save that threw rather than resolving with a result. */
const SAVE_FAILED = "Could not save this change. Please try again.";
const LEAVE_WITH_DRAFT = "You have unsaved permission changes. Leave this page and discard them?";

/**
 * The in-app link a click would follow away from this page, if any: a same-origin `<a href>`
 * clicked plainly (no modifier key, no new tab or download), going somewhere other than here.
 */
function leavingLink(event: MouseEvent): HTMLAnchorElement | null {
  if (event.defaultPrevented || event.button !== 0) return null;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
  const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
  if (!(anchor instanceof HTMLAnchorElement)) return null;
  if (anchor.hasAttribute("download")) return null;
  if (anchor.target && anchor.target !== "_self") return null;
  const url = new URL(anchor.href, window.location.href);
  if (url.origin !== window.location.origin) return null;
  // A link to this same page (or just a fragment of it) doesn't leave the editor.
  if (url.pathname === window.location.pathname && url.search === window.location.search)
    return null;
  return anchor;
}

/** One row in the role list: its name, lock state, code and permission count. */
function RoleListItem({
  role,
  active,
  onSelect,
}: {
  role: RoleOption;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        aria-pressed={active}
        onClick={onSelect}
        className={cn(
          "flex w-full items-start justify-between gap-2 rounded-[10px] px-3 py-2.5 text-left",
          active
            ? "bg-psp-pastel-sky font-semibold text-psp-accent-strong"
            : "text-psp-body hover:bg-psp-surface hover:text-psp-ink"
        )}
      >
        <span className="flex min-w-0 flex-col">
          <span className="flex items-center gap-1.5 truncate">
            {role.name}
            {isReadOnly(role) && (
              <>
                <Lock size={13} aria-hidden="true" className="shrink-0 text-psp-muted" />
                <span className="sr-only">
                  {role.audience === "STAFF" ? "(built-in, locked)" : "(merchant role, read-only)"}
                </span>
              </>
            )}
          </span>
          <span className="truncate font-mono text-note text-psp-muted">{role.code}</span>
        </span>
        <span
          className="shrink-0 text-note tabular-nums text-psp-faint"
          title={`${role.permissions.length} permission${role.permissions.length === 1 ? "" : "s"} granted`}
        >
          {role.permissions.length}
          <span className="sr-only"> permissions</span>
        </span>
      </button>
    </li>
  );
}

/**
 * The two-pane role & permission editor: a searchable list of every role on the left, and the
 * selected role's permissions — grouped into the platform's areas — on the right. An unlocked
 * STAFF role gets a toggle per permission; a locked (built-in) role or a MERCHANT role shows
 * read-only. Toggles build a draft, listed in a "Review & save" bar: saving sends one grant or
 * revoke per change, one after another, and reports each one's outcome; discarding drops the
 * draft. While a draft is pending, closing the tab or following an in-app link asks first.
 */
export function RolePermissionEditor({ roles, onToggle }: RolePermissionEditorProps) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [permissionSearch, setPermissionSearch] = useState("");
  const [grantFilter, setGrantFilter] = useState("");
  // Local, unsaved toggles (see Draft), keyed by role code so switching roles doesn't lose
  // in-progress changes.
  const [draft, setDraft] = useState<Draft>({});
  // Messages from the last save attempt, for pending changes that failed; keyed by changeKey().
  // A change that saved is cleared from both this and `draft`; one that failed stays in both.
  const [saveErrors, setSaveErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  // Edit stores the role's code, not the row itself, so a stale-edit refresh (`router.refresh()`)
  // feeds the dialog the latest version for a retry, rather than a freeze of what it had.
  const [dialog, setDialog] = useState<{ mode: "create" } | { mode: "edit"; code: string } | null>(
    null
  );
  const dialogRole =
    dialog?.mode === "edit" ? roles.find((r) => r.code === dialog.code) : undefined;

  // Fresh roles (a `router.refresh()`) settle the draft against them: whatever already took
  // effect leaves the pending list. Adjusted while rendering, React's pattern for state derived
  // from a changed prop.
  const [settledRoles, setSettledRoles] = useState(roles);
  if (settledRoles !== roles) {
    setSettledRoles(roles);
    setDraft((prev) => pruneDraft(prev, roles));
  }
  // An edit dialog whose role went away (deleted or renamed by someone else), became read-only
  // or lost its version stamp closes, rather than quietly becoming a "New role" form.
  if (dialog?.mode === "edit" && (!dialogRole || isReadOnly(dialogRole) || !dialogRole.updatedAt)) {
    setDialog(null);
  }

  const term = search.trim().toLowerCase();
  const shown = roles.filter((role) => matches(term, role.name, role.code));
  // Editable roles first (what an admin is here to change), locked ones grouped below, so the
  // list doesn't read as a single undifferentiated pile of system and custom roles.
  const editableShown = shown.filter((role) => !isReadOnly(role));
  const lockedShown = shown.filter((role) => isReadOnly(role));

  // With nothing picked yet, land on the first editable role rather than whichever sorts first —
  // otherwise the page can open on a locked role and look read-only everywhere.
  const selected =
    roles.find((role) => role.code === selectedCode) ??
    shown.find((role) => !isReadOnly(role)) ??
    shown[0] ??
    null;
  const readOnly = selected ? isReadOnly(selected) : true;

  const isGranted = (role: RoleOption, code: string) =>
    draft[role.code]?.get(code) ?? role.permissions.includes(code);

  // Every unsaved toggle across every role touched since the last save or discard — not just the
  // selected role, since an admin can switch roles mid-edit without losing earlier changes. An
  // entry already matching the role's current permissions has nothing left to save.
  const pendingChanges = useMemo<PendingChange[]>(() => {
    const changes: PendingChange[] = [];
    for (const role of roles) {
      const targets = draft[role.code];
      if (!targets || isReadOnly(role)) continue;
      for (const [code, grant] of targets) {
        if (grant === role.permissions.includes(code)) continue;
        changes.push({ roleCode: role.code, roleName: role.name, permissionCode: code, grant });
      }
    }
    return changes;
  }, [draft, roles]);
  const hasPending = pendingChanges.length > 0;

  // While a draft is pending, warns before the tab closes or reloads, and asks before an in-app
  // link (the sidebar's `<Link>`s) navigates away. The click is caught on `document` in the
  // capture phase, before it reaches any link's own handler. Scoped to this component: there's no
  // app-wide "unsaved changes" guard to extend here.
  useEffect(() => {
    if (!hasPending) return;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const click = (event: MouseEvent) => {
      if (!leavingLink(event) || window.confirm(LEAVE_WITH_DRAFT)) return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", click, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", click, true);
    };
  }, [hasPending]);

  const toggle = (role: RoleOption, code: string) => {
    if (isReadOnly(role)) return;
    // The target is fixed now, from what the admin sees now; toggling back to the role's
    // current state takes the entry out of the draft.
    const target = !isGranted(role, code);
    setDraft((prev) => {
      const targets = new Map(prev[role.code]);
      if (target === role.permissions.includes(code)) targets.delete(code);
      else targets.set(code, target);
      const next = { ...prev };
      if (targets.size > 0) next[role.code] = targets;
      else delete next[role.code];
      return next;
    });
    // A new toggle makes an earlier "saved" notice out of date.
    setNotice("");
    // Re-toggling clears any earlier failure shown for this permission, win or lose.
    setSaveErrors((prev) => {
      const key = changeKey(role.code, code);
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    onToggle?.(role.code, code);
  };

  const handleDiscard = () => {
    setDraft({});
    setSaveErrors({});
  };

  const handleSave = async () => {
    if (!hasPending || saving) return;
    setSaving(true);
    setNotice("");
    // One change at a time, never in parallel: two simultaneous revokes of `backoffice.role.manage`
    // could both pass identity's "last holder" check; in sequence, the second sees the first.
    const outcomes: { change: PendingChange; success: boolean; message: string }[] = [];
    for (const change of pendingChanges) {
      const action = change.grant ? grantRolePermissionAction : revokeRolePermissionAction;
      try {
        const result = await action({
          code: change.roleCode,
          permissionCode: change.permissionCode,
        });
        outcomes.push({ change, success: result.success, message: result.message });
      } catch {
        outcomes.push({ change, success: false, message: SAVE_FAILED });
      }
    }
    setSaving(false);
    // Clear the saved changes from the draft; a failed one stays pending so it can be retried or
    // discarded on its own, never silently dropped alongside the ones that worked.
    setDraft((prev) => {
      const next: Draft = {};
      for (const [roleCode, targets] of Object.entries(prev)) next[roleCode] = new Map(targets);
      for (const outcome of outcomes) {
        if (outcome.success) next[outcome.change.roleCode]?.delete(outcome.change.permissionCode);
      }
      for (const roleCode of Object.keys(next)) {
        if (next[roleCode].size === 0) delete next[roleCode];
      }
      return next;
    });
    setSaveErrors((prev) => {
      const next = { ...prev };
      for (const outcome of outcomes) {
        const key = changeKey(outcome.change.roleCode, outcome.change.permissionCode);
        if (outcome.success) delete next[key];
        else next[key] = outcome.message;
      }
      return next;
    });
    if (outcomes.every((outcome) => outcome.success)) {
      setNotice(outcomes.length === 1 ? "Permission saved" : "Permissions saved");
    }
    if (outcomes.some((outcome) => outcome.success)) router.refresh();
  };

  const permTerm = permissionSearch.trim().toLowerCase();

  return (
    <div className="flex flex-col gap-4">
      {notice && <FormBanner tone="success">{notice}</FormBanner>}
      {hasPending && (
        <div
          role="region"
          aria-label="Review & save"
          // Sticky to the top, not the bottom: this bar sits at the very start of the page, above
          // a permission grid that can run well past one screen, so a `top` stick is what keeps it
          // in view while scrolling down through it — `bottom` only ever catches an element on its
          // way out through the bottom edge, which an element this high up never does.
          className="sticky top-4 z-20 flex flex-col gap-3 rounded-xl border border-psp-brand-line bg-psp-pastel-sky/95 p-4 shadow-[0_14px_32px_-10px_rgba(20,26,58,.35)] backdrop-blur-sm"
        >
          <h4 className="font-heading text-body font-bold text-psp-ink">Review & save</h4>
          <ul className="flex flex-col gap-1.5">
            {pendingChanges.map((change) => {
              const key = changeKey(change.roleCode, change.permissionCode);
              const failure = saveErrors[key];
              return (
                <li key={key} className="flex flex-col gap-0.5 text-body text-psp-body">
                  <span>
                    {change.roleName}: {change.grant ? "Grant" : "Revoke"}{" "}
                    {permissionName(change.permissionCode)}
                  </span>
                  {failure && (
                    <span role="alert" className="text-note text-psp-danger">
                      {failure}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={handleDiscard} disabled={saving}>
              Discard
            </Button>
            <Button type="button" onClick={() => void handleSave()} disabled={saving}>
              {saving ? "Saving…" : "Save changes"}
            </Button>
          </div>
        </div>
      )}
      <div className="flex flex-col gap-5 lg:flex-row">
        <aside className="flex w-full flex-col gap-3 lg:w-80 lg:shrink-0">
          <label className="flex h-11 items-center gap-2 rounded-[10px] border border-psp-field-line bg-white px-3.5 focus-within:border-primary focus-within:outline-2 focus-within:outline-psp-brand-line">
            <span className="sr-only">Search roles</span>
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Role name or code"
              className="min-w-0 flex-1 bg-transparent text-body outline-none placeholder:text-psp-faint"
            />
            <Search size={18} aria-hidden="true" className="shrink-0 text-psp-faint" />
          </label>
          <ul className="flex flex-col gap-1 overflow-hidden rounded-xl border border-psp-line surface-card p-1.5">
            {shown.length === 0 ? (
              <li className="px-3.5 py-3 text-note text-psp-muted">No roles match this search.</li>
            ) : (
              <>
                {editableShown.length > 0 && (
                  <li className="px-3 pb-1 pt-1.5 text-note font-semibold uppercase tracking-wide text-psp-muted">
                    Editable roles
                  </li>
                )}
                {editableShown.map((role) => (
                  <RoleListItem
                    key={role.code}
                    role={role}
                    active={role.code === selected?.code}
                    onSelect={() => setSelectedCode(role.code)}
                  />
                ))}
                {lockedShown.length > 0 && (
                  <li
                    className={cn(
                      "px-3 pb-1 pt-1.5 text-note font-semibold uppercase tracking-wide text-psp-muted",
                      editableShown.length > 0 && "mt-2 border-t border-psp-line pt-3"
                    )}
                  >
                    Locked roles
                  </li>
                )}
                {lockedShown.map((role) => (
                  <RoleListItem
                    key={role.code}
                    role={role}
                    active={role.code === selected?.code}
                    onSelect={() => setSelectedCode(role.code)}
                  />
                ))}
              </>
            )}
          </ul>
          <button
            type="button"
            onClick={() => setDialog({ mode: "create" })}
            className="flex h-11 items-center justify-center gap-2 rounded-[10px] border border-dashed border-psp-field-line text-body font-medium text-psp-ink-soft hover:border-primary hover:text-primary"
          >
            <PlusCircle size={16} aria-hidden="true" />
            New role
          </button>
        </aside>

        <section className="min-w-0 flex-1 overflow-hidden rounded-xl border border-psp-line surface-card">
          {!selected ? (
            <p className="px-5 py-6 text-body text-psp-muted">
              Choose a role to see its permissions.
            </p>
          ) : (
            <div className="flex flex-col gap-4 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <h3 className="flex items-center gap-2 font-heading text-figure font-bold text-psp-ink">
                    {selected.name}
                    {selected.audience !== "STAFF" ? (
                      <StatusBadge tone="neutral">
                        <Lock size={12} aria-hidden="true" className="shrink-0" />
                        Merchant
                      </StatusBadge>
                    ) : (
                      selected.locked && (
                        <StatusBadge tone="neutral">
                          <Lock size={12} aria-hidden="true" className="shrink-0" />
                          Locked
                        </StatusBadge>
                      )
                    )}
                  </h3>
                  <span className="font-mono text-note text-psp-muted">{selected.code}</span>
                  {selected.description && (
                    <p className="max-w-prose text-body text-psp-body">{selected.description}</p>
                  )}
                </div>
                {!readOnly && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    // Without a version stamp an edit can't be sent back (identity refuses it).
                    disabled={!selected.updatedAt}
                    onClick={() => setDialog({ mode: "edit", code: selected.code })}
                  >
                    <Pencil size={14} aria-hidden="true" />
                    Edit role
                  </Button>
                )}
              </div>
              {readOnly && (
                <p className="rounded-[10px] bg-psp-neutral-soft px-3.5 py-2.5 text-note text-psp-body">
                  {selected.audience === "STAFF"
                    ? "This is a built-in role. Its permissions can't be edited here."
                    : "This is a merchant role. Its permissions can't be edited here."}
                </p>
              )}
              {!readOnly && !selected.updatedAt && (
                <p className="text-note text-psp-muted">
                  identity-service sent no version for this role, so its details can&apos;t be
                  edited here. Its permissions still can.
                </p>
              )}
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex h-10 min-w-52 flex-1 items-center gap-2 rounded-[10px] border border-psp-field-line bg-white px-3 focus-within:border-primary focus-within:outline-2 focus-within:outline-psp-brand-line">
                  <span className="sr-only">Search permissions</span>
                  <input
                    type="search"
                    value={permissionSearch}
                    onChange={(event) => setPermissionSearch(event.target.value)}
                    placeholder="Permission name or code"
                    className="min-w-0 flex-1 bg-transparent text-body outline-none placeholder:text-psp-faint"
                  />
                  <Search size={16} aria-hidden="true" className="shrink-0 text-psp-faint" />
                </label>
                <FilterSelect label="Grant state" value={grantFilter} onChange={setGrantFilter}>
                  {GRANT_FILTERS.map((filter) => (
                    <option key={filter.value} value={filter.value}>
                      {filter.label}
                    </option>
                  ))}
                </FilterSelect>
              </div>
              <div className="flex flex-col gap-5">
                {areasFor(selected).map((area) => {
                  const codes = area.permissions.filter((code) => {
                    const granted = isGranted(selected, code);
                    if (grantFilter === "granted" && !granted) return false;
                    if (grantFilter === "not-granted" && granted) return false;
                    return matches(permTerm, permissionName(code), code);
                  });
                  if (codes.length === 0) return null;
                  const areaIcon = AREA_ICONS[area.label];
                  return (
                    <div key={area.label} className="flex flex-col gap-2">
                      <h4 className="flex items-center gap-1.5 text-note font-semibold uppercase tracking-wide text-psp-muted">
                        {areaIcon && (
                          <areaIcon.icon
                            size={13}
                            aria-hidden="true"
                            className={cn("shrink-0", areaIcon.color)}
                          />
                        )}
                        {area.label}
                      </h4>
                      <ul className="flex flex-col gap-1">
                        {pairs(codes).map((row, rowIndex) => (
                          <li
                            key={row[0]}
                            className={cn(
                              "grid gap-x-6 gap-y-2.5 rounded-[10px] py-0.5 sm:grid-cols-2",
                              rowIndex % 2 === 1 && "bg-psp-neutral-soft/60"
                            )}
                          >
                            {row.map((code) => {
                              const granted = isGranted(selected, code);
                              const name = permissionName(code);
                              return (
                                <div
                                  key={code}
                                  className="flex items-center justify-between gap-3 rounded-[10px] px-3 py-1.5 hover:bg-psp-surface"
                                >
                                  <span className="flex min-w-0 flex-col">
                                    <span className="truncate text-body text-psp-ink">{name}</span>
                                    <span className="truncate font-mono text-note text-psp-muted">
                                      {code}
                                    </span>
                                  </span>
                                  {readOnly ? (
                                    <StatusBadge tone={granted ? "success" : "neutral"}>
                                      {granted ? "Granted" : "Not granted"}
                                    </StatusBadge>
                                  ) : (
                                    <PermissionSwitch
                                      granted={granted}
                                      label={name}
                                      onClick={() => toggle(selected, code)}
                                    />
                                  )}
                                </div>
                              );
                            })}
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </div>
      <RoleFormDialog
        open={dialog !== null}
        role={dialogRole}
        onClose={() => setDialog(null)}
        onSaved={(message) => {
          setDialog(null);
          setNotice(message);
          router.refresh();
        }}
        onStale={() => router.refresh()}
      />
    </div>
  );
}
