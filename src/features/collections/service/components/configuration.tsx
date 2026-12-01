"use client";
import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Globe, Power, PowerOff, Receipt, Wallet } from "lucide-react";
import { PeriodStatement } from "@/components/dashboard/period-statement";
import type { DataColumn } from "@/components/data-table/data-table";
import { RowActions } from "@/components/data-table/row-actions";
import { textSortValue } from "@/components/data-table/sorting";
import { FormBanner } from "@/components/ui/form-banner";
import { StatusBadge } from "@/components/ui/status-badge";
import { dateColumns } from "../../config/components/columns";
import { LocalList } from "../../config/components/list-kit";
import {
  ReferenceToggleDialog,
  referenceLabel,
  type ReferenceTarget,
} from "../../config/components/reference-toggles";
import type { ServiceRead } from "../api";
import { formatCount, type ChargeType, type Country, type Currency } from "../model";
import { ServiceErrorNotice } from "./parts";
import { useConfigService } from "../../config/components/config-service";

/** A titled list, or the service's error for it. */
function Section<T>({
  title,
  note,
  read,
  children,
}: {
  title: string;
  note: string;
  read: ServiceRead<T[]>;
  children: (rows: T[]) => ReactNode;
}) {
  return (
    <section aria-labelledby={`${title}-heading`} className="flex min-w-0 flex-col gap-2.5">
      <div>
        <h2 id={`${title}-heading`} className="font-heading text-title font-bold text-psp-ink">
          {title}
        </h2>
        <p className="text-note text-psp-muted">{note}</p>
      </div>
      {read.ok ? children(read.data) : <ServiceErrorNotice error={read.error} />}
    </section>
  );
}

const ON_OFF = (yes: string, no: string) => [
  { value: "on", label: yes },
  { value: "off", label: no },
];

/**
 * A service's reference data (collection-service's, or payout-service's under Payouts): the countries it serves and the currencies it knows, each
 * switchable by those who manage providers; charge types have their own page. Each table reads its
 * own endpoint.
 */
export function Configuration({
  chargeTypes,
  countries,
  currencies,
  canManage,
}: {
  chargeTypes: ServiceRead<ChargeType[]>;
  countries: ServiceRead<Country[]>;
  currencies: ServiceRead<Currency[]>;
  canManage: boolean;
}) {
  const count = <T,>(read: ServiceRead<T[]>, keep: (item: T) => boolean) =>
    read.ok
      ? `${formatCount(read.data.filter(keep).length)} of ${formatCount(read.data.length)}`
      : "—";

  const config = useConfigService();
  const section = config.payout ? "Payouts" : "Collections";
  const router = useRouter();
  const [target, setTarget] = useState<ReferenceTarget | null>(null);
  const [notice, setNotice] = useState("");

  const countryColumns: DataColumn<Country>[] = [
    {
      id: "name",
      header: "Country",
      cell: (item) => (
        <span className="flex min-w-0 flex-col">
          <span className="font-semibold text-psp-ink">{item.name ?? item.countryCode}</span>
          <span className="font-mono text-caption text-psp-muted">
            {[item.countryCode, item.alpha3Code].filter(Boolean).join(" · ")}
          </span>
        </span>
      ),
      sortValue: (item) => textSortValue(item.name ?? item.countryCode),
    },
    {
      id: "dial",
      header: "Dial code",
      className: "figures",
      cell: (item) => (item.dialCode ? `+${item.dialCode}` : "—"),
      sortValue: (item) => textSortValue(item.dialCode),
    },
    {
      id: "status",
      header: "Status",
      cell: (item) => (
        <StatusBadge tone={item.enabled ? "success" : "neutral"}>
          {item.enabled ? "Enabled" : "Disabled"}
        </StatusBadge>
      ),
      sortValue: (item) => item.enabled,
    },
    ...dateColumns<Country>(
      (item) => item.createdAt,
      (item) => item.updatedAt
    ),
  ];
  const currencyColumns: DataColumn<Currency>[] = [
    {
      id: "code",
      header: "Currency",
      cell: (item) => (
        <span className="flex min-w-0 flex-col">
          <span className="font-mono text-note font-semibold text-psp-ink">
            {item.currencyCode}
          </span>
          <span className="text-caption text-psp-muted">{item.name ?? "—"}</span>
        </span>
      ),
      sortValue: (item) => textSortValue(item.currencyCode),
    },
    {
      id: "status",
      header: "Status",
      cell: (item) => (
        <StatusBadge tone={item.deleted ? "neutral" : "success"}>
          {item.deleted ? "Deleted" : "In use"}
        </StatusBadge>
      ),
      sortValue: (item) => !item.deleted,
    },
    ...dateColumns<Currency>(
      (item) => item.createdAt,
      (item) => item.updatedAt
    ),
  ];

  return (
    <div className="flex flex-col gap-6">
      <PeriodStatement
        label="Configuration figures"
        figures={[
          {
            id: "charge-types",
            icon: Receipt,
            hue: "blue",
            label: "Active charge types",
            value: count(chargeTypes, (item) => item.status === "ACTIVE"),
            note: chargeTypes.ok ? `Managed under ${section} → Charge types` : "Unavailable",
            warn: !chargeTypes.ok,
          },
          {
            id: "countries",
            icon: Globe,
            hue: "teal",
            label: "Countries enabled",
            value: count(countries, (item) => item.enabled),
            note: countries.ok
              ? countries.data
                  .filter((item) => item.enabled)
                  .map((item) => item.name ?? item.countryCode)
                  .join(", ") || "None enabled"
              : "Unavailable",
            warn: !countries.ok,
          },
          {
            id: "currencies",
            icon: Wallet,
            hue: "violet",
            label: "Currencies in use",
            value: count(currencies, (item) => !item.deleted),
            note: currencies.ok ? "Not marked deleted" : "Unavailable",
            warn: !currencies.ok,
          },
        ]}
      />

      <FormBanner tone="success">{notice}</FormBanner>
      <div className="flex flex-col gap-8">
        <Section
          title="Countries"
          note={
            config.payout
              ? "Where payout-service can pay out; only enabled countries take payouts"
              : "Where collection-service can collect; only enabled countries take payments"
          }
          read={countries}
        >
          {(rows) => (
            <LocalList
              label="Countries"
              empty={{ title: "No countries", body: `${config.label} has no countries set up.` }}
              rows={[...rows].sort((a, b) => Number(b.enabled) - Number(a.enabled))}
              columns={countryColumns}
              getRowId={(item) => item.id}
              search={{
                label: "Search countries",
                placeholder: "Name or code",
                text: (item) => [item.name, item.countryCode, item.alpha3Code].join(" "),
              }}
              filters={[
                {
                  id: "status",
                  label: "Status",
                  options: ON_OFF("Enabled", "Disabled"),
                  value: (item) => (item.enabled ? "on" : "off"),
                },
              ]}
              rowActions={
                canManage
                  ? (item) => {
                      const name = item.name ?? item.countryCode;
                      return (
                        <RowActions
                          label={name}
                          actions={[
                            {
                              label: referenceLabel("country", item.enabled),
                              icon: item.enabled ? PowerOff : Power,
                              destructive: item.enabled,
                              onSelect: () =>
                                setTarget({ kind: "country", id: item.id, name, on: item.enabled }),
                            },
                          ]}
                        />
                      );
                    }
                  : undefined
              }
            />
          )}
        </Section>

        <Section
          title="Currencies"
          note={`The currencies fee plans and ${config.payout ? "payouts" : "payments"} can be in`}
          read={currencies}
        >
          {(rows) => (
            <LocalList
              label="Currencies"
              empty={{
                title: "No currencies",
                body: `${config.label} has no currencies set up.`,
              }}
              rows={rows}
              columns={currencyColumns}
              getRowId={(item) => item.id}
              search={{
                label: "Search currencies",
                placeholder: "Code or name",
                text: (item) => `${item.currencyCode} ${item.name ?? ""}`,
              }}
              filters={[
                {
                  id: "status",
                  label: "Status",
                  options: ON_OFF("In use", "Deleted"),
                  value: (item) => (item.deleted ? "off" : "on"),
                },
              ]}
              rowActions={
                canManage
                  ? (item) => (
                      <RowActions
                        label={item.currencyCode}
                        actions={[
                          {
                            label: referenceLabel("currency", !item.deleted),
                            icon: item.deleted ? Power : PowerOff,
                            destructive: !item.deleted,
                            onSelect: () =>
                              setTarget({
                                kind: "currency",
                                id: item.id,
                                name: item.currencyCode,
                                on: !item.deleted,
                              }),
                          },
                        ]}
                      />
                    )
                  : undefined
              }
            />
          )}
        </Section>
      </div>

      <ReferenceToggleDialog
        target={target}
        onClose={() => setTarget(null)}
        onDone={(message) => {
          setTarget(null);
          setNotice(message);
          router.refresh();
        }}
      />
    </div>
  );
}
