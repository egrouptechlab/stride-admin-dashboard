"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Ban,
  Check,
  Copy,
  KeyRound,
  Pause,
  Pencil,
  Play,
  RefreshCw,
  TriangleAlert,
} from "lucide-react";
import { RowActions } from "@/components/data-table/row-actions";
import { ActionDialog } from "@/components/ui/action-dialog";
import { AlertBanner } from "@/components/ui/alert-banner";
import { Button } from "@/components/ui/button";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { fieldProps } from "@/components/ui/field-error";
import { FormField } from "@/components/ui/form-field";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Identifier } from "@/components/ui/identifier";
import { SectionTitle } from "@/components/ui/record-parts";
import { StatusBadge } from "@/components/ui/status-badge";
import { useSubmissionKey } from "@/components/ui/use-submission-key";

import { statusLook } from "@/lib/status";
import { formatDateTime, formatEatDate } from "@/lib/time";
import type { MerchantProfile } from "../../model";
import { UNUSED_KEY_DAYS, unusedDays } from "../../rules";
import {
  apiClientAction,
  createApiClientAction,
  updateApiClientAction,
  type SecretResult,
} from "../../setup-actions";
import {
  CLIENT_LOOKS,
  ENVIRONMENT_LOOKS,
  ROLE_NAMES,
  type ApiClientView,
  type RoleOption,
} from "../../setup-model";
import { formValues, type Done } from "./setup-parts";

type ClientAction = "ROTATE" | "SUSPEND" | "REACTIVATE" | "REVOKE";
type Secret = NonNullable<SecretResult["secret"]> & { name: string; rotated: boolean };

/**
 * The merchant's API keys (spec ONB-10): SANDBOX or LIVE (LIVE only with an active feature), IP
 * ranges, token lifetime and roles; rotate with a changeover; suspend or revoke. A secret is shown
 * once, in its own dialog, and never again.
 */
export function ApiKeysTab({
  profile,
  clients,
  canEdit,
  onDone,
}: {
  profile: MerchantProfile;
  clients: { items: ApiClientView[]; roles: RoleOption[] } | null;
  canEdit: boolean;
  onDone: Done;
}) {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<ApiClientView | null>(null);
  const [acting, setActing] = useState<{ client: ApiClientView; action: ClientAction } | null>(
    null
  );
  const [secret, setSecret] = useState<Secret | null>(null);
  if (clients === null)
    return (
      <AlertBanner tone="warning">
        The merchant&apos;s API keys could not be loaded. Refresh the page to try again.
      </AlertBanner>
    );
  const liveAllowed = profile.features.some((feature) => feature.status === "ACTIVE");
  const copy = acting ? confirmCopy(acting.client, acting.action) : null;

  return (
    <div className="flex flex-col gap-3">
      <SectionTitle
        note={
          canEdit ? (
            <Button variant="outline" size="sm" onClick={() => setCreating(true)}>
              <KeyRound aria-hidden="true" />
              Create key
            </Button>
          ) : undefined
        }
      >
        API keys ({clients.items.length})
      </SectionTitle>
      <p className="text-note text-psp-muted">
        For {profile.tradingName}&apos;s systems to call Stride Pay. Live keys need an active PSP
        feature; merchant admins create sandbox keys themselves once live.
      </p>
      {clients.items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-psp-line-strong px-4 py-6 text-center text-body text-psp-body">
          No API keys yet.
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {clients.items.map((client) => (
            <ClientCard
              key={client.id}
              client={client}
              canEdit={canEdit}
              onEdit={() => setEditing(client)}
              onAction={(action) => setActing({ client, action })}
            />
          ))}
        </ul>
      )}

      <ActionDialog
        open={creating}
        onClose={() => setCreating(false)}
        title="Create an API key"
        description="The secret is shown once when the key is created. Have somewhere safe to keep it."
        size="wide"
      >
        {creating && (
          <ClientForm
            merchantId={profile.id}
            roles={clients.roles}
            client={null}
            liveAllowed={liveAllowed}
            onClose={() => setCreating(false)}
            onSaved={(result, name) => {
              setCreating(false);
              if (result.secret) setSecret({ ...result.secret, name, rotated: false });
              onDone(result.message);
            }}
          />
        )}
      </ActionDialog>
      <ActionDialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={`Edit ${editing?.name ?? "key"}`}
        description="Changes apply to the next token the key asks for."
        size="wide"
      >
        {editing && (
          <ClientForm
            merchantId={profile.id}
            roles={clients.roles}
            client={editing}
            liveAllowed={liveAllowed}
            onClose={() => setEditing(null)}
            onSaved={(result) => {
              setEditing(null);
              onDone(result.message);
            }}
          />
        )}
      </ActionDialog>
      <ConfirmActionDialog
        open={acting !== null}
        onClose={() => setActing(null)}
        question={copy?.title ?? ""}
        effect={copy?.effect ?? ""}
        confirmLabel={copy?.label ?? ""}
        successMessage={copy?.done ?? ""}
        tone={acting?.action === "REVOKE" || acting?.action === "SUSPEND" ? "danger" : "default"}
        reason={
          acting && acting.action !== "ROTATE"
            ? { label: "Reason", placeholder: "Recorded on the key and in the audit log" }
            : undefined
        }
        onConfirm={async ({ reason, idempotencyKey }) => {
          const current = acting;
          const result = await apiClientAction({
            merchantId: profile.id,
            clientId: current?.client.id,
            action: current?.action,
            reason,
            updatedAt: current?.client.updatedAt,
            idempotencyKey,
          });
          if (result.secret && current)
            setSecret({ ...result.secret, name: current.client.name, rotated: true });
          return result;
        }}
        onDone={(message) => {
          setActing(null);
          onDone(message);
        }}
        onStale={router.refresh}
      />
      <SecretDialog secret={secret} onClose={() => setSecret(null)} />
    </div>
  );
}

function ClientCard({
  client,
  canEdit,
  onEdit,
  onAction,
}: {
  client: ApiClientView;
  canEdit: boolean;
  onEdit: () => void;
  onAction: (action: ClientAction) => void;
}) {
  const status = statusLook(CLIENT_LOOKS, client.status);
  const environment = statusLook(ENVIRONMENT_LOOKS, client.environment);
  const idle = unusedDays(client.lastUsedAt, client.createdAt);
  const revoked = client.status === "REVOKED";
  return (
    <li className="flex items-start justify-between gap-3 rounded-xl border border-psp-line surface-card p-4">
      <div className="flex min-w-0 flex-col gap-1.5 text-body text-psp-body">
        <p className="flex flex-wrap items-center gap-2">
          <span className="text-title font-semibold text-psp-ink">{client.name}</span>
          <StatusBadge tone={environment.tone}>{environment.label}</StatusBadge>
          <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
        </p>
        <p className="flex flex-wrap items-center gap-2">
          Client ID <Identifier value={client.clientId} keep={10} />
        </p>
        <p>
          {client.allowedIps.length
            ? `From ${client.allowedIps.join(", ")}`
            : "From any IP address"}
          {" · "}
          Tokens last {ttlText(client.tokenTtlSeconds)}
        </p>
        <p className="flex flex-wrap gap-1.5">
          {client.roles.map((code) => (
            <StatusBadge key={code}>{ROLE_NAMES[code] ?? code}</StatusBadge>
          ))}
        </p>
        <p className="flex flex-wrap items-center gap-1.5">
          {client.lastUsedAt ? `Last used ${formatDateTime(client.lastUsedAt)}` : "Never used"}
          {!revoked && idle >= UNUSED_KEY_DAYS && (
            <span className="inline-flex items-center gap-1 font-semibold text-psp-warning">
              <TriangleAlert size={13} aria-hidden="true" />
              Unused for {idle} days: consider revoking it
            </span>
          )}
        </p>
        {client.previousSecretExpiresAt && (
          <p className="text-psp-info">
            The previous secret still works until {formatDateTime(client.previousSecretExpiresAt)}.
          </p>
        )}
        {client.statusDescription && (
          <p className="text-note text-psp-muted">Reason: {client.statusDescription}</p>
        )}
        <p className="text-note text-psp-faint">Created {formatEatDate(client.createdAt)}</p>
      </div>
      {canEdit && !revoked && (
        <RowActions
          label={client.name}
          actions={[
            { label: "Edit", icon: Pencil, onSelect: onEdit },
            { label: "Rotate secret", icon: RefreshCw, onSelect: () => onAction("ROTATE") },
            client.status === "SUSPENDED"
              ? { label: "Reactivate", icon: Play, onSelect: () => onAction("REACTIVATE") }
              : { label: "Suspend", icon: Pause, onSelect: () => onAction("SUSPEND") },
            { label: "Revoke", icon: Ban, destructive: true, onSelect: () => onAction("REVOKE") },
          ]}
        />
      )}
    </li>
  );
}

function ttlText(seconds: number): string {
  if (seconds % 3600 === 0) return `${seconds / 3600} h`;
  if (seconds % 60 === 0) return `${seconds / 60} min`;
  return `${seconds} s`;
}

function confirmCopy(client: ApiClientView, action: ClientAction) {
  switch (action) {
    case "ROTATE":
      return {
        title: `Rotate the secret of ${client.name}?`,
        effect: `A new secret is issued and shown once. The current one keeps working for 24 hours, so ${client.name} can switch without downtime.`,
        label: "Rotate secret",
        done: "New secret issued",
      };
    case "SUSPEND":
      return {
        title: `Suspend ${client.name}?`,
        effect: `${client.name} can't get new tokens until reactivated. Tokens already issued expire within ${ttlText(client.tokenTtlSeconds)}.`,
        label: "Suspend key",
        done: `${client.name} suspended`,
      };
    case "REACTIVATE":
      return {
        title: `Reactivate ${client.name}?`,
        effect: `${client.name} can get tokens again with its current secret.`,
        label: "Reactivate key",
        done: `${client.name} reactivated`,
      };
    default:
      return {
        title: `Revoke ${client.name}?`,
        effect: `${client.name} stops working for good, and its secrets with it. This can't be undone: a new key is needed to reconnect.`,
        label: "Revoke key",
        done: `${client.name} revoked`,
      };
  }
}

function ClientForm({
  merchantId,
  roles,
  client,
  liveAllowed,
  onClose,
  onSaved,
}: {
  merchantId: number;
  roles: RoleOption[];
  client: ApiClientView | null;
  liveAllowed: boolean;
  onClose: () => void;
  onSaved: (result: SecretResult, name: string) => void;
}) {
  const router = useRouter();
  const submission = useSubmissionKey();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={async (event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const fields = formValues(event.currentTarget);
        const values = { ...fields, roles: data.getAll("roles").map(String) };
        setBusy(true);
        setError("");
        setErrors({});
        try {
          const result: SecretResult = client
            ? {
                ...(await updateApiClientAction({
                  ...values,
                  merchantId,
                  clientId: client.id,
                  updatedAt: client.updatedAt,
                  idempotencyKey: submission.keyFor(values),
                })),
                secret: null,
              }
            : await createApiClientAction({
                ...values,
                merchantId,
                idempotencyKey: submission.keyFor(values),
              });
          if (result.success) onSaved(result, fields.name);
          else {
            setError(result.message);
            setErrors(result.fieldErrors ?? {});
            if (result.resultCode === 409) router.refresh();
          }
        } catch {
          setError("Could not save this key. Please try again.");
        } finally {
          setBusy(false);
        }
      }}
    >
      {error && (
        <p role="alert" className="text-body text-psp-danger sm:col-span-2">
          {error}
        </p>
      )}
      <FormField
        label="Name"
        name="name"
        errors={errors}
        required
        hint="What the merchant calls the system, e.g. Shop ERP"
      >
        <input
          {...fieldProps(errors, "name")}
          required
          maxLength={100}
          defaultValue={client?.name ?? ""}
        />
      </FormField>
      {client ? (
        <FormField label="Environment" name="environment" errors={errors} hint="Can't be changed">
          <input
            {...fieldProps(errors, "environment")}
            readOnly
            value={client.environment === "LIVE" ? "Live" : "Sandbox"}
          />
        </FormField>
      ) : (
        <FormField
          label="Environment"
          name="environment"
          errors={errors}
          required
          hint={liveAllowed ? undefined : "Live needs an active PSP feature"}
        >
          <SearchableSelect
            name="environment"
            defaultValue="SANDBOX"
            options={[
              { value: "SANDBOX", label: "Sandbox" },
              ...(liveAllowed ? [{ value: "LIVE", label: "Live" }] : []),
            ]}
            emptyLabel="Choose an environment"
            label="Environment"
            required
          />
        </FormField>
      )}
      <FormField
        label="Allowed IP ranges"
        name="allowedIps"
        errors={errors}
        className="sm:col-span-2"
        hint="One CIDR range per line, e.g. 196.201.214.0/24. Empty allows any address."
      >
        <textarea
          {...fieldProps(errors, "allowedIps")}
          rows={3}
          defaultValue={client?.allowedIps.join("\n") ?? ""}
          spellCheck={false}
          className={`${fieldProps(errors, "allowedIps").className} font-mono`}
        />
      </FormField>
      <FormField
        label="Token lifetime (seconds)"
        name="tokenTtlSeconds"
        errors={errors}
        required
        hint="300 to 86,400; 3,600 is an hour"
      >
        <input
          {...fieldProps(errors, "tokenTtlSeconds")}
          required
          inputMode="numeric"
          defaultValue={client?.tokenTtlSeconds ?? 3600}
        />
      </FormField>
      <fieldset
        className="flex flex-col gap-1"
        aria-describedby={errors.roles ? "roles-error" : undefined}
      >
        <legend className="text-note font-medium text-psp-ink-soft before:mr-0.5 before:text-psp-danger before:content-['*']">
          Roles
        </legend>
        {roles.map((role) => (
          <label
            key={role.code}
            className="flex min-h-11 cursor-pointer items-start gap-2.5 py-1.5"
          >
            <input
              type="checkbox"
              name="roles"
              value={role.code}
              defaultChecked={
                client ? client.roles.includes(role.code) : role.code === "MERCHANT_VIEWER"
              }
              className="mt-0.5 size-4 shrink-0 accent-primary"
            />
            <span className="flex flex-col gap-0.5">
              <span className="text-body font-medium text-psp-ink">{role.name}</span>
              {role.description && (
                <span className="text-caption text-psp-faint">{role.description}</span>
              )}
            </span>
          </label>
        ))}
        {errors.roles ? (
          <span id="roles-error" className="text-note text-psp-danger">
            {errors.roles}
          </span>
        ) : (
          <span className="text-caption text-psp-faint">
            Integration apps never approve payouts.
          </span>
        )}
      </fieldset>
      <div>
        <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : client ? "Save key" : "Create key"}
        </Button>
      </div>
    </form>
  );
}

/** Shows a new secret once; closing it is the last time anyone sees it (spec ONB-10, X-04). */
function SecretDialog({ secret, onClose }: { secret: Secret | null; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <ActionDialog
      open={secret !== null}
      onClose={() => {
        setCopied(false);
        onClose();
      }}
      title={secret?.rotated ? `New secret for ${secret.name}` : `Secret for ${secret?.name ?? ""}`}
      description="Copy it now and give it to the merchant securely. It isn't stored in the portal and can't be shown again."
    >
      {secret && (
        <div className="flex flex-col gap-4">
          <dl className="grid gap-3 text-body">
            <div className="flex flex-col gap-1">
              <dt className="font-medium text-psp-muted">Client ID</dt>
              <dd className="break-all font-mono text-psp-ink">{secret.clientId}</dd>
            </div>
            <div className="flex flex-col gap-1">
              <dt className="font-medium text-psp-muted">Client secret</dt>
              <dd className="flex items-start gap-2">
                <code className="min-w-0 flex-1 break-all rounded-[10px] border border-psp-line-strong bg-psp-surface px-3 py-2 font-mono text-note text-psp-ink">
                  {secret.clientSecret}
                </code>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label="Copy the secret"
                  onClick={() => {
                    void navigator.clipboard
                      ?.writeText(secret.clientSecret)
                      .then(() => setCopied(true));
                  }}
                >
                  {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                  {copied ? "Copied" : "Copy"}
                </Button>
              </dd>
            </div>
          </dl>
          <div>
            <Button
              type="button"
              onClick={() => {
                setCopied(false);
                onClose();
              }}
            >
              I&apos;ve stored it safely
            </Button>
          </div>
        </div>
      )}
    </ActionDialog>
  );
}
