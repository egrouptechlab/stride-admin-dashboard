"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { CircleCheck, CirclePause, Landmark, Network, Pencil, Plus } from "lucide-react";
import { PeriodStatement } from "@/components/dashboard/period-statement";
import type { DataColumn } from "@/components/data-table/data-table";
import { RowActions } from "@/components/data-table/row-actions";
import { textSortValue } from "@/components/data-table/sorting";
import { Button } from "@/components/ui/button";
import { FormBanner } from "@/components/ui/form-banner";
import { statusLook } from "@/lib/status";
import type { ServiceRead } from "../../service/api";
import { ServiceErrorNotice } from "../../service/components/parts";
import { formatCount, type Currency } from "../../service/model";
import { createPaybillAction, updatePaybillAction } from "../actions";
import { ACCOUNT_TYPES, ON_OFF_LOOKS, type Paybill, type PaymentProvider } from "../model";
import { FormDialog, SelectField, Status, StatusFields, TextField, idOf, textOf } from "./form-kit";
import { dateColumns } from "./columns";
import { LocalList, optionsOf } from "./list-kit";

const accountTypeLabel = (value: string) =>
  value === "PAYBILL" ? "Paybill" : value === "TILL" ? "Till" : value;

/**
 * The paybills and tills collection-service collects into (`/config/collection-accounts`) and the
 * providers behind them (`/config/payment-providers`, read-only: a provider needs code to support
 * it). Registering a paybill doesn't give the service its provider credentials; those come from
 * the service's own settings.
 */
export function Paybills({
  paybills,
  providers,
  currencies,
  canManage,
}: {
  paybills: ServiceRead<Paybill[]>;
  providers: ServiceRead<PaymentProvider[]>;
  currencies: Currency[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<Paybill | "new" | null>(null);
  const [notice, setNotice] = useState("");
  const current = editing === "new" ? null : editing;
  const list = paybills.ok ? paybills.data : [];
  const providerList = providers.ok ? providers.data : [];
  const active = (status: string) => status === "ACTIVE";

  const paybillColumns: DataColumn<Paybill>[] = [
    {
      id: "shortcode",
      header: "Shortcode",
      cell: (item) => (
        <span className="flex min-w-0 flex-col">
          <span className="font-mono text-note font-semibold text-psp-ink">{item.shortcode}</span>
          <span className="truncate text-caption text-psp-muted">{item.name}</span>
        </span>
      ),
      sortValue: (item) => textSortValue(item.shortcode),
    },
    {
      id: "type",
      header: "Type",
      cell: (item) => accountTypeLabel(item.accountType),
      sortValue: (item) => item.accountType,
    },
    {
      id: "provider",
      header: "Provider",
      cell: (item) => item.providerName ?? item.providerCode ?? "—",
      sortValue: (item) => textSortValue(item.providerName ?? item.providerCode),
    },
    {
      id: "currency",
      header: "Currency",
      cell: (item) => item.currencyCode ?? "—",
      sortValue: (item) => textSortValue(item.currencyCode),
    },
    {
      id: "status",
      header: "Status",
      cell: (item) => (
        <span className="flex flex-col items-start gap-0.5">
          <Status value={item.status} />
          {item.statusDescription && (
            <span className="text-caption text-psp-muted">{item.statusDescription}</span>
          )}
        </span>
      ),
      sortValue: (item) => item.status,
    },
    ...dateColumns<Paybill>(
      (item) => item.createdAt,
      (item) => item.updatedAt
    ),
  ];

  const providerColumns: DataColumn<PaymentProvider>[] = [
    {
      id: "code",
      header: "Provider",
      cell: (item) => (
        <span className="flex min-w-0 flex-col">
          <span className="font-mono text-note font-semibold text-psp-ink">{item.code}</span>
          <span className="truncate text-caption text-psp-muted">{item.name}</span>
        </span>
      ),
      sortValue: (item) => textSortValue(item.code),
    },
    {
      id: "type",
      header: "Type",
      cell: (item) => item.providerType ?? "—",
      sortValue: (item) => textSortValue(item.providerType),
    },
    {
      id: "country",
      header: "Country",
      cell: (item) => item.countryName ?? "—",
      sortValue: (item) => textSortValue(item.countryName),
    },
    {
      id: "status",
      header: "Status",
      cell: (item) => <Status value={item.status} />,
      sortValue: (item) => item.status,
    },
    ...dateColumns<PaymentProvider>(
      (item) => item.createdAt,
      (item) => item.updatedAt
    ),
  ];

  return (
    <div className="flex flex-col gap-4">
      <FormBanner tone="success">{notice}</FormBanner>
      <PeriodStatement
        compact
        label="Paybill figures"
        figures={[
          {
            id: "all",
            icon: Landmark,
            hue: "blue",
            label: "Paybills and tills",
            value: paybills.ok ? formatCount(list.length) : "—",
            note: "Registered with collection-service",
          },
          {
            id: "active",
            icon: CircleCheck,
            hue: "teal",
            label: "Active",
            value: paybills.ok
              ? formatCount(list.filter((item) => active(item.status)).length)
              : "—",
            note: "Only these take payments",
          },
          {
            id: "inactive",
            icon: CirclePause,
            hue: "amber",
            label: "Inactive",
            value: paybills.ok
              ? formatCount(list.filter((item) => !active(item.status)).length)
              : "—",
            note: "Payments to these are refused",
          },
          {
            id: "providers",
            icon: Network,
            hue: "violet",
            label: "Providers",
            value: providers.ok ? formatCount(providerList.length) : "—",
            note: "Read-only, arrive with a release",
          },
        ]}
      />

      {!paybills.ok ? (
        <ServiceErrorNotice error={paybills.error} />
      ) : (
        <LocalList
          label="Paybills and tills"
          empty={{
            title: "No paybills registered",
            body: "Register one, then link it to a merchant.",
          }}
          rows={list}
          columns={paybillColumns}
          getRowId={(item) => item.id}
          search={{
            label: "Search paybills",
            placeholder: "Shortcode, name or provider",
            text: (item) =>
              [item.shortcode, item.name, item.providerName, item.providerCode].join(" "),
          }}
          filters={[
            {
              id: "type",
              label: "Type",
              options: optionsOf(list, (item) => item.accountType, accountTypeLabel),
              value: (item) => item.accountType,
            },
            {
              id: "provider",
              label: "Provider",
              options: optionsOf(list, (item) => item.providerName ?? item.providerCode ?? ""),
              value: (item) => item.providerName ?? item.providerCode ?? "",
            },
            {
              id: "status",
              label: "Status",
              options: optionsOf(
                list,
                (item) => item.status,
                (value) => statusLook(ON_OFF_LOOKS, value).label
              ),
              value: (item) => item.status,
            },
          ]}
          actions={
            canManage &&
            providers.ok && (
              <Button onClick={() => setEditing("new")}>
                <Plus aria-hidden="true" />
                Register a paybill
              </Button>
            )
          }
          rowActions={
            canManage
              ? (item) => (
                  <RowActions
                    label={`Paybill ${item.shortcode}`}
                    actions={[{ label: "Edit", icon: Pencil, onSelect: () => setEditing(item) }]}
                  />
                )
              : undefined
          }
        />
      )}

      <div className="mt-4 flex flex-col gap-1">
        <h2 className="text-title font-semibold text-psp-ink">Payment providers</h2>
        <p className="text-note text-psp-muted">
          Read-only: a new provider arrives with a release of collection-service.
        </p>
      </div>
      {!providers.ok ? (
        <ServiceErrorNotice error={providers.error} />
      ) : (
        <LocalList
          label="Payment providers"
          empty={{
            title: "No providers",
            body: "Providers arrive with a release of collection-service.",
          }}
          rows={providerList}
          columns={providerColumns}
          getRowId={(item) => item.id}
        />
      )}

      <FormDialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        onDone={(message) => {
          setEditing(null);
          setNotice(message);
          router.refresh();
        }}
        icon={Landmark}
        title={current ? `Paybill ${current.shortcode}` : "Register a paybill"}
        description={
          current
            ? "The provider, type, shortcode and currency are fixed; rename it or change its status."
            : "It starts active. The provider, type, shortcode and currency can't change afterwards."
        }
        submitLabel={current ? "Save paybill" : "Register paybill"}
        successMessage={current ? "Paybill saved" : "Paybill registered"}
        size="wide"
        submit={(form) =>
          current
            ? updatePaybillAction({
                id: current.id,
                name: textOf(form, "name"),
                status: textOf(form, "status"),
                statusDescription: textOf(form, "statusDescription"),
              })
            : createPaybillAction({
                paymentProviderId: idOf(form, "paymentProviderId"),
                accountType: textOf(form, "accountType"),
                shortcode: textOf(form, "shortcode"),
                name: textOf(form, "name"),
                currencyId: idOf(form, "currencyId"),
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
                  options={(providers.ok ? providers.data : []).map((provider) => ({
                    value: provider.id,
                    label: provider.countryName
                      ? `${provider.name} (${provider.countryName})`
                      : provider.name,
                  }))}
                />
                <SelectField
                  label="Type"
                  name="accountType"
                  errors={errors}
                  required
                  defaultValue="PAYBILL"
                  options={ACCOUNT_TYPES.map((value) => ({
                    value,
                    label: accountTypeLabel(value),
                  }))}
                />
                <TextField
                  label="Shortcode"
                  name="shortcode"
                  errors={errors}
                  required
                  inputMode="numeric"
                  maxLength={30}
                  hint="The number customers pay to, e.g. 400200"
                />
                <SelectField
                  label="Currency"
                  name="currencyId"
                  errors={errors}
                  required
                  options={currencies
                    .filter((currency) => !currency.deleted)
                    .map((currency) => ({ value: currency.id, label: currency.currencyCode }))}
                />
              </>
            )}
            <TextField
              label="Name"
              name="name"
              errors={errors}
              defaultValue={current?.name}
              required
              wide={!current}
              maxLength={100}
            />
            {current && (
              <StatusFields
                errors={errors}
                status={current.status}
                note={current.statusDescription}
              />
            )}
          </>
        )}
      </FormDialog>
    </div>
  );
}
