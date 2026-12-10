"use client";
import { type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { CalendarX, Loader2, Lock, Plus } from "lucide-react";
import { ActionDialog } from "@/components/ui/action-dialog";
import { Button } from "@/components/ui/button";
import { fieldProps } from "@/components/ui/field-error";
import { FormField } from "@/components/ui/form-field";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { StatusBadge } from "@/components/ui/status-badge";
import { useActionSubmit } from "@/components/ui/use-action-submit";
import { useSubmissionKey } from "@/components/ui/use-submission-key";

import { statusLook } from "@/lib/status";
import { eatToday, formatEatDate } from "@/lib/time";
import { cn } from "@/lib/utils";
import { EFFECTIVE_LOOKS, FEATURE_NAMES, type MerchantProfile } from "../../model";
import { assignFeePlanAction, endFeePlanAction } from "../../setup-actions";
import {
  DESTINATION_NAMES,
  lastInstantOf,
  type FeeWindowView,
  type IdentityCopy,
  type PlanOption,
} from "../../setup-model";

export type Done = (message: string) => void;

export const formValues = (form: HTMLFormElement) =>
  Object.fromEntries(new FormData(form)) as Record<string, string>;

/** A card on a setup tab: a heading row with its actions, then the content. */
export function SetupCard({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-psp-line surface-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3 className="text-title font-semibold text-psp-ink">{title}</h3>
          {description && <p className="text-note text-psp-muted">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

/**
 * The tab before its service has the merchant (spec ONB-06, rule 4): the feature is off, or it is
 * on and identity's event hasn't reached the service yet.
 */
export function WaitingForService({
  profile,
  feature,
  syncSlow,
}: {
  profile: MerchantProfile;
  feature: "COLLECTION" | "PAYOUT";
  syncSlow: boolean;
}) {
  const name = FEATURE_NAMES[feature];
  const row = profile.features.find((item) => item.feature === feature);
  return (
    <div className="flex items-start gap-3 rounded-xl border border-psp-line bg-psp-surface px-4 py-4 text-body text-psp-body">
      {row ? (
        <Loader2
          size={18}
          aria-hidden="true"
          className="mt-0.5 shrink-0 animate-spin text-psp-info motion-reduce:animate-none"
        />
      ) : (
        <Lock size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-psp-faint" />
      )}
      <div className="flex flex-col gap-1">
        <p className="font-semibold text-psp-ink">
          {row ? "Waiting for sync" : `${name} isn't switched on`}
        </p>
        <p>
          {row
            ? `The ${name.toLowerCase()} service hasn't picked ${profile.tradingName} up yet, so its setup can't start. ${
                syncSlow
                  ? "It's taking longer than usual: refresh the page later, or check with the platform team."
                  : "This page updates when it does."
              }`
            : `Switch ${name.toLowerCase()} on under Products and features once KYB is approved; its setup starts here when the ${name.toLowerCase()} service has the merchant.`}
        </p>
      </div>
    </div>
  );
}

/** The fields the service copies from identity: read-only here (spec ONB-07, rule 3). */
export function IdentityStrip({ copy }: { copy: IdentityCopy }) {
  const status = statusLook(EFFECTIVE_LOOKS, copy.identityStatus);
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-[12px] border border-dashed border-psp-line-strong px-4 py-2.5 text-note text-psp-body">
      <span className="inline-flex items-center gap-1.5 font-semibold text-psp-ink-soft">
        <Lock size={13} aria-hidden="true" />
        Managed in identity
      </span>
      <span>
        Trading name <strong className="font-semibold text-psp-ink">{copy.tradingName}</strong>
      </span>
      <span>
        Country <strong className="font-semibold text-psp-ink">{copy.countryCode}</strong>
      </span>
      <span className="inline-flex items-center gap-1.5">
        Status <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
      </span>
    </div>
  );
}

/** "From 13 Mar 2026, no end" / "13 Mar 2026 to 31 Dec 2026". */
export function windowText(window: FeeWindowView): string {
  const from = formatEatDate(window.effectiveFrom);
  return window.effectiveTo
    ? `${from} to ${formatEatDate(lastInstantOf(window.effectiveTo))}`
    : `From ${from}, no end`;
}

/** Whether the window covers now: the plan the service charges today. */
const isCurrent = (window: FeeWindowView, now = Date.now()) =>
  Date.parse(window.effectiveFrom) <= now &&
  (!window.effectiveTo || Date.parse(window.effectiveTo) > now);

/** A service's or merchant's fee plan windows, newest first, each endable when it has no end. */
export function FeeWindowList({
  windows,
  canManage,
  onEnd,
  empty,
}: {
  windows: FeeWindowView[];
  canManage: boolean;
  onEnd: (window: FeeWindowView) => void;
  empty: string;
}) {
  if (!windows.length) return <p className="text-note text-psp-warning">{empty}</p>;
  return (
    <ul className="flex flex-col divide-y divide-psp-line rounded-[10px] border border-psp-line">
      {windows.map((window) => (
        <li
          key={window.id}
          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-note"
        >
          <span className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="font-semibold text-psp-ink">
              {window.feePlanName ?? window.feePlanCode ?? `Plan #${window.feePlanId}`}
            </span>
            {window.destinationType !== null && (
              <StatusBadge>
                {DESTINATION_NAMES[window.destinationType] ?? window.destinationType}
              </StatusBadge>
            )}
            {isCurrent(window) && <StatusBadge tone="success">In force</StatusBadge>}
            {window.feePaidByCustomer && <StatusBadge tone="info">Customer pays</StatusBadge>}
            <span className="text-psp-muted">{windowText(window)}</span>
          </span>
          {canManage && !window.effectiveTo && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => onEnd(window)}
              aria-label={`End ${window.feePlanCode ?? "fee plan"}`}
            >
              <CalendarX aria-hidden="true" />
              End
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Assigns a fee plan window: collection per service, payout per destination type. */
export function AssignFeePlanDialog({
  open,
  onClose,
  merchantId,
  scope,
  serviceId,
  currency,
  plans,
  destinationTypes = [],
  subject,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  merchantId: number;
  scope: "COLLECTION" | "PAYOUT";
  serviceId?: number;
  currency: string;
  plans: PlanOption[];
  destinationTypes?: string[];
  /** What the plan is for, e.g. "ACME_SHOP" or "Acme Traders". */
  subject: string;
  onDone: Done;
}) {
  return (
    <ActionDialog
      open={open}
      onClose={onClose}
      title="Assign a fee plan"
      description={`For ${subject}. Windows can't overlap: end the current plan first if this one replaces it. The service calculates every fee from the plan.`}
    >
      {open && (
        <AssignFeePlanForm
          merchantId={merchantId}
          scope={scope}
          serviceId={serviceId}
          currency={currency}
          plans={plans}
          destinationTypes={destinationTypes}
          onClose={onClose}
          onDone={onDone}
        />
      )}
    </ActionDialog>
  );
}

function AssignFeePlanForm({
  merchantId,
  scope,
  serviceId,
  currency,
  plans,
  destinationTypes,
  onClose,
  onDone,
}: {
  merchantId: number;
  scope: "COLLECTION" | "PAYOUT";
  serviceId?: number;
  currency: string;
  plans: PlanOption[];
  destinationTypes: string[];
  onClose: () => void;
  onDone: Done;
}) {
  const submission = useSubmissionKey();
  const submit = useActionSubmit(onDone);
  const errors = submit.fieldErrors;
  const usable = plans.filter((plan) => plan.currency === currency);
  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const values = formValues(event.currentTarget);
        void submit.run(
          assignFeePlanAction({
            merchantId,
            scope,
            serviceId,
            feePlanId: values.feePlanId,
            destinationType: values.destinationType,
            feePaidByCustomer: values.feePaidByCustomer === "on",
            fromDay: values.fromDay,
            toDay: values.toDay,
            idempotencyKey: submission.keyFor(values),
          }),
          "Fee plan assigned"
        );
      }}
    >
      {submit.error && (
        <p role="alert" className="text-body text-psp-danger">
          {submit.error}
        </p>
      )}
      <FormField
        label="Fee plan"
        name="feePlanId"
        errors={errors}
        required
        hint={`Plans in ${currency}`}
      >
        <SearchableSelect
          name="feePlanId"
          defaultValue={null}
          options={usable.map((plan) => ({
            value: plan.id,
            label: `${plan.name} (${plan.code})`,
          }))}
          emptyLabel="Choose a plan"
          label="Fee plan"
          required
        />
      </FormField>
      {scope === "PAYOUT" && (
        <FormField
          label="Destination type"
          name="destinationType"
          errors={errors}
          hint="Leave as all for one plan across every destination; a specific type takes precedence."
        >
          <SearchableSelect
            name="destinationType"
            defaultValue=""
            options={destinationTypes.map((type) => ({
              value: type,
              label: DESTINATION_NAMES[type] ?? type,
            }))}
            emptyLabel="All destinations"
            label="Destination"
          />
        </FormField>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          label="Applies from"
          name="fromDay"
          errors={errors}
          required
          hint="East Africa Time"
        >
          <input
            {...fieldProps(errors, "fromDay")}
            type="date"
            required
            defaultValue={eatToday()}
          />
        </FormField>
        <FormField label="Last day" name="toDay" errors={errors} hint="Empty for no end">
          <input {...fieldProps(errors, "toDay")} type="date" />
        </FormField>
      </div>
      {scope === "COLLECTION" && (
        <CheckField
          name="feePaidByCustomer"
          label="The customer pays the fee"
          hint="Otherwise it is taken from the merchant's collection."
        />
      )}
      <div>
        <Button type="button" variant="outline" onClick={onClose} disabled={submit.busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={submit.busy || !usable.length}>
          {submit.busy ? "Assigning…" : "Assign plan"}
        </Button>
      </div>
    </form>
  );
}

/** Ends an open-ended fee plan window after a chosen day. */
export function EndFeePlanDialog({
  window,
  onClose,
  merchantId,
  scope,
  serviceId,
  onDone,
}: {
  window: FeeWindowView | null;
  onClose: () => void;
  merchantId: number;
  scope: "COLLECTION" | "PAYOUT";
  serviceId?: number;
  onDone: Done;
}) {
  return (
    <ActionDialog
      open={window !== null}
      onClose={onClose}
      title="End fee plan"
      summary={`End ${window?.feePlanCode ?? "the fee plan"}?`}
      description="The plan stops applying after the last day you choose (East Africa Time). Fees already charged don't change."
    >
      {window && (
        <EndFeePlanForm
          window={window}
          merchantId={merchantId}
          scope={scope}
          serviceId={serviceId}
          onClose={onClose}
          onDone={onDone}
        />
      )}
    </ActionDialog>
  );
}

function EndFeePlanForm({
  window,
  merchantId,
  scope,
  serviceId,
  onClose,
  onDone,
}: {
  window: FeeWindowView;
  merchantId: number;
  scope: "COLLECTION" | "PAYOUT";
  serviceId?: number;
  onClose: () => void;
  onDone: Done;
}) {
  const router = useRouter();
  const submission = useSubmissionKey();
  const submit = useActionSubmit(onDone, { onStale: router.refresh });
  const errors = submit.fieldErrors;
  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const values = formValues(event.currentTarget);
        void submit.run(
          endFeePlanAction({
            merchantId,
            scope,
            serviceId,
            assignmentId: window.id,
            lastDay: values.lastDay,
            updatedAt: window.updatedAt,
            idempotencyKey: submission.keyFor(values),
          }),
          "Fee plan window ended"
        );
      }}
    >
      {submit.error && (
        <p role="alert" className="text-body text-psp-danger">
          {submit.error}
        </p>
      )}
      <FormField label="Last day it applies" name="lastDay" errors={errors} required>
        <input {...fieldProps(errors, "lastDay")} type="date" required defaultValue={eatToday()} />
      </FormField>
      <div>
        <Button type="button" variant="outline" onClick={onClose} disabled={submit.busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={submit.busy}>
          {submit.busy ? "Saving…" : "End plan"}
        </Button>
      </div>
    </form>
  );
}

/** A labelled checkbox in a dialog form (FormData gives "on" when ticked). */
export function CheckField({
  name,
  label,
  hint,
  defaultChecked = false,
  errors = {},
  className,
}: {
  name: string;
  label: string;
  hint?: string;
  defaultChecked?: boolean;
  errors?: Record<string, string>;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col", className)}>
      <label className="flex min-h-11 cursor-pointer items-start gap-2.5 py-1.5">
        <input
          type="checkbox"
          name={name}
          defaultChecked={defaultChecked}
          aria-invalid={errors[name] ? true : undefined}
          aria-describedby={errors[name] ? `${name}-error` : hint ? `${name}-hint` : undefined}
          className="mt-0.5 size-4 shrink-0 accent-primary"
        />
        <span className="flex flex-col gap-0.5">
          <span className="text-body font-medium text-psp-ink">{label}</span>
          {hint && !errors[name] && (
            <span id={`${name}-hint`} className="text-caption text-psp-faint">
              {hint}
            </span>
          )}
          {errors[name] && (
            <span id={`${name}-error`} className="text-note text-psp-danger">
              {errors[name]}
            </span>
          )}
        </span>
      </label>
    </div>
  );
}

/** "Add" button for a card's action row. */
export function AddButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <Button variant="outline" size="sm" onClick={onClick}>
      <Plus aria-hidden="true" />
      {children}
    </Button>
  );
}

/** One label/value line in a settings summary. */
export function SettingRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-note font-medium text-psp-muted">{label}</dt>
      <dd className="text-body text-psp-ink">{children}</dd>
    </div>
  );
}
