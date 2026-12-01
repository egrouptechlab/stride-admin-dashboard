"use client";
import { InfoNote } from "@/components/ui/info-note";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { BadgePercent, Pencil, Plus, Trash2 } from "lucide-react";
import type { DataColumn } from "@/components/data-table/data-table";
import { RowActions } from "@/components/data-table/row-actions";
import { Button } from "@/components/ui/button";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { textSortValue } from "@/components/data-table/sorting";
import { AlertBanner } from "@/components/ui/alert-banner";
import { FormBanner } from "@/components/ui/form-banner";
import {
  FEE_TYPE_LABELS,
  formatAmount,
  formatPercent,
  type Currency,
  type FeePlan,
  type FeePlanTier,
} from "../../service/model";
import {
  createFeePlanAction,
  deleteTierAction,
  saveTierAction,
  updateFeePlanAction,
} from "../actions";
import { bandPrice, bandRange, FEE_TYPES, sortBands } from "../model";
import { FormDialog, SelectField, StatusFields, TextField, idOf, textOf } from "./form-kit";
import { BAND_LEGEND, dateColumns } from "./columns";
import { LocalList, optionsOf } from "./list-kit";
import { useConfigService } from "./config-service";

const currencyOptions = (currencies: Currency[], keep?: number | null) =>
  currencies
    .filter((currency) => !currency.deleted || currency.id === keep)
    .map((currency) => ({ value: currency.id, label: currency.currencyCode }));

/** The fee plan list's "Create a fee plan" button and dialog. */
export function NewFeePlan({
  currencies,
  onDone,
}: {
  currencies: Currency[];
  /** Shows the success line in the list's own banner. */
  onDone: (message: string) => void;
}) {
  const config = useConfigService();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus aria-hidden="true" />
        Create a fee plan
      </Button>
      <FormDialog
        open={open}
        onClose={() => setOpen(false)}
        onDone={(message) => {
          setOpen(false);
          onDone(message);
          router.refresh();
        }}
        icon={BadgePercent}
        title="Create a fee plan"
        description="The plan starts active with no bands; add them on its page. The code is fixed once created."
        submitLabel="Create plan"
        successMessage="Fee plan created"
        submit={(form) =>
          createFeePlanAction({
            ...config.tag,
            code: textOf(form, "code"),
            name: textOf(form, "name"),
            currencyId: idOf(form, "currencyId"),
          })
        }
      >
        {(errors) => (
          <>
            <TextField
              label="Code"
              name="code"
              errors={errors}
              required
              mono
              maxLength={40}
              hint="e.g. STD-KE"
            />
            <SelectField
              label="Currency"
              name="currencyId"
              errors={errors}
              required
              options={currencyOptions(currencies)}
            />
            <TextField
              label="Name"
              name="name"
              errors={errors}
              required
              wide
              maxLength={120}
              hint="What it charges, e.g. Standard 1.5% (min 5, max 200)"
            />
          </>
        )}
      </FormDialog>
    </>
  );
}

/** A plan page's "Edit plan" button and dialog: name, currency and status. */
export function EditFeePlan({
  plan,
  currencies,
  onDone,
}: {
  plan: FeePlan;
  currencies: Currency[];
  onDone: (message: string) => void;
}) {
  const config = useConfigService();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <Pencil aria-hidden="true" />
        Edit plan
      </Button>
      <FormDialog
        open={open}
        onClose={() => setOpen(false)}
        onDone={(message) => {
          setOpen(false);
          onDone(message);
          router.refresh();
        }}
        icon={BadgePercent}
        title={`Edit ${plan.code}`}
        description="An inactive plan stops pricing the services that use it."
        submitLabel="Save plan"
        successMessage="Fee plan saved"
        size="wide"
        submit={(form) =>
          updateFeePlanAction({
            ...config.tag,
            id: plan.id,
            name: textOf(form, "name"),
            currencyId: idOf(form, "currencyId"),
            status: textOf(form, "status"),
            statusDescription: textOf(form, "statusDescription"),
          })
        }
      >
        {(errors) => (
          <>
            <TextField
              label="Name"
              name="name"
              errors={errors}
              defaultValue={plan.name}
              required
              maxLength={120}
            />
            <SelectField
              label="Currency"
              name="currencyId"
              errors={errors}
              required
              defaultValue={plan.currencyId}
              options={currencyOptions(currencies, plan.currencyId)}
            />
            <StatusFields errors={errors} status={plan.status} note={plan.statusDescription} />
          </>
        )}
      </FormDialog>
    </>
  );
}

/** A band being added or changed; `plan` is null when the dialog lets the user pick it. */
export interface BandEdit {
  plan: FeePlan | null;
  tier: FeePlanTier | null;
}

/** A band being removed, with its plan for the money labels. */
export interface BandRemoval {
  plan: FeePlan;
  tier: FeePlanTier;
}

const moneyIn = (plan: FeePlan | null) => (value: string | null) =>
  value === null
    ? "—"
    : `${plan?.currencyCode ? `${plan.currencyCode} ` : ""}${formatAmount(value)}`;

/**
 * The band dialogs: add or edit one (choosing its plan when opened from the fee bands report) and
 * remove one after a confirmation.
 */
export function BandDialogs({
  plans,
  editing,
  removing,
  onClose,
  onDone,
}: {
  /** The plans a new band can go on, when the dialog offers a choice. */
  plans: readonly FeePlan[];
  editing: BandEdit | null;
  removing: BandRemoval | null;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const config = useConfigService();
  const current = editing?.tier ?? null;
  const plan = editing?.plan ?? null;
  const currencyHint = plan?.currencyCode ? ` (${plan.currencyCode})` : "";
  return (
    <>
      <FormDialog
        open={editing !== null}
        onClose={onClose}
        onDone={onDone}
        icon={BadgePercent}
        title={current ? "Edit band" : plan ? `Add a band to ${plan.code}` : "Add a band"}
        description="Whole amounts only. Leave “To” empty for no upper limit and “Maximum fee” empty for no cap. Changes price new payments at once."
        submitLabel={current ? "Save band" : "Add band"}
        successMessage={current ? "Band saved" : "Band added"}
        size="wide"
        submit={(form) =>
          saveTierAction({
            ...config.tag,
            feePlanId: plan ? plan.id : idOf(form, "feePlanId"),
            tierId: current?.id,
            feeType: textOf(form, "feeType"),
            minAmount: textOf(form, "minAmount"),
            maxAmount: textOf(form, "maxAmount"),
            fixedFee: textOf(form, "fixedFee"),
            feePercent: textOf(form, "feePercent"),
            minFee: textOf(form, "minFee"),
            maxFee: textOf(form, "maxFee"),
          })
        }
      >
        {(errors) => {
          const value = (amount: string | null | undefined) =>
            amount === null || amount === undefined ? "" : formatAmount(amount);
          return (
            <>
              {!plan && (
                <SelectField
                  label="Fee plan"
                  name="feePlanId"
                  errors={errors}
                  required
                  wide
                  options={plans.map((item) => ({
                    value: item.id,
                    label: `${item.code} — ${item.name}${item.currencyCode ? ` (${item.currencyCode})` : ""}`,
                  }))}
                />
              )}
              <SelectField
                label="Fee type"
                name="feeType"
                errors={errors}
                required
                wide
                defaultValue={current?.feeType ?? "FLAT_BANDS"}
                options={FEE_TYPES.map((type) => ({ value: type, label: FEE_TYPE_LABELS[type] }))}
              />
              <TextField
                label={`From${currencyHint}`}
                name="minAmount"
                errors={errors}
                defaultValue={value(current?.minAmount)}
                required
                inputMode="numeric"
              />
              <TextField
                label={`To${currencyHint}`}
                name="maxAmount"
                errors={errors}
                defaultValue={value(current?.maxAmount)}
                inputMode="numeric"
                hint="Empty for no upper limit"
              />
              <TextField
                label="Fixed fee"
                name="fixedFee"
                errors={errors}
                defaultValue={value(current?.fixedFee) || "0"}
                required
                inputMode="numeric"
              />
              <TextField
                label="Percent"
                name="feePercent"
                errors={errors}
                defaultValue={
                  current?.feePercent ? formatPercent(current.feePercent).replace("%", "") : "0"
                }
                required
                inputMode="decimal"
                hint="0 to 100, e.g. 1.5"
              />
              <TextField
                label="Minimum fee"
                name="minFee"
                errors={errors}
                defaultValue={value(current?.minFee) || "0"}
                required
                inputMode="numeric"
              />
              <TextField
                label="Maximum fee"
                name="maxFee"
                errors={errors}
                defaultValue={value(current?.maxFee)}
                inputMode="numeric"
                hint="Empty for no cap"
              />
            </>
          );
        }}
      </FormDialog>

      <ConfirmActionDialog
        open={removing !== null}
        onClose={onClose}
        question={`Remove the ${removing ? bandRange(removing.tier, removing.plan.currencyCode) : ""} band${removing ? ` from ${removing.plan.code}` : ""}?`}
        effect="It's deleted for good, not switched off. Amounts in its range are no longer covered by this plan until another band covers them."
        confirmLabel="Remove band"
        successMessage="Band removed"
        tone="danger"
        onConfirm={() =>
          deleteTierAction({
            ...config.tag,
            feePlanId: removing?.plan.id ?? 0,
            tierId: removing?.tier.id ?? 0,
          })
        }
        onDone={onDone}
      />
    </>
  );
}

/** A band's columns; `planOf` adds the plan column for the all-plans report. */
export function bandColumns<T extends FeePlanTier>(
  planOf: (tier: T) => FeePlan | null,
  withPlan: boolean
): DataColumn<T>[] {
  const right = "figures text-right tabular-nums";
  const amount = (
    id: string,
    header: string,
    value: (tier: T) => string | null,
    empty: string
  ): DataColumn<T> => ({
    id,
    header,
    className: right,
    cell: (tier) => (value(tier) === null ? empty : moneyIn(planOf(tier))(value(tier))),
    sortValue: (tier) => (value(tier) === null ? null : Number(value(tier))),
  });
  return [
    ...(withPlan
      ? [
          {
            id: "plan",
            header: "Fee plan",
            pinned: true,
            cell: (tier: T) => {
              const plan = planOf(tier);
              return (
                <span className="flex min-w-0 flex-col">
                  <span className="font-mono text-note font-semibold text-psp-ink">
                    {plan?.code ?? `Plan ${tier.feePlanId}`}
                  </span>
                  {plan && (
                    <span className="truncate text-caption text-psp-muted">{plan.name}</span>
                  )}
                </span>
              );
            },
            sortValue: (tier: T) => textSortValue(planOf(tier)?.code),
          } satisfies DataColumn<T>,
        ]
      : []),
    {
      id: "range",
      header: "Payment amount band",
      cell: (tier) => (
        <span className="figures whitespace-nowrap">
          {bandRange(tier, planOf(tier)?.currencyCode ?? null)}
        </span>
      ),
      sortValue: (tier) => Number(tier.minAmount ?? 0),
    },
    {
      id: "price",
      header: "Fee charged",
      cell: (tier) => (
        <span className="flex min-w-0 flex-col">
          <span className="font-semibold text-psp-ink">
            {bandPrice(tier, planOf(tier)?.currencyCode ?? null)}
          </span>
          <span className="text-caption text-psp-muted">
            {FEE_TYPE_LABELS[tier.feeType] ?? tier.feeType}
          </span>
        </span>
      ),
      sortValue: (tier) => tier.feeType,
    },
    amount("fixed", "Fixed fee", (tier) => tier.fixedFee, "—"),
    {
      id: "percent",
      header: "Percentage fee",
      className: right,
      cell: (tier) => formatPercent(tier.feePercent),
      sortValue: (tier) => (tier.feePercent === null ? null : Number(tier.feePercent)),
    },
    amount("minFee", "Minimum fee", (tier) => tier.minFee, "—"),
    amount("maxFee", "Maximum fee (cap)", (tier) => tier.maxFee, "No cap"),
    ...dateColumns<T>(
      (tier) => tier.createdAt,
      (tier) => tier.updatedAt
    ),
  ];
}

/** The fee plan page's bands: the list, and adding, editing and removing a band. */
export function BandsPanel({
  plan,
  tiers,
  canManage,
}: {
  plan: FeePlan;
  tiers: FeePlanTier[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<BandEdit | null>(null);
  const [removing, setRemoving] = useState<BandRemoval | null>(null);
  const [notice, setNotice] = useState("");
  const close = () => {
    setEditing(null);
    setRemoving(null);
  };
  const done = (message: string) => {
    close();
    setNotice(message);
    router.refresh();
  };
  const sorted = sortBands(tiers);

  return (
    <>
      <FormBanner tone="success">{notice}</FormBanner>
      <div className="flex flex-col gap-1">
        <h2 className="font-heading text-title font-bold text-psp-ink">Bands</h2>
        <p className="text-note text-psp-muted">
          The service picks the band by the payment amount and calculates the fee; amounts are whole
          units.
        </p>
      </div>
      {sorted.length === 0 && (
        <AlertBanner tone="warning">
          This plan has no bands, so every charge on it is priced at nothing.
          {canManage && " Add a band to start charging."}
        </AlertBanner>
      )}
      <LocalList
        label="Bands"
        empty={{ title: "No bands", body: "This plan charges nothing until a band is added." }}
        note={<InfoNote label="How bands work">{BAND_LEGEND}</InfoNote>}
        rows={sorted}
        columns={bandColumns<FeePlanTier>(() => plan, false)}
        getRowId={(tier) => tier.id}
        filters={[
          {
            id: "type",
            label: "Fee type",
            options: optionsOf(
              sorted,
              (tier) => tier.feeType,
              (value) => FEE_TYPE_LABELS[value] ?? value
            ),
            value: (tier) => tier.feeType,
          },
        ]}
        actions={
          canManage && (
            <Button onClick={() => setEditing({ plan, tier: null })}>
              <Plus aria-hidden="true" />
              Add a band
            </Button>
          )
        }
        rowActions={
          canManage
            ? (tier) => (
                <RowActions
                  label={`Band ${bandRange(tier, plan.currencyCode)}`}
                  actions={[
                    { label: "Edit", icon: Pencil, onSelect: () => setEditing({ plan, tier }) },
                    {
                      label: "Remove",
                      icon: Trash2,
                      destructive: true,
                      onSelect: () => setRemoving({ plan, tier }),
                    },
                  ]}
                />
              )
            : undefined
        }
      />
      <BandDialogs
        plans={[plan]}
        editing={editing}
        removing={removing}
        onClose={close}
        onDone={done}
      />
    </>
  );
}
