"use client";
import { useCallback, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Coins, Copy, ExternalLink, ListChecks, RefreshCw, Store, UserRound } from "lucide-react";
import { PeriodStatement, type StatementFigure } from "@/components/dashboard/period-statement";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { FilterSelect, ListToolbar } from "@/components/data-table/list-toolbar";
import { Pagination, PAGE_SIZES, type PageSize } from "@/components/data-table/pagination";
import { RowActions } from "@/components/data-table/row-actions";
import { dateSortValue, textSortValue } from "@/components/data-table/sorting";
import { useClientSort } from "@/components/data-table/use-client-sort";
import { DateRangePicker } from "@/components/portal/date-range-picker";
import { AlertBanner } from "@/components/ui/alert-banner";
import { Button } from "@/components/ui/button";
import { ExportButton } from "@/components/ui/export-button";
import { Identifier } from "@/components/ui/identifier";
import { statusLook } from "@/lib/status";
import { cn } from "@/lib/utils";
import { loadChargeReportAction } from "../actions";
import { exportChargeReportAction } from "../charge-report-export-actions";
import {
  formatAmount,
  formatCount,
  CHARGE_PAYERS,
  PAID_BY_LABELS,
  readServiceTime,
  REQUEST_STATUS_LOOKS,
  REQUEST_STATUSES,
  type ChargePayer,
  type ChargeReportPage,
  type ChargeReportQuery,
  type ChargeReportRow,
  type MerchantOption,
  type ServiceError,
} from "../model";
import { ServiceErrorNotice, showTime, statusBadge } from "./parts";
import { RECORD_HREF } from "./service-register";

type Option = { id: number; label: string };

const columns: DataColumn<ChargeReportRow>[] = [
  {
    id: "request",
    header: "Payment request",
    cell: (row) => (
      <span className="flex min-w-0 flex-col">
        <Identifier value={row.paymentRequestPublicId} keep={4} />
        {row.merchantTransactionReference && (
          <span className="font-mono text-caption text-psp-muted">
            {row.merchantTransactionReference}
          </span>
        )}
      </span>
    ),
    sortValue: (row) => textSortValue(row.merchantTransactionReference),
  },
  {
    id: "merchant",
    header: "Merchant",
    cell: (row) =>
      row.merchantTradingName || row.merchantCode ? (
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-semibold text-psp-ink">
            {row.merchantTradingName ?? row.merchantCode}
          </span>
          <span className="font-mono text-caption text-psp-muted">
            {[row.merchantCode, row.serviceCode].filter(Boolean).join(" · ")}
          </span>
        </span>
      ) : (
        "—"
      ),
    sortValue: (row) => textSortValue(row.merchantTradingName),
  },
  {
    id: "chargeType",
    header: "Charge",
    cell: (row) => (
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-psp-ink">
          {row.chargeTypeName ?? row.chargeTypeCode ?? "—"}
        </span>
        <span className="font-mono text-caption text-psp-muted">
          {[row.feePlanCode, row.ledgerAccountCode].filter(Boolean).join(" · ")}
        </span>
      </span>
    ),
    sortValue: (row) => textSortValue(row.chargeTypeName ?? row.chargeTypeCode),
  },
  {
    id: "paidBy",
    header: "Paid by",
    cell: (row) => (row.paidBy ? (PAID_BY_LABELS[row.paidBy] ?? row.paidBy) : "—"),
    sortValue: (row) => textSortValue(row.paidBy),
  },
  {
    id: "baseAmount",
    header: "Charged on",
    className: "text-right tabular-nums",
    cell: (row) => <span className="figures">{formatAmount(row.baseAmount)}</span>,
    sortValue: (row) => (row.baseAmount === null ? null : Number(row.baseAmount)),
  },
  {
    id: "amount",
    header: "Charge",
    className: "text-right tabular-nums",
    cell: (row) => (
      <span className="figures whitespace-nowrap font-semibold">
        {row.currencyCode && (
          <span className="mr-1 text-caption font-normal text-psp-muted">{row.currencyCode}</span>
        )}
        {formatAmount(row.amount)}
      </span>
    ),
    sortValue: (row) => (row.amount === null ? null : Number(row.amount)),
  },
  {
    id: "requestStatus",
    header: "Request status",
    cell: (row) => statusBadge("requests", row.requestStatus),
    sortValue: (row) => row.requestStatus,
  },
  {
    id: "createdAt",
    header: "Created",
    cell: (row) => <span className="whitespace-nowrap">{showTime(row.createdAt)}</span>,
    sortValue: (row) => dateSortValue(readServiceTime(row.createdAt)),
  },
];

/** One payer's total: the first currency's amount, with any other currencies counted in the note. */
function payerFigure(
  payer: ChargePayer,
  page: ChargeReportPage | null,
  unavailable: string
): StatementFigure {
  const label = `${PAID_BY_LABELS[payer]} charges`;
  const base = { id: `payer-${payer}`, icon: payer === "MERCHANT" ? Store : UserRound, label };
  const hue = payer === "MERCHANT" ? ("violet" as const) : ("amber" as const);
  const totals = page?.byPayer?.[payer];
  if (!page || totals === null) return { ...base, hue, value: page ? "Unavailable" : unavailable };
  if (totals === undefined) return { ...base, hue, value: "—", note: "Filtered out" };
  const [first, ...rest] = totals;
  return {
    ...base,
    hue,
    value: first ? `${first.currencyCode} ${formatAmount(first.totalAmount)}` : "0",
    note: rest.length
      ? `+${rest.length} ${rest.length === 1 ? "currency" : "currencies"}`
      : undefined,
  };
}

/** The report's figures: how many charges match, the total per currency, then each payer's. */
function ChargeFigures({ page, failed }: { page: ChargeReportPage | null; failed: boolean }) {
  const unavailable = failed ? "Unavailable" : "—";
  const totals = page?.totals ?? [];
  const figures: StatementFigure[] = [
    {
      id: "count",
      icon: ListChecks,
      hue: "blue",
      label: "Charges",
      value: page ? formatCount(page.totalRecords) : unavailable,
      note: "Matching the filters",
    },
    ...(totals.length
      ? totals.map((total): StatementFigure => ({
          id: `total-${total.currencyCode}`,
          icon: Coins,
          hue: "teal",
          label: `Total charged, ${total.currencyCode}`,
          value: `${total.currencyCode} ${formatAmount(total.totalAmount)}`,
          note: "Every matching row, not just this page",
        }))
      : [
          {
            id: "total",
            icon: Coins,
            hue: "teal",
            label: "Total charged",
            value: page ? "0" : unavailable,
            note: "Every matching row, not just this page",
          } satisfies StatementFigure,
        ]),
    ...CHARGE_PAYERS.map((payer) => payerFigure(payer, page, unavailable)),
  ];
  return <PeriodStatement compact label="Collection charges figures" figures={figures} />;
}

/**
 * The service-charge report from collection-service (`GET /reports/payment-request-charges`):
 * one row per fee priced on a payment request, every merchant, newest first, server-paged. A row
 * opens its payment request.
 */
export function ChargeReport({
  initial,
  initialError,
  initialQuery,
  merchants,
  chargeTypes,
  canExport,
}: {
  initial: ChargeReportPage | null;
  initialError: ServiceError | null;
  initialQuery: ChargeReportQuery;
  /** Null when the lists couldn't be loaded; the filter then says so. */
  merchants: MerchantOption[] | null;
  chargeTypes: Option[] | null;
  canExport: boolean;
}) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [data, setData] = useState(initial);
  const [error, setError] = useState<ServiceError | string | null>(initialError);
  const [pending, startTransition] = useTransition();
  const latest = useRef(0);
  /** The newest query asked for, ahead of the render that shows it. */
  const asked = useRef(initialQuery);

  const load = useCallback((next: ChargeReportQuery) => {
    asked.current = next;
    setQuery(next);
    const ticket = ++latest.current;
    startTransition(async () => {
      const reply = await loadChargeReportAction(next);
      if (ticket !== latest.current) return;
      if (reply.success) {
        setData(reply.data);
        setError(null);
      } else setError(reply.error ?? reply.message);
    });
  }, []);
  const update = (change: Partial<ChargeReportQuery>) =>
    load({ ...asked.current, page: 1, ...change });

  const rows = useMemo(() => data?.records ?? [], [data]);
  const sorted = useClientSort(rows, columns);
  const filtered = Boolean(
    query.merchantId || query.chargeTypeId || query.paidBy || query.requestStatus || query.fromDay
  );

  return (
    <div className="flex flex-col gap-4">
      <ChargeFigures page={data} failed={Boolean(error)} />
      <ListToolbar
        filters={
          <>
            <FilterSelect
              label="Merchant"
              value={query.merchantId}
              onChange={(value) => update({ merchantId: value })}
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
            <FilterSelect
              label="Charge type"
              value={query.chargeTypeId}
              onChange={(value) => update({ chargeTypeId: value })}
            >
              <option value="">
                {chargeTypes === null ? "Charge types unavailable" : "Any charge type"}
              </option>
              {(chargeTypes ?? []).map((type) => (
                <option key={type.id} value={String(type.id)}>
                  {type.label}
                </option>
              ))}
            </FilterSelect>
            <DateRangePicker
              compact
              clearable
              value={{ from: query.fromDay, to: query.toDay }}
              onChange={(range) => update({ fromDay: range.from, toDay: range.to })}
              hint="UTC days, when the charge was priced"
              busy={pending}
            />
            <FilterSelect
              label="Paid by"
              value={query.paidBy}
              onChange={(value) => update({ paidBy: value as ChargeReportQuery["paidBy"] })}
            >
              <option value="">Anyone</option>
              {Object.entries(PAID_BY_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </FilterSelect>
            <FilterSelect
              label="Request status"
              value={query.requestStatus}
              onChange={(value) => update({ requestStatus: value })}
            >
              <option value="">Any request status</option>
              {REQUEST_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {statusLook(REQUEST_STATUS_LOOKS, status).label}
                </option>
              ))}
            </FilterSelect>
          </>
        }
        actions={
          <>
            <Button variant="outline" onClick={() => load(query)} disabled={pending}>
              <RefreshCw aria-hidden="true" className={cn(pending && "animate-spin")} />
              Refresh
            </Button>
            <ExportButton
              exportAction={() => exportChargeReportAction(query)}
              disabled={!canExport}
              iconOnly
            />
          </>
        }
      />

      {error && typeof error === "string" && <AlertBanner tone="danger">{error}</AlertBanner>}
      {error && typeof error !== "string" && (
        <ServiceErrorNotice error={error} onRetry={() => load(query)} />
      )}

      <section aria-label="Charges" className="overflow-hidden rounded-xl surface-paper">
        <DataTable
          columns={columns}
          rows={sorted.rows}
          {...sorted.sorting}
          getRowId={(row) =>
            `${row.paymentRequestPublicId}:${row.chargeTypeCode ?? ""}:${row.createdAt ?? ""}`
          }
          label="Charges"
          loading={!data && pending}
          error={!data && error ? "The report could not be loaded." : undefined}
          onRetry={() => load(query)}
          filtered={filtered}
          onRowOpen={(row) => router.push(RECORD_HREF.requests(row.paymentRequestPublicId))}
          rowActions={(row) => (
            <RowActions
              label={row.paymentRequestPublicId}
              actions={[
                {
                  label: "Open payment request",
                  icon: ExternalLink,
                  onSelect: () => router.push(RECORD_HREF.requests(row.paymentRequestPublicId)),
                },
                {
                  label: "Copy request public ID",
                  icon: Copy,
                  onSelect: () => void navigator.clipboard?.writeText(row.paymentRequestPublicId),
                },
              ]}
            />
          )}
          rowOpenLabel={(row) => `Open payment request ${row.paymentRequestPublicId}`}
          framed={false}
          look="modern"
        />
        {data && (
          <div className="border-t border-psp-divider px-5 py-3">
            <Pagination
              page={query.page}
              pageSize={
                (PAGE_SIZES as readonly number[]).includes(query.pageSize)
                  ? (query.pageSize as PageSize)
                  : 25
              }
              totalItems={data.totalRecords}
              // A size change also asks for page 1: the newest query already has the new size.
              onPageChange={(page) => load({ ...asked.current, page })}
              onPageSizeChange={(size) => update({ pageSize: size })}
            />
          </div>
        )}
      </section>
    </div>
  );
}
