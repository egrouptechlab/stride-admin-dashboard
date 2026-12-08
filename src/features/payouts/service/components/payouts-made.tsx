"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BadgeCheck, Banknote, Copy, ExternalLink, Receipt, Store } from "lucide-react";
import { ListPeriodBar } from "@/components/dashboard/list-period-bar";
import { PeriodStatement, type StatementFigure } from "@/components/dashboard/period-statement";
import { useColumnChoice } from "@/components/data-table/column-choice";
import { DataTable } from "@/components/data-table/data-table";
import { FilterSelect, ListToolbar, ToolbarInput } from "@/components/data-table/list-toolbar";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { RowActions } from "@/components/data-table/row-actions";
import { useClientSort } from "@/components/data-table/use-client-sort";
import { formatMoney } from "@/lib/money";
import { eatToday } from "@/lib/time";
import { cn } from "@/lib/utils";
import { formatCount, type ServiceError } from "@/features/collections/service/model";
import { ServiceErrorNotice } from "@/features/collections/service/components/parts";
import {
  DESTINATION_LABELS,
  DESTINATION_TYPES,
  PAYOUT_TYPE_LABELS,
  PAYOUT_TYPES,
  payoutHref,
  payoutsMadeHref,
  type FilterOption,
  type MadeReport,
  type MadeTotal,
  type PayoutQuery,
} from "../model";
import { madeColumns } from "./parts";

/**
 * One money card from the service's per-currency totals: the first currency, the others named
 * in the note. A dash while the service sends no totals: the portal never adds up a page.
 */
function totalFigure(
  totals: MadeTotal[] | null,
  pick: (total: MadeTotal) => string | null
): Pick<StatementFigure, "value" | "note"> {
  if (!totals) return { value: "—" };
  const [main, ...others] = totals.filter((total) => pick(total) !== null);
  if (!main) return { value: totals.length ? "—" : "None" };
  return {
    value: formatMoney(pick(main)!, main.currency),
    note: others.length
      ? `Also ${others.map((total) => formatMoney(pick(total)!, total.currency)).join(", ")}`
      : undefined,
  };
}

/**
 * Payouts made: every merchant's paid payouts, live from payout-service
 * (`GET /ops/payouts?status=SUCCESS`), laid out like Received payments: the period bar, the
 * figures, one row of filters, then the table. The URL carries the filters. Days are the EAT
 * days the payouts were paid; the money cards are the service's totals over every match.
 */
export function PayoutsMade({
  report,
  error,
  query,
  merchants,
}: {
  report: MadeReport | null;
  error: ServiceError | null;
  query: PayoutQuery;
  merchants: FilterOption[] | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [reference, setReference] = useState(query.merchantTransactionId);
  const [account, setAccount] = useState(query.payoutAccountIdentifier);
  const [today] = useState(() => eatToday());
  const columns = useColumnChoice("payouts-made", madeColumns);
  const page = report?.page ?? null;
  const sorted = useClientSort(page?.records ?? [], columns.visible);
  const nextSize = useRef<number | null>(null);
  const totals = report?.totals ?? null;
  const filtered = Boolean(
    query.destinationType ||
    query.payoutType ||
    query.merchantId ||
    query.payoutAccountIdentifier ||
    query.merchantTransactionId ||
    query.fromDay
  );

  const go = (change: Partial<PayoutQuery>) =>
    startTransition(() => router.replace(payoutsMadeHref({ ...query, page: 1, ...change })));
  const refresh = () => startTransition(() => router.refresh());

  const typing = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typed = (change: Partial<PayoutQuery>) => {
    if (typing.current) clearTimeout(typing.current);
    typing.current = setTimeout(() => go(change), 450);
  };
  useEffect(
    () => () => {
      if (typing.current) clearTimeout(typing.current);
    },
    []
  );

  return (
    <div className="flex flex-col gap-4">
      <ListPeriodBar
        range={{ fromDay: query.fromDay, toDay: query.toDay }}
        today={today}
        onChange={(range) => go(range)}
        onRefresh={refresh}
        busy={pending}
        all="All payouts made"
        caption="Every merchant · EAT days, by when the payout was paid"
        hint="EAT days, when the payout was paid"
      />
      <PeriodStatement
        compact
        label="Payouts made figures"
        figures={[
          {
            id: "made",
            icon: BadgeCheck,
            hue: "teal",
            label: "Payouts made",
            value: page ? formatCount(page.total) : error ? "Unavailable" : "—",
          },
          {
            id: "paid",
            icon: Banknote,
            hue: "blue",
            label: "Paid out",
            ...totalFigure(totals, (total) => total.amount),
          },
          {
            id: "merchantCharges",
            icon: Store,
            hue: "violet",
            label: "Merchant charges",
            ...totalFigure(totals, (total) => total.merchantCharges),
          },
          {
            id: "customerCharges",
            icon: Receipt,
            hue: "amber",
            label: "Customer charges",
            ...totalFigure(totals, (total) => total.customerCharges),
          },
        ]}
      />
      <ListToolbar
        search={{
          value: reference,
          onChange: (value) => {
            setReference(value);
            typed({ merchantTransactionId: value.trim() });
          },
          label: "Find a payout by the merchant's transaction ID",
          placeholder: "Merchant transaction ID",
        }}
        filters={
          <>
            <FilterSelect
              label="Merchant"
              value={query.merchantId}
              onChange={(value) => go({ merchantId: value })}
            >
              <option value="">
                {merchants === null ? "Merchants unavailable" : "Any merchant"}
              </option>
              {(merchants ?? []).map((merchant) => (
                <option key={merchant.id} value={String(merchant.id)}>
                  {merchant.label}
                </option>
              ))}
            </FilterSelect>
          </>
        }
        advancedFilters={{
          active: [
            ...(query.payoutType ? ["Type"] : []),
            ...(query.destinationType ? ["Paid to"] : []),
            ...(account || query.payoutAccountIdentifier ? ["Source account"] : []),
          ],
          content: (
            <>
              <FilterSelect
                label="Type"
                value={query.payoutType}
                onChange={(value) => go({ payoutType: value })}
              >
                <option value="">Any type</option>
                {PAYOUT_TYPES.map((value) => (
                  <option key={value} value={value}>
                    {PAYOUT_TYPE_LABELS[value]}
                  </option>
                ))}
              </FilterSelect>
              <FilterSelect
                label="Paid to"
                value={query.destinationType}
                onChange={(value) => go({ destinationType: value })}
              >
                <option value="">Any destination</option>
                {DESTINATION_TYPES.map((value) => (
                  <option key={value} value={value}>
                    {DESTINATION_LABELS[value]}
                  </option>
                ))}
              </FilterSelect>
              <ToolbarInput
                label="Source account"
                value={account}
                onChange={(value) => {
                  setAccount(value);
                  typed({ payoutAccountIdentifier: value.trim() });
                }}
                inputMode="numeric"
                maxLength={60}
                mono
                className="w-40"
              />
            </>
          ),
        }}
        actions={columns.menu}
      />
      {error && <ServiceErrorNotice error={error} onRetry={refresh} />}
      <section
        aria-label="Payouts made"
        aria-busy={pending}
        className={cn(
          "overflow-hidden rounded-xl surface-paper transition-opacity",
          pending && "opacity-60"
        )}
      >
        <DataTable
          columns={columns.visible}
          rows={sorted.rows}
          {...sorted.sorting}
          getRowId={(row) => row.payoutId}
          label="Payouts made"
          error={!page && error ? "Payouts made could not be loaded." : undefined}
          onRetry={refresh}
          filtered={filtered}
          empty={{
            title: "No payouts made",
            body: "Paid payouts appear here once the provider confirms them.",
          }}
          onRowOpen={(row) => router.push(payoutHref(row.payoutId))}
          rowOpenLabel={(row) => `Open payout ${row.merchantTransactionId ?? row.payoutId}`}
          rowActions={(row) => (
            <RowActions
              label={row.merchantTransactionId ?? row.payoutId}
              actions={[
                {
                  label: "Open payout",
                  icon: ExternalLink,
                  onSelect: () => router.push(payoutHref(row.payoutId)),
                },
                {
                  label: "Copy payout ID",
                  icon: Copy,
                  onSelect: () => void navigator.clipboard?.writeText(row.payoutId),
                },
                ...(row.providerTransactionId
                  ? [
                      {
                        label: "Copy provider transaction ID",
                        icon: Copy,
                        onSelect: () =>
                          void navigator.clipboard?.writeText(row.providerTransactionId!),
                      },
                    ]
                  : []),
              ]}
            />
          )}
          framed={false}
          look="modern"
        />
        {page && (
          <div className="border-t border-psp-divider px-5 py-3">
            <Pagination
              page={query.page}
              pageSize={query.size as PageSize}
              totalItems={page.total}
              hint="Sorting a column orders this page only"
              onPageChange={(to) => {
                const next = { ...query, page: to, size: nextSize.current ?? query.size };
                nextSize.current = null;
                startTransition(() => router.replace(payoutsMadeHref(next)));
              }}
              onPageSizeChange={(to) => {
                nextSize.current = to;
              }}
            />
          </div>
        )}
      </section>
    </div>
  );
}
