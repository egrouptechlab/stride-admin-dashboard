"use client";
import { useState } from "react";
import { Ban, KeyRound, Pencil, ShieldOff, UserCheck, UserX } from "lucide-react";
import { TableState } from "@/components/data-table/table-state";
import { Button } from "@/components/ui/button";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { MaskedValue } from "@/components/ui/masked-value";
import { RecordDrawer } from "@/components/ui/record-drawer";
import { FieldGrid, SectionTitle } from "@/components/ui/record-parts";
import { StatusBadge } from "@/components/ui/status-badge";
import { useLoadedOptions } from "@/components/ui/use-loaded-options";
import { useRecordDetail } from "@/components/ui/use-record-detail";
import { useSubmissionKey } from "@/components/ui/use-submission-key";
import { initials } from "@/lib/format";
import { statusLook } from "@/lib/status";
import { formatDateTime } from "@/lib/time";
import { HistoryTab } from "@/features/audit/components/history-tab";
import {
  assignStaffRoleAction,
  loadRolesAction,
  loadStaffAction,
  removeStaffRoleAction,
  setBackOfficeAccessAction,
  setStaffStatusAction,
  resetStaffCredentialsAction,
} from "../actions";
import { CHANNEL_LOOKS, STAFF_STATUS_LOOKS, type StaffRole, type StaffView } from "../model";
import { StaffFormDialog } from "./staff-form-dialog";

type Pending =
  | { kind: "status"; to: "ACTIVE" | "SUSPENDED" }
  | { kind: "channel"; to: "ACTIVE" | "BLOCKED" }
  | { kind: "remove-role"; role: StaffRole }
  | { kind: "reset-credentials" }
  | { kind: "edit" }
  | null;

/**
 * One staff account: its details, roles and back office access, with the actions that change
 * them, and its History. Every change is confirmed in words; nobody can change their own access.
 */
export function StaffDrawer({
  staffId,
  selfId,
  onClose,
  onChanged,
  identityMode = false,
  showHistory = true,
}: {
  staffId: number | null;
  /** The signed-in administrator: their own account is read-only here. */
  selfId: number;
  onClose: () => void;
  onChanged: (message: string) => void;
  identityMode?: boolean;
  /** Whether History is offered: in identity mode it needs backoffice.audit.view. */
  showHistory?: boolean;
}) {
  const { data: staff, error, loading, reload } = useRecordDetail(staffId, loadStaffAction);
  const [pending, setPending] = useState<Pending>(null);
  const done = (message: string) => {
    setPending(null);
    reload();
    onChanged(message);
  };
  if (staffId === null) return null;
  const self = staffId === selfId;
  const status = staff ? statusLook(STAFF_STATUS_LOOKS, staff.status) : null;
  return (
    <>
      <RecordDrawer
        open
        onClose={onClose}
        initials={staff ? initials(staff.name) : "…"}
        kind="User"
        title={staff?.name ?? "Loading…"}
        subtitle={staff ? `@${staff.username}` : undefined}
        status={
          status && (
            <StatusBadge tone={status.tone} dot>
              {status.label}
            </StatusBadge>
          )
        }
        actions={
          staff && !self ? (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => setPending({ kind: "edit" })}>
                <Pencil aria-hidden="true" />
                Edit details
              </Button>
              {staff.status === "SUSPENDED" ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPending({ kind: "status", to: "ACTIVE" })}
                >
                  <UserCheck aria-hidden="true" />
                  Reactivate
                </Button>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPending({ kind: "status", to: "SUSPENDED" })}
                >
                  <UserX aria-hidden="true" />
                  {staff.status === "PENDING" ? "Cancel invitation" : "Suspend"}
                </Button>
              )}
              {identityMode && staff.status === "ACTIVE" && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPending({ kind: "reset-credentials" })}
                >
                  <KeyRound aria-hidden="true" />
                  Reset credentials
                </Button>
              )}
              {staff.backOffice === "BLOCKED" ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPending({ kind: "channel", to: "ACTIVE" })}
                >
                  <KeyRound aria-hidden="true" />
                  Unblock back office
                </Button>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPending({ kind: "channel", to: "BLOCKED" })}
                >
                  <Ban aria-hidden="true" />
                  Block back office
                </Button>
              )}
            </div>
          ) : staff && self ? (
            <p className="flex items-center gap-1.5 text-note text-psp-muted">
              <ShieldOff size={15} aria-hidden="true" />
              This is your account. Another administrator changes your access.
            </p>
          ) : undefined
        }
        tabs={
          staff
            ? [
                { id: "overview", label: "Overview", content: <Overview staff={staff} /> },
                {
                  id: "roles",
                  label: `Roles (${staff.roles.length})`,
                  content: (
                    <Roles
                      staff={staff}
                      readOnly={self}
                      onRemove={(role) => setPending({ kind: "remove-role", role })}
                      onAssigned={done}
                    />
                  ),
                },
                {
                  id: "history",
                  label: "History",
                  content: (
                    <HistoryTab
                      key={staff.updatedAt}
                      entityType="user_account"
                      entityId={staff.id}
                    />
                  ),
                },
              ].filter((item) => showHistory || item.id !== "history")
            : [
                {
                  id: "overview",
                  label: "Overview",
                  content: (
                    <TableState loading={loading} error={error || undefined} onRetry={reload} />
                  ),
                },
              ]
        }
      />
      {staff && (
        <>
          <StaffFormDialog
            open={pending?.kind === "edit"}
            staff={staff}
            onClose={() => setPending(null)}
            onSaved={done}
          />
          <ConfirmActionDialog
            open={pending?.kind === "reset-credentials"}
            onClose={() => setPending(null)}
            onStale={reload}
            question={`Reset ${staff.name}'s credentials?`}
            effect="Their current sessions and password will stop working. A new temporary password is emailed, and they must change it at sign-in."
            confirmLabel="Reset credentials"
            successMessage="New temporary credentials sent"
            reason={{ label: "Reason", placeholder: "Why is this reset needed?" }}
            onConfirm={({ reason, idempotencyKey }) =>
              resetStaffCredentialsAction({
                id: staff.id,
                reason,
                updatedAt: staff.updatedAt,
                idempotencyKey,
              })
            }
            onDone={done}
          />
          <ConfirmActionDialog
            open={pending?.kind === "status"}
            onClose={() => setPending(null)}
            question={
              pending?.kind === "status" && pending.to === "ACTIVE"
                ? "Reactivate account?"
                : staff.status === "PENDING"
                  ? "Cancel invitation?"
                  : "Suspend account?"
            }
            effect={
              pending?.kind === "status" && pending.to === "ACTIVE"
                ? `${staff.name} can sign in again with their existing roles.`
                : `${staff.name} is signed out everywhere at once and can't sign in until reactivated. Their roles are kept.`
            }
            confirmLabel={
              pending?.kind === "status" && pending.to === "ACTIVE"
                ? "Reactivate account"
                : "Suspend account"
            }
            successMessage={
              pending?.kind === "status" && pending.to === "ACTIVE"
                ? `${staff.name} is active again`
                : `${staff.name} is suspended`
            }
            tone={pending?.kind === "status" && pending.to === "ACTIVE" ? "default" : "danger"}
            reason={{
              label: "Reason",
              placeholder: "Recorded on the account and in the audit log",
            }}
            onConfirm={({ reason, idempotencyKey }) =>
              setStaffStatusAction({
                id: staff.id,
                status: pending?.kind === "status" ? pending.to : "SUSPENDED",
                reason,
                updatedAt: staff.updatedAt,
                idempotencyKey,
              })
            }
            onDone={done}
          />
          <ConfirmActionDialog
            open={pending?.kind === "channel"}
            onClose={() => setPending(null)}
            question={
              pending?.kind === "channel" && pending.to === "ACTIVE"
                ? "Unblock back office access?"
                : "Block back office access?"
            }
            effect={
              pending?.kind === "channel" && pending.to === "ACTIVE"
                ? `${staff.name} can sign in to the back office again.`
                : `${staff.name} is signed out of the back office at once and refused at sign-in. Other channels are unaffected.`
            }
            confirmLabel={
              pending?.kind === "channel" && pending.to === "ACTIVE"
                ? "Unblock access"
                : "Block access"
            }
            successMessage={
              pending?.kind === "channel" && pending.to === "ACTIVE"
                ? "Back office access restored"
                : "Back office access blocked"
            }
            tone={pending?.kind === "channel" && pending.to === "ACTIVE" ? "default" : "danger"}
            reason={{
              label: "Reason",
              placeholder: "Recorded on the account and in the audit log",
            }}
            onConfirm={({ reason, idempotencyKey }) =>
              setBackOfficeAccessAction({
                id: staff.id,
                status: pending?.kind === "channel" ? pending.to : "BLOCKED",
                reason,
                idempotencyKey,
              })
            }
            onDone={done}
          />
          <ConfirmActionDialog
            open={pending?.kind === "remove-role"}
            onClose={() => setPending(null)}
            question="Remove role?"
            effect={
              pending?.kind === "remove-role"
                ? `${staff.name} loses everything ${pending.role.name} allows, from their next request.`
                : ""
            }
            confirmLabel="Remove role"
            successMessage={
              pending?.kind === "remove-role" ? `${pending.role.name} removed` : "Role removed"
            }
            tone="danger"
            onConfirm={({ idempotencyKey }) =>
              removeStaffRoleAction({
                id: staff.id,
                roleCode: pending?.kind === "remove-role" ? pending.role.code : "",
                idempotencyKey,
              })
            }
            onDone={done}
          />
        </>
      )}
    </>
  );
}

function Overview({ staff }: { staff: StaffView }) {
  const channel = statusLook(CHANNEL_LOOKS, staff.backOffice);
  return (
    <div className="flex flex-col gap-4">
      <section aria-label="Details" className="flex flex-col gap-2.5">
        <SectionTitle>Details</SectionTitle>
        <FieldGrid
          fields={[
            ["Name", staff.name],
            [
              "Username",
              <span key="u" className="font-mono">
                {staff.username}
              </span>,
            ],
            ["Work email", staff.email ?? "—"],
            ["Phone", <MaskedValue key="p" value={staff.phoneMasked} />],
          ]}
        />
      </section>
      <section aria-label="Access" className="flex flex-col gap-2.5">
        <SectionTitle>Access</SectionTitle>
        <FieldGrid
          fields={[
            [
              "Account",
              <StatusBadge key="s" tone={statusLook(STAFF_STATUS_LOOKS, staff.status).tone}>
                {statusLook(STAFF_STATUS_LOOKS, staff.status).label}
              </StatusBadge>,
            ],
            ["Status note", staff.statusDescription ?? "—"],
            [
              "Back office",
              <StatusBadge key="c" tone={channel.tone}>
                {channel.label}
              </StatusBadge>,
            ],
            ["Back office note", staff.backOfficeNote ?? "—"],
            ...(staff.locked === null
              ? []
              : ([
                  ["Sign-in", staff.locked ? "Locked after failed sign-ins" : "Not locked"],
                ] as const)),
            ...(staff.passwordChangeRequired === null
              ? []
              : ([
                  [
                    "Password",
                    staff.passwordChangeRequired
                      ? "Must choose a new one at next sign-in"
                      : "Set by the user",
                  ],
                ] as const)),
            [
              "Created",
              staff.createdBy
                ? `${formatDateTime(staff.createdAt)} by ${staff.createdBy.name}`
                : formatDateTime(staff.createdAt),
            ],
            ["Last changed", formatDateTime(staff.updatedAt)],
          ]}
        />
      </section>
    </div>
  );
}

function Roles({
  staff,
  readOnly,
  onRemove,
  onAssigned,
}: {
  staff: StaffView;
  readOnly: boolean;
  onRemove: (role: StaffRole) => void;
  onAssigned: (message: string) => void;
}) {
  const { data: roles, error: loadError } = useLoadedOptions(!readOnly, loadRolesAction);
  const [choice, setChoice] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submission = useSubmissionKey();
  const held = new Set(staff.roles.map((role) => role.code));
  const available = (roles ?? []).filter(
    (role) => role.audience === "STAFF" && !held.has(role.code)
  );
  return (
    <div className="flex flex-col gap-4">
      {staff.roles.length ? (
        <ul className="flex flex-col gap-2">
          {staff.roles.map((role) => {
            const detail = roles?.find((option) => option.code === role.code);
            return (
              <li
                key={role.code}
                className="flex items-start justify-between gap-3 rounded-xl border border-psp-line surface-card p-3.5"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-psp-ink">{role.name}</p>
                  <p className="font-mono text-caption text-psp-muted">{role.code}</p>
                  {detail?.description && (
                    <p className="mt-1 text-note text-psp-body">{detail.description}</p>
                  )}
                </div>
                {!readOnly && (
                  <Button variant="outline" size="sm" onClick={() => onRemove(role)}>
                    Remove
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-body text-psp-body">
          No roles yet: this account can sign in but open nothing.
        </p>
      )}
      {!readOnly && (
        <form
          className="flex flex-wrap items-end gap-2.5 rounded-xl border border-dashed border-psp-line-strong bg-psp-surface p-3.5"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!choice || busy) return;
            setBusy(true);
            setError("");
            try {
              const result = await assignStaffRoleAction({
                id: staff.id,
                roleCode: choice,
                idempotencyKey: submission.keyFor({ role: choice, staff: staff.id }),
              });
              if (result.success) {
                setChoice("");
                onAssigned(result.message);
              } else setError(result.message);
            } catch {
              setError("Could not assign the role. Please try again.");
            } finally {
              setBusy(false);
            }
          }}
        >
          <label className="flex min-w-56 flex-1 flex-col text-body font-semibold text-psp-ink-soft">
            Add a platform role
            <SearchableSelect
              value={choice || null}
              onChange={(next) => setChoice(next ?? "")}
              options={available.map((role) => ({ value: role.code, label: role.name }))}
              emptyLabel={roles ? "Choose a role" : loadError || "Loading roles…"}
              label="Platform role"
              disabled={!roles}
            />
          </label>
          <Button type="submit" disabled={!choice || busy}>
            {busy ? "Assigning…" : "Assign role"}
          </Button>
          {error && (
            <p role="alert" className="w-full text-note text-psp-danger">
              {error}
            </p>
          )}
          <p className="w-full text-note text-psp-muted">
            Roles are defined by the platform. Merchant roles can&apos;t be given to back office
            users.
          </p>
        </form>
      )}
    </div>
  );
}
