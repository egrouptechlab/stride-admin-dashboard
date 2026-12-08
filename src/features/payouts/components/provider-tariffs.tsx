"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Landmark, PowerOff } from "lucide-react";
import type { DataColumn } from "@/components/data-table/data-table";
import { RowActions, type RowAction } from "@/components/data-table/row-actions";
import { dateSortValue, textSortValue } from "@/components/data-table/sorting";
import { AlertBanner } from "@/components/ui/alert-banner";
import { Button } from "@/components/ui/button";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { FormBanner } from "@/components/ui/form-banner";
import { statusLook } from "@/lib/status";
import { ON_OFF_LOOKS } from "@/features/collections/config/model";
import {
  FormDialog,
  SelectField,
  Status,
  TextField,
  idOf,
  textOf,
} from "@/features/collections/config/components/form-kit";
import { LocalList, optionsOf } from "@/features/collections/config/components/list-kit";
import {
  createProviderTariffAction,
  deactivateProviderTariffAction,
  updateProviderTariffAction,
} from "../provider-tariff-actions";
import { tariffTimeInput, type ProviderTariff } from "../provider-tariffs";
import { PAYOUT_TYPE_LABELS, PAYOUT_TYPES, readPayoutTime, showPayoutTime } from "../service/model";

interface Named {
  id: number;
  code: string;
  name: string | null;
}

/**
 * Provider tariffs (`/config/provider-tariffs`): the charge type and fee plan that carry a payment
 * provider's own fee on a payout type, between two dates. A tariff's provider and type are fixed
 * once saved; to change them, deactivate it and add another.
 */
export function ProviderTariffs({
  tariffs,
  providers,
  feePlans,
  chargeTypes,
  canManage,
}: {
  tariffs: ProviderTariff[];
  providers: Named[];
  feePlans: Named[];
  /** Charge types of the PROVIDER category only. */
  chargeTypes: Named[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<ProviderTariff | "new" | null>(null);
  const [deactivating, setDeactivating] = useState<ProviderTariff | null>(null);
  const [notice, setNotice] = useState("");
  const current = editing === "new" ? null : editing;
  const provider = new Map(providers.map((item) => [item.id, item.name ?? item.code]));
  const plan = new Map(feePlans.map((item) => [item.id, item.name ?? item.code]));
  const type = new Map(chargeTypes.map((item) => [item.id, item.name ?? item.code]));
  const providerName = (item: ProviderTariff) =>
    provider.get(item.paymentProviderId) ?? `Provider ${item.paymentProviderId}`;
  const typeName = (item: ProviderTariff) => PAYOUT_TYPE_LABELS[item.payoutType] ?? item.payoutType;
  const chargeName = (item: ProviderTariff) =>
    type.get(item.chargeTypeId) ?? `Charge type ${item.chargeTypeId}`;
  const planName = (item: ProviderTariff) =>
    plan.get(item.feePlanId) ?? `Fee plan ${item.feePlanId}`;
  const label = (item: ProviderTariff) => `${providerName(item)} ${typeName(item)} tariff`;
  const choices = (items: Named[]) =>
    items.map((item) => ({
      value: item.id,
      label: item.name ? `${item.code} — ${item.name}` : item.code,
    }));

  const columns: DataColumn<ProviderTariff>[] = [
    {
      id: "provider",
      header: "Provider",
      pinned: true,
      cell: (item) => <span className="font-semibold text-psp-ink">{providerName(item)}</span>,
      sortValue: (item) => textSortValue(providerName(item)),
    },
    {
      id: "type",
      header: "Payout type",
      cell: typeName,
      sortValue: (item) => textSortValue(typeName(item)),
    },
    {
      id: "chargeType",
      header: "Charge type",
      cell: chargeName,
      sortValue: (item) => textSortValue(chargeName(item)),
    },
    {
      id: "plan",
      header: "Fee plan",
      cell: planName,
      sortValue: (item) => textSortValue(planName(item)),
    },
    {
      id: "from",
      header: "From",
      className: "whitespace-nowrap",
      cell: (item) => showPayoutTime(item.effectiveFrom),
      sortValue: (item) => dateSortValue(readPayoutTime(item.effectiveFrom)),
    },
    {
      id: "to",
      header: "To",
      className: "whitespace-nowrap",
      cell: (item) => (item.effectiveTo ? showPayoutTime(item.effectiveTo) : "Open"),
      sortValue: (item) => dateSortValue(readPayoutTime(item.effectiveTo)),
    },
    {
      id: "status",
      header: "Status",
      cell: (item) => <Status value={item.status} looks={ON_OFF_LOOKS} />,
      sortValue: (item) => item.status,
    },
  ];

  // An inactive tariff is history: it can't be edited or deactivated again.
  const actionsFor = (item: ProviderTariff): RowAction[] =>
    item.status === "ACTIVE"
      ? [
          { label: "Edit", icon: Pencil, onSelect: () => setEditing(item) },
          { label: "Deactivate", icon: PowerOff, onSelect: () => setDeactivating(item) },
        ]
      : [];

  return (
    <div className="flex flex-col gap-4">
      <FormBanner tone="success">{notice}</FormBanner>
      <AlertBanner tone="info">
        Add a tariff only once Finance is live with provider fees, and after checking that no fee
        plan already charges the provider&apos;s fee — otherwise merchants pay it twice.
      </AlertBanner>
      <LocalList
        label="Provider tariffs"
        empty={{
          title: "No provider tariffs",
          body: "Payout adds no provider fee until one is added.",
        }}
        rows={tariffs}
        columns={columns}
        getRowId={(item) => item.id}
        filters={[
          {
            id: "provider",
            label: "Provider",
            options: optionsOf(tariffs, providerName),
            value: providerName,
          },
          {
            id: "type",
            label: "Payout type",
            options: PAYOUT_TYPES.map((value) => ({
              value,
              label: PAYOUT_TYPE_LABELS[value] ?? value,
            })),
            value: (item) => item.payoutType,
          },
          {
            id: "status",
            label: "Status",
            options: optionsOf(
              tariffs,
              (item) => item.status,
              (value) => statusLook(ON_OFF_LOOKS, value).label
            ),
            value: (item) => item.status,
          },
        ]}
        actions={
          canManage && (
            <Button onClick={() => setEditing("new")}>
              <Plus aria-hidden="true" />
              Add a tariff
            </Button>
          )
        }
        rowActions={
          canManage
            ? (item) => <RowActions label={label(item)} actions={actionsFor(item)} />
            : undefined
        }
      />

      <FormDialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        onDone={(message) => {
          setEditing(null);
          setNotice(message);
          router.refresh();
        }}
        icon={Landmark}
        title={current ? `Edit ${label(current)}` : "Add a provider tariff"}
        description={
          current
            ? "The provider and payout type can't change. Deactivate this tariff and add another to change them."
            : "Payout adds this provider fee to new payouts of the chosen type, between the dates."
        }
        submitLabel={current ? "Save tariff" : "Add tariff"}
        successMessage="Provider tariff saved"
        size="wide"
        submit={(form) =>
          current
            ? updateProviderTariffAction({
                id: current.id,
                chargeTypeId: idOf(form, "chargeTypeId"),
                feePlanId: idOf(form, "feePlanId"),
                effectiveFrom: textOf(form, "effectiveFrom"),
                effectiveTo: textOf(form, "effectiveTo"),
              })
            : createProviderTariffAction({
                paymentProviderId: idOf(form, "paymentProviderId"),
                payoutType: textOf(form, "payoutType"),
                chargeTypeId: idOf(form, "chargeTypeId"),
                feePlanId: idOf(form, "feePlanId"),
                effectiveFrom: textOf(form, "effectiveFrom"),
                effectiveTo: textOf(form, "effectiveTo"),
              })
        }
      >
        {(errors) => (
          <>
            {!current && (
              <>
                <SelectField
                  label="Provider"
                  name="paymentProviderId"
                  errors={errors}
                  required
                  options={choices(providers)}
                />
                <SelectField
                  label="Payout type"
                  name="payoutType"
                  errors={errors}
                  required
                  options={PAYOUT_TYPES.map((value) => ({
                    value,
                    label: PAYOUT_TYPE_LABELS[value] ?? value,
                  }))}
                />
              </>
            )}
            <SelectField
              label="Charge type"
              name="chargeTypeId"
              errors={errors}
              required
              defaultValue={current?.chargeTypeId}
              options={choices(chargeTypes)}
            />
            <SelectField
              label="Fee plan"
              name="feePlanId"
              errors={errors}
              required
              defaultValue={current?.feePlanId}
              options={choices(feePlans)}
            />
            <TextField
              label="Starts"
              name="effectiveFrom"
              type="datetime-local"
              errors={errors}
              required
              defaultValue={current ? tariffTimeInput(current.effectiveFrom) : undefined}
              hint="East Africa Time"
            />
            <TextField
              label="Ends"
              name="effectiveTo"
              type="datetime-local"
              errors={errors}
              defaultValue={current?.effectiveTo ? tariffTimeInput(current.effectiveTo) : undefined}
              hint="East Africa Time; leave empty for no end"
            />
          </>
        )}
      </FormDialog>

      <ConfirmActionDialog
        open={deactivating !== null}
        onClose={() => setDeactivating(null)}
        onStale={router.refresh}
        question="Deactivate this tariff?"
        effect="Payout stops adding this provider fee to new payouts and refunds."
        confirmLabel="Deactivate tariff"
        successMessage="Provider tariff deactivated"
        tone="danger"
        onConfirm={() =>
          deactivating
            ? deactivateProviderTariffAction({ id: deactivating.id })
            : Promise.resolve({ success: false, message: "Nothing to deactivate" })
        }
        onDone={(message) => {
          setDeactivating(null);
          setNotice(message);
          router.refresh();
        }}
      />
    </div>
  );
}
