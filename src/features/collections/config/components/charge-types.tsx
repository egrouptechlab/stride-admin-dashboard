"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Asterisk, CircleCheck, HandCoins, Pencil, Plus, Receipt } from "lucide-react";
import { PeriodStatement } from "@/components/dashboard/period-statement";
import type { DataColumn } from "@/components/data-table/data-table";
import { RowActions } from "@/components/data-table/row-actions";
import { textSortValue } from "@/components/data-table/sorting";
import { Button } from "@/components/ui/button";
import { FormBanner } from "@/components/ui/form-banner";
import { statusLook } from "@/lib/status";
import { CHARGE_TYPE_STATUS_LOOKS, formatCount, type ChargeType } from "../../service/model";
import { createChargeTypeAction, updateChargeTypeAction } from "../actions";
import {
  CALCULATION_BASE_LABELS,
  CALCULATION_BASES,
  CHARGE_CATEGORIES,
  PAYOUT_CHARGE_CATEGORIES,
  CHARGE_CATEGORY_LABELS,
  PAID_BY,
  PAID_BY_LABELS,
} from "../model";
import {
  CheckboxField,
  FormDialog,
  SelectField,
  Status,
  StatusFields,
  TextField,
  checked,
  idOf,
  textOf,
} from "./form-kit";
import { dateColumns } from "./columns";
import { LocalList, optionsOf } from "./list-kit";
import { useConfigService } from "./config-service";

/**
 * Charge types (`/config/charge-types`): what each fee is for, the ledger account it books to and
 * what it's calculated on. Fee plans set the amounts; a service charge ties the two to a service.
 * payout-service's charge types also carry the plan and payer a new service charge starts with
 * (`feePlans` lists the plans to choose from).
 */
export function ChargeTypes({
  items,
  canManage,
  feePlans = [],
}: {
  items: ChargeType[];
  canManage: boolean;
  feePlans?: { id: number; code: string; name: string }[];
}) {
  const config = useConfigService();
  const router = useRouter();
  const [editing, setEditing] = useState<ChargeType | "new" | null>(null);
  const [notice, setNotice] = useState("");
  const codeOf = new Map(items.map((item) => [item.id, item.code]));
  const planCode = new Map(feePlans.map((plan) => [plan.id, plan.code]));
  const current = editing === "new" ? null : editing;
  const count = (keep: (item: ChargeType) => boolean) => formatCount(items.filter(keep).length);
  const basis = (item: ChargeType) =>
    item.baseChargeTypeId === null
      ? (CALCULATION_BASE_LABELS[item.calculationBase ?? ""] ?? item.calculationBase ?? "—")
      : `The ${codeOf.get(item.baseChargeTypeId) ?? `charge type ${item.baseChargeTypeId}`} charge`;

  const columns: DataColumn<ChargeType>[] = [
    {
      id: "code",
      header: "Charge type",
      pinned: true,
      cell: (item) => (
        <span className="font-mono text-note font-semibold text-psp-ink">{item.code}</span>
      ),
      sortValue: (item) => textSortValue(item.code),
    },
    {
      id: "name",
      header: "Name",
      cell: (item) => item.name ?? <span className="text-psp-muted">—</span>,
      sortValue: (item) => textSortValue(item.name),
    },
    {
      id: "category",
      header: "Category",
      cell: (item) => CHARGE_CATEGORY_LABELS[item.category ?? ""] ?? item.category ?? "—",
      sortValue: (item) => textSortValue(item.category),
    },
    {
      id: "ledger",
      optional: true,
      header: "Ledger account",
      cell: (item) => <span className="font-mono text-note">{item.ledgerAccountCode ?? "—"}</span>,
      sortValue: (item) => textSortValue(item.ledgerAccountCode),
    },
    {
      id: "basis",
      header: "Calculated on",
      cell: basis,
      sortValue: (item) => textSortValue(basis(item)),
    },
    {
      id: "mandatory",
      header: "Required",
      cell: (item) => (item.mandatory ? "Yes" : "No"),
      sortValue: (item) => item.mandatory,
    },
    {
      id: "order",
      optional: true,
      header: "Order",
      className: "text-right tabular-nums",
      cell: (item) => <span className="figures">{item.sortOrder ?? "—"}</span>,
      sortValue: (item) => item.sortOrder,
    },
    {
      id: "status",
      header: "Status",
      cell: (item) => <Status value={item.status} looks={CHARGE_TYPE_STATUS_LOOKS} />,
      sortValue: (item) => item.status,
    },
    ...(config.payout
      ? ([
          {
            id: "defaultPlan",
            header: "Default fee plan",
            cell: (item) =>
              item.defaultFeePlanId ? (
                <span className="font-mono text-note">
                  {planCode.get(item.defaultFeePlanId) ?? `Plan ${item.defaultFeePlanId}`}
                </span>
              ) : (
                <span className="text-psp-muted">None</span>
              ),
            sortValue: (item) =>
              textSortValue(item.defaultFeePlanId ? planCode.get(item.defaultFeePlanId) : null),
          },
          {
            id: "defaultPaidBy",
            header: "Default payer",
            cell: (item) =>
              item.defaultPaidBy ? (
                (PAID_BY_LABELS[item.defaultPaidBy] ?? item.defaultPaidBy)
              ) : (
                <span className="text-psp-muted">Chosen per service</span>
              ),
            sortValue: (item) => textSortValue(item.defaultPaidBy),
          },
        ] satisfies DataColumn<ChargeType>[])
      : []),
    ...dateColumns<ChargeType>(
      (item) => item.createdAt,
      (item) => item.updatedAt
    ),
  ];

  return (
    <div className="flex flex-col gap-4">
      <FormBanner tone="success">{notice}</FormBanner>
      <PeriodStatement
        compact
        label="Charge type figures"
        figures={[
          {
            id: "all",
            icon: Receipt,
            hue: "blue",
            label: "All charge types",
            value: formatCount(items.length),
            note: `Live from ${config.label}`,
          },
          {
            id: "active",
            icon: CircleCheck,
            hue: "teal",
            label: "Active",
            value: count((item) => item.status === "ACTIVE"),
            note: "Can be assigned to services",
          },
          {
            id: "revenue",
            icon: HandCoins,
            hue: "violet",
            label: "Revenue",
            value: count((item) => item.category === "REVENUE"),
            note: "Booked as the PSP's income",
          },
          {
            id: "required",
            icon: Asterisk,
            hue: "orange",
            label: "Required",
            value: count((item) => item.mandatory),
            note: "Applied to every payment",
          },
        ]}
      />
      <LocalList
        label="Charge types"
        empty={{
          title: "No charge types",
          body: "Add one to define what a service can be charged.",
        }}
        rows={[...items].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))}
        columns={columns}
        getRowId={(item) => item.id}
        search={{
          label: "Search charge types",
          placeholder: "Code, name or ledger account",
          text: (item) => [item.code, item.name, item.ledgerAccountCode].join(" "),
        }}
        filters={[
          {
            id: "category",
            label: "Category",
            options: optionsOf(
              items,
              (item) => item.category ?? "",
              (value) => CHARGE_CATEGORY_LABELS[value] ?? value
            ),
            value: (item) => item.category ?? "",
          },
          {
            id: "status",
            label: "Status",
            options: optionsOf(
              items,
              (item) => item.status,
              (value) => statusLook(CHARGE_TYPE_STATUS_LOOKS, value).label
            ),
            value: (item) => item.status,
          },
        ]}
        actions={
          canManage && (
            <Button onClick={() => setEditing("new")}>
              <Plus aria-hidden="true" />
              Add a charge type
            </Button>
          )
        }
        rowActions={
          canManage
            ? (item) => (
                <RowActions
                  label={item.code}
                  actions={[{ label: "Edit", icon: Pencil, onSelect: () => setEditing(item) }]}
                />
              )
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
        icon={Receipt}
        title={current ? `Edit ${current.code}` : "Add a charge type"}
        description={
          current
            ? "The code can't change. A charge calculated on another charge must name it."
            : "The code is fixed once created. A charge calculated on another charge must name it."
        }
        submitLabel={current ? "Save charge type" : "Add charge type"}
        successMessage={current ? "Charge type saved" : "Charge type added"}
        size="wide"
        submit={(form) => {
          const base = idOf(form, "baseChargeTypeId");
          const fields = {
            name: textOf(form, "name"),
            category: textOf(form, "category"),
            ledgerAccountCode: textOf(form, "ledgerAccountCode"),
            calculationBase: textOf(form, "calculationBase"),
            baseChargeTypeId: base || null,
            mandatory: checked(form, "mandatory"),
            sortOrder:
              textOf(form, "sortOrder") === "" ? Number.NaN : Number(textOf(form, "sortOrder")),
            ...(config.payout
              ? {
                  defaultFeePlanId: idOf(form, "defaultFeePlanId") || null,
                  defaultPaidBy: textOf(form, "defaultPaidBy") || null,
                }
              : {}),
          };
          return current
            ? updateChargeTypeAction({
                ...config.tag,
                ...fields,
                id: current.id,
                status: textOf(form, "status"),
              })
            : createChargeTypeAction({ ...config.tag, ...fields, code: textOf(form, "code") });
        }}
      >
        {(errors) => (
          <>
            {!current && (
              <TextField
                label="Code"
                name="code"
                errors={errors}
                required
                mono
                maxLength={60}
                hint="e.g. PLATFORM_FEE; fixed once created"
              />
            )}
            <TextField
              label="Name"
              name="name"
              errors={errors}
              defaultValue={current?.name}
              required
              maxLength={120}
            />
            <SelectField
              label="Category"
              name="category"
              errors={errors}
              required
              defaultValue={current?.category}
              options={(config.payout ? PAYOUT_CHARGE_CATEGORIES : CHARGE_CATEGORIES).map(
                (value) => ({
                  value,
                  label: CHARGE_CATEGORY_LABELS[value],
                })
              )}
              hint={
                config.payout
                  ? "Revenue is the PSP's; pass-through and payable belong to others. Provider fee: charged by the provider (e.g. Safaricom) on a payout; priced by provider tariffs."
                  : "Revenue is the PSP's; pass-through and payable belong to others"
              }
            />
            <TextField
              label="Ledger account code"
              name="ledgerAccountCode"
              errors={errors}
              defaultValue={current?.ledgerAccountCode}
              required
              mono
              maxLength={60}
            />
            <SelectField
              label="Calculated on"
              name="calculationBase"
              errors={errors}
              required
              defaultValue={current?.calculationBase}
              options={CALCULATION_BASES.map((value) => ({
                value,
                label: CALCULATION_BASE_LABELS[value],
              }))}
            />
            <SelectField
              label="Base charge"
              name="baseChargeTypeId"
              errors={errors}
              defaultValue={current?.baseChargeTypeId}
              placeholder="None (calculated on the amount)"
              options={items
                .filter((item) => item.id !== current?.id)
                .map((item) => ({ value: item.id, label: item.code }))}
              hint="Only when calculated on another charge"
            />
            <TextField
              label="Order"
              name="sortOrder"
              type="number"
              errors={errors}
              defaultValue={current?.sortOrder ?? 0}
              required
              inputMode="numeric"
              hint="Charges are worked out in this order"
            />
            {config.payout && (
              <>
                <SelectField
                  label="Default fee plan"
                  name="defaultFeePlanId"
                  errors={errors}
                  defaultValue={current?.defaultFeePlanId}
                  placeholder="None"
                  options={feePlans.map((plan) => ({
                    value: plan.id,
                    label: `${plan.code} — ${plan.name}`,
                  }))}
                  hint="The plan a new service charge of this type starts with"
                />
                <SelectField
                  label="Default payer"
                  name="defaultPaidBy"
                  errors={errors}
                  defaultValue={current?.defaultPaidBy}
                  placeholder="None"
                  options={PAID_BY.map((value) => ({ value, label: PAID_BY_LABELS[value] }))}
                  hint="Who pays it unless the service charge says otherwise"
                />
              </>
            )}
            {current && <StatusFields errors={errors} status={current.status} withNote={false} />}
            <CheckboxField
              label="Required on every payment"
              name="mandatory"
              defaultChecked={current?.mandatory ?? false}
            />
          </>
        )}
      </FormDialog>
    </div>
  );
}
