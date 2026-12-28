"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, Pencil, PlusCircle, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { FormBanner } from "@/components/ui/form-banner";
import { SegmentedFilter } from "@/components/ui/segmented-filter";
import { StatusBadge } from "@/components/ui/status-badge";
import { PERMISSION_AREAS, PERMISSION_NAMES } from "@/lib/auth/catalog";
import type { RoleOption } from "@/features/staff/model";
import { grantRolePermissionAction, revokeRolePermissionAction } from "../actions";
import { RoleFormDialog } from "./role-form-dialog";

/** A permission code's readable name; codes the portal doesn't know show as they are. */
const permissionName = (code: string) => (PERMISSION_NAMES as Record<string, string>)[code] ?? code;

const GRANT_FILTERS = [
  { value: "", label: "All" },
  { value: "granted", label: "Granted" },
  { value: "not-granted", label: "Not granted" },
];

export interface RolePermissionEditorProps {
  /** The identity-service role catalogue; only `STAFF`-audience roles are editable here. */
  roles: RoleOption[];
  /**
   * Called when a permission's toggle is clicked, after this component has already flipped its
   * own local (unsaved) state. It does not save anything itself — a caller (Task 10's
   * save/discard bar) decides what to do with the change.
   */
  onToggle?: (roleCode: string, permissionCode: string) => void;
}

/** A toggle switch for one permission; omitted entirely for a locked role (read-only). */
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
        granted ? "bg-primary" : "bg-psp-neutral-soft"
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

/** Whether a role or permission's text matches a search term. */
const matches = (term: string, ...values: string[]) =>
  !term || values.some((value) => value.toLowerCase().includes(term));

/** One unsaved grant or revoke, derived from {@link RolePermissionEditor}'s `flipped` state. */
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

/**
 * The two-pane role & permission editor: a searchable list of back-office roles on the left, and
 * the selected role's permissions — grouped into the platform's five areas — on the right. A
 * locked (built-in) role shows read-only; any other STAFF role gets a toggle per permission.
 * Toggling only changes this component's own local state and reports the change through
 * `onToggle`; nothing is saved here (Task 10 wires the save/discard flow).
 */
export function RolePermissionEditor({ roles, onToggle }: RolePermissionEditorProps) {
  const router = useRouter();
  const staffRoles = useMemo(() => roles.filter((role) => role.audience === "STAFF"), [roles]);
  const [search, setSearch] = useState("");
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [permissionSearch, setPermissionSearch] = useState("");
  const [grantFilter, setGrantFilter] = useState("");
  // Local, unsaved toggles: permission codes flipped away from the role's actual grant. Keyed by
  // role code so switching roles doesn't lose in-progress changes.
  const [flipped, setFlipped] = useState<Record<string, Set<string>>>({});
  // Messages from the last save attempt, for pending changes that failed; keyed by changeKey().
  // A change that saved is cleared from both this and `flipped`; one that failed stays in both.
  const [saveErrors, setSaveErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  // Edit stores the role's code, not the row itself, so a stale-edit refresh (`router.refresh()`)
  // feeds the dialog the latest version for a retry, rather than a freeze of what it had.
  const [dialog, setDialog] = useState<{ mode: "create" } | { mode: "edit"; code: string } | null>(
    null
  );
  const dialogRole =
    dialog?.mode === "edit" ? staffRoles.find((r) => r.code === dialog.code) : undefined;

  const term = search.trim().toLowerCase();
  const shown = staffRoles.filter((role) => matches(term, role.name, role.code));

  const selected = staffRoles.find((role) => role.code === selectedCode) ?? shown[0] ?? null;

  const isGranted = (role: RoleOption, code: string) => {
    const actual = role.permissions.includes(code);
    const isFlipped = flipped[role.code]?.has(code) ?? false;
    return isFlipped ? !actual : actual;
  };

  // Every unsaved toggle across every role touched since the last save or discard — not just the
  // selected role, since an admin can switch roles mid-edit without losing earlier changes.
  const pendingChanges = useMemo<PendingChange[]>(() => {
    const changes: PendingChange[] = [];
    for (const role of staffRoles) {
      const codes = flipped[role.code];
      if (!codes) continue;
      for (const code of codes) {
        changes.push({
          roleCode: role.code,
          roleName: role.name,
          permissionCode: code,
          grant: !role.permissions.includes(code),
        });
      }
    }
    return changes;
  }, [flipped, staffRoles]);

  // Warns before the tab closes or reloads while a draft is pending; scoped to this component,
  // there's no app-wide "unsaved changes" guard to extend here.
  useEffect(() => {
    if (pendingChanges.length === 0) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [pendingChanges.length]);

  const toggle = (role: RoleOption, code: string) => {
    if (role.locked) return;
    setFlipped((prev) => {
      const next = { ...prev };
      const set = new Set(next[role.code] ?? []);
      if (set.has(code)) set.delete(code);
      else set.add(code);
      next[role.code] = set;
      return next;
    });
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
    setFlipped({});
    setSaveErrors({});
  };

  const handleSave = async () => {
    if (pendingChanges.length === 0 || saving) return;
    setSaving(true);
    const outcomes = await Promise.all(
      pendingChanges.map(async (change) => {
        const action = change.grant ? grantRolePermissionAction : revokeRolePermissionAction;
        try {
          const result = await action({
            code: change.roleCode,
            permissionCode: change.permissionCode,
          });
          return { change, success: result.success, message: result.message };
        } catch {
          return { change, success: false, message: SAVE_FAILED };
        }
      })
    );
    setSaving(false);
    // Clear the saved changes from the draft; a failed one stays pending so it can be retried or
    // discarded on its own, never silently dropped alongside the ones that worked.
    setFlipped((prev) => {
      const next: Record<string, Set<string>> = {};
      for (const [roleCode, codes] of Object.entries(prev)) next[roleCode] = new Set(codes);
      for (const outcome of outcomes) {
        if (outcome.success) next[outcome.change.roleCode]?.delete(outcome.change.permissionCode);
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
      {pendingChanges.length > 0 && (
        <div
          role="region"
          aria-label="Review & save"
          className="flex flex-col gap-3 rounded-xl border border-psp-brand-line bg-psp-pastel-sky/40 p-4"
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
              shown.map((role) => {
                const active = role.code === selected?.code;
                return (
                  <li key={role.code}>
                    <button
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSelectedCode(role.code)}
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
                          {role.locked && (
                            <>
                              <Lock
                                size={13}
                                aria-hidden="true"
                                className="shrink-0 text-psp-muted"
                              />
                              <span className="sr-only">(built-in, locked)</span>
                            </>
                          )}
                        </span>
                        <span className="truncate font-mono text-note text-psp-muted">
                          {role.code}
                        </span>
                      </span>
                      <span className="shrink-0 text-note tabular-nums text-psp-faint">
                        {role.permissions.length}
                      </span>
                    </button>
                  </li>
                );
              })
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
                    {selected.locked && (
                      <StatusBadge tone="neutral">
                        <Lock size={12} aria-hidden="true" className="shrink-0" />
                        Locked
                      </StatusBadge>
                    )}
                  </h3>
                  <span className="font-mono text-note text-psp-muted">{selected.code}</span>
                </div>
                {!selected.locked && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setDialog({ mode: "edit", code: selected.code })}
                  >
                    <Pencil size={14} aria-hidden="true" />
                    Edit role
                  </Button>
                )}
              </div>
              {selected.locked && (
                <p className="rounded-[10px] bg-psp-neutral-soft px-3.5 py-2.5 text-note text-psp-body">
                  This is a built-in role. Its permissions can&apos;t be edited here.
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
                <SegmentedFilter
                  label="Grant state"
                  value={grantFilter}
                  onChange={setGrantFilter}
                  options={GRANT_FILTERS}
                />
              </div>
              <div className="flex flex-col gap-5">
                {PERMISSION_AREAS.map((area) => {
                  const codes = area.permissions.filter((code) => {
                    const granted = isGranted(selected, code);
                    if (grantFilter === "granted" && !granted) return false;
                    if (grantFilter === "not-granted" && granted) return false;
                    return matches(permTerm, permissionName(code), code);
                  });
                  if (codes.length === 0) return null;
                  return (
                    <div key={area.label} className="flex flex-col gap-2">
                      <h4 className="text-note font-semibold uppercase tracking-wide text-psp-muted">
                        {area.label}
                      </h4>
                      <ul className="grid gap-x-6 gap-y-2.5 sm:grid-cols-2">
                        {codes.map((code) => {
                          const granted = isGranted(selected, code);
                          const name = permissionName(code);
                          return (
                            <li
                              key={code}
                              className="flex items-center justify-between gap-3 rounded-[10px] px-3 py-2 hover:bg-psp-surface"
                            >
                              <span className="flex min-w-0 flex-col">
                                <span className="truncate text-body text-psp-ink">{name}</span>
                                <span className="truncate font-mono text-note text-psp-muted">
                                  {code}
                                </span>
                              </span>
                              {selected.locked ? (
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
                            </li>
                          );
                        })}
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
