"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Coins, Copy, ExternalLink, ListChecks, ReceiptText, Store, UserRound } from "lucide-react";
import { ListPeriodBar } from "@/components/dashboard/list-period-bar";
import { PeriodStatement, type StatementFigure } from "@/components/dashboard/period-statement";
import { useColumnChoice } from "@/components/data-table/column-choice";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { FilterSelect, ListToolbar } from "@/components/data-table/list-toolbar";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { RowActions } from "@/components/data-table/row-actions";
import { dateSortValue, textSortValue } from "@/components/data-table/sorting";
import { useClientSort } from "@/components/data-table/use-client-sort";
import { Identifier } from "@/components/ui/identifier";
import { statusLook } from "@/lib/status";
import { eatToday } from "@/lib/time";
import { cn } from "@/lib/utils";
import { ServiceErrorNotice } from "@/features/collections/service/components/parts";
import { formatAmount, formatCount, type ServiceError } from "@/features/collections/service/model";
import {
  chargeReportHref,
  PAID_BY,
  PAID_BY_LABELS,
  PAYOUT_STATUS_LOOKS,
  PAYOUT_STATUSES,
  PAYOUT_UUID,
  payoutHref,
  readPayoutTime,
  showPayoutTime,
  type ChargePayer,
  type ChargeQuery,
  type ChargeReport,
  type FilterOption,
  type PayoutChargeRow,
} from "../model";
import { MoneyCell, PayoutStatus } from "./parts";

const none = <span className="text-psp-faint">—</span>;
const plain = (value: string | null | undefined, mono = false) =>
  value ? (
    <span className={cn("truncate text-psp-ink", mono && "font-mono text-note")}>{value}</span>
  ) : (
    none
  );
const paidBy = (row: PayoutChargeRow) =>
  row.paidBy ? (PAID_BY_LABELS[row.paidBy] ?? row.paidBy) : null;

/** One value to a cell; the codes behind each charge wait in the Columns menu. */
const columns: DataColumn<PayoutChargeRow>[] = [
  {
    id: "payout",
    header: "Payout ID",
    pinned: true,
    cell: (row) => <Identifier value={row.payoutPublicId} keep={4} />,
    sortValue: (row) => row.payoutPublicId,
  },
  {
    id: "reference",
    header: "Merchant transaction ID",
    cell: (row) => plain(row.merchantTransactionReference, true),
    sortValue: (row) => textSortValue(row.merchantTransactionReference),
  },
  {
    id: "merchant",
    header: "Merchant",
    cell: (row) =>
      row.merchantTradingName ? (
        <span className="truncate font-semibold text-psp-ink">{row.merchantTradingName}</span>
      ) : (
        none
      ),
    sortValue: (row) => textSortValue(row.merchantTradingName),
  },
  {
    id: "merchantCode",
    header: "Merchant code",
    optional: true,
    cell: (row) => plain(row.merchantCode, true),
    sortValue: (row) => textSortValue(row.merchantCode),
  },
  {
    id: "charge",
    header: "Charge type",
    cell: (row) => plain(row.chargeTypeName ?? row.chargeTypeCode),
    sortValue: (row) => textSortValue(row.chargeTypeName ?? row.chargeTypeCode),
  },
  {
    id: "feePlan",
    header: "Fee plan",
    optional: true,
    cell: (row) => plain(row.feePlanName ?? row.feePlanCode),
    sortValue: (row) => textSortValue(row.feePlanName ?? row.feePlanCode),
  },
  {
    id: "ledger",
    header: "Ledger account",
    optional: true,
    cell: (row) => plain(row.ledgerAccountCode, true),
    sortValue: (row) => textSortValue(row.ledgerAccountCode),
  },
  {
    id: "paidBy",
    header: "Paid by",
    cell: (row) => plain(paidBy(row)),
    sortValue: (row) => textSortValue(paidBy(row)),
  },
  {
    id: "payee",
    header: "Paid to",
    optional: true,
    cell: (row) => plain(row.payeeRef, true),
    sortValue: (row) => textSortValue(row.payeeRef),
  },
  {
    id: "base",
    header: "Charged on",
    className: "text-right tabular-nums",
    cell: (row) => <span className="figures">{formatAmount(row.baseAmount)}</span>,
    sortValue: (row) => (row.baseAmount === null ? null : Number(row.baseAmount)),
  },
  {
    id: "amount",
    header: "Charge",
    className: "text-right tabular-nums",
    cell: (row) => <MoneyCell amount={row.amount} currency={row.currency} />,
    sortValue: (row) => (row.amount === null ? null : Number(row.amount)),
  },
  {
    id: "payoutStatus",
    header: "Payout status",
    cell: (row) => (row.payoutStatus ? <PayoutStatus status={row.payoutStatus} /> : none),
    sortValue: (row) => textSortValue(row.payoutStatus),
  },
  {
    id: "created",
    header: "Created",
    cell: (row) =>
      row.createdAt ? (
        <span className="whitespace-nowrap text-note text-psp-body">
          {showPayoutTime(row.createdAt)}
        </span>
      ) : (
        none
      ),
    sortValue: (row) => dateSortValue(readPayoutTime(row.createdAt)),
  },
];

/** One payer's total: the first currency's amount, with any other currencies counted in the note. */
function payerFigure(
  payer: ChargePayer,
  report: ChargeReport | null,
  unavailable: string
): StatementFigure {
  const base = {
    id: `payer-${payer}`,
    icon: payer === "MERCHANT" ? Store : UserRound,
    hue: payer === "MERCHANT" ? ("violet" as const) : ("amber" as const),
    label: `${PAID_BY_LABELS[payer]} charges`,
  };
  const totals = report?.byPayer?.[payer];
  if (!report || totals === null) return { ...base, value: report ? "Unavailable" : unavailable };
  if (totals === undefined) return { ...base, value: "—", note: "Filtered out" };
  const [first, ...rest] = totals;
  return {
    ...base,
    value: first ? `${first.currency} ${formatAmount(first.amount)}` : "0",
    note: rest.length
      ? `+${rest.length} ${rest.length === 1 ? "currency" : "currencies"}`
      : undefined,
  };
}

/** The report's figures: how many charges match, the total per currency, then each payer's. */
function ChargeFigures({ report, failed }: { report: ChargeReport | null; failed: boolean }) {
  const unavailable = failed ? "Unavailable" : "—";
  const totals = report?.totals ?? [];
  const note = "Every matching row, not just this page";
  const figures: StatementFigure[] = [
    {
      id: "count",
      icon: ListChecks,
      hue: "blue",
      label: "Charges",
      value: report ? formatCount(report.page.total) : unavailable,
      note: "Matching the filters",
    },
    ...(totals.length
      ? totals.map((total): StatementFigure => ({
          id: `total-${total.currency}`,
          icon: Coins,
          hue: "teal",
          label: `Total charged, ${total.currency}`,
          value: `${total.currency} ${formatAmount(total.amount)}`,
          note,
        }))
      : [
          {
            id: "total",
            icon: Coins,
            hue: "teal",
            label: "Total charged",
            value: report ? "0" : unavailable,
            note,
          } satisfies StatementFigure,
        ]),
    ...PAID_BY.map((payer) => payerFigure(payer, report, unavailable)),
  ];
  return <PeriodStatement compact label="Payout charge figures" figures={figures} />;
}

/**
 * The charges payouts carried, across merchants, live from payout-service
 * (`GET /ops/payouts/charges`), laid out like the Collections charges report: the period bar, the
 * figures, one row of filters, then the table. Totals are the service's own, per currency over every matching
 * charge, never added across currencies. Days are EAT, matched on when each charge was recorded.
 */
export function ChargeReportView({
  report,
  error,
  query,
  merchants,
  chargeTypes,
}: {
  report: ChargeReport | null;
  error: ServiceError | null;
  query: ChargeQuery;
  /** Null when the lists couldn't be loaded; the filter then says so. */
  merchants: FilterOption[] | null;
  chargeTypes: FilterOption[] | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [payoutId, setPayoutId] = useState(query.payoutPublicId);
  const rows = report?.page.records ?? [];
  // The service sends no charge ID, and one payout can carry several charges: key by position.
  const keys = new Map(rows.map((row, index) => [row, `${query.page}-${index}`]));
  const [today] = useState(() => eatToday());
  const choice = useColumnChoice("payout-charges", columns);
  const sorted = useClientSort(rows, choice.visible);
  const nextSize = useRef<number | null>(null);
  const filtered = Boolean(
    query.merchantId ||
    query.chargeTypeId ||
    query.paidBy ||
    query.payoutStatus ||
    query.payoutPublicId ||
    query.fromDay
  );

  const go = (change: Partial<ChargeQuery>) =>
    startTransition(() => router.replace(chargeReportHref({ ...query, page: 1, ...change })));
  const refresh = () => startTransition(() => router.refresh());

  // The payout ID applies once typing pauses on a whole UUID (the service takes nothing less).
  const typing = useRef<ReturnType<typeof setTimeout> | null>(null);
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
        all="All charges"
        caption="Every merchant · EAT days, by when the charge was recorded"
        hint="EAT days, when the charge was recorded"
      />
      <ChargeFigures report={report} failed={Boolean(error)} />
      <ListToolbar
        search={{
          value: payoutId,
          onChange: (value) => {
            setPayoutId(value);
            const id = value.trim();
            if (id !== "" && !PAYOUT_UUID.test(id)) return;
            if (typing.current) clearTimeout(typing.current);
            typing.current = setTimeout(() => go({ payoutPublicId: id.toLowerCase() }), 450);
          },
          label: "Show one payout's charges by its payout ID",
          placeholder: "Payout ID",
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
            <FilterSelect
              label="Charge type"
              value={query.chargeTypeId}
              onChange={(value) => go({ chargeTypeId: value })}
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
          </>
        }
        advancedFilters={{
          active: [
            ...(query.paidBy ? ["Paid by"] : []),
            ...(query.payoutStatus ? ["Payout status"] : []),
          ],
          content: (
            <>
              <FilterSelect
                label="Paid by"
                value={query.paidBy}
                onChange={(value) => go({ paidBy: value })}
              >
                <option value="">Anyone</option>
                {PAID_BY.map((value) => (
                  <option key={value} value={value}>
                    {PAID_BY_LABELS[value]}
                  </option>
                ))}
              </FilterSelect>
              <FilterSelect
                label="Payout status"
                value={query.payoutStatus}
                onChange={(value) => go({ payoutStatus: value })}
              >
                <option value="">Any payout status</option>
                {PAYOUT_STATUSES.map((value) => (
                  <option key={value} value={value}>
                    {statusLook(PAYOUT_STATUS_LOOKS, value).label}
                  </option>
                ))}
              </FilterSelect>
            </>
          ),
        }}
        actions={choice.menu}
      />
      {error && <ServiceErrorNotice error={error} onRetry={refresh} />}
      <section
        aria-label="Payout charges"
        aria-busy={pending}
        className={cn(
          "overflow-hidden rounded-xl surface-paper transition-opacity",
          pending && "opacity-60"
        )}
      >
        <DataTable
          columns={choice.visible}
          rows={sorted.rows}
          {...sorted.sorting}
          getRowId={(row) => keys.get(row) ?? row.payoutPublicId}
          label="Payout charges"
          error={!report && error ? "The report could not be loaded." : undefined}
          onRetry={refresh}
          filtered={filtered}
          empty={{
            title: "No charges",
            body: "No payout has carried a charge through payout-service yet.",
          }}
          onRowOpen={(row) => router.push(payoutHref(row.payoutPublicId))}
          rowOpenLabel={(row) =>
            `Open payout ${row.merchantTransactionReference ?? row.payoutPublicId}`
          }
          rowActions={(row) => (
            <RowActions
              label={row.merchantTransactionReference ?? row.payoutPublicId}
              actions={[
                {
                  label: "Open payout",
                  icon: ExternalLink,
                  onSelect: () => router.push(payoutHref(row.payoutPublicId)),
                },
                {
                  label: "Show this payout's charges",
                  icon: ReceiptText,
                  onSelect: () => {
                    setPayoutId(row.payoutPublicId);
                    go({ payoutPublicId: row.payoutPublicId });
                  },
                },
                {
                  label: "Copy payout ID",
                  icon: Copy,
                  onSelect: () => void navigator.clipboard?.writeText(row.payoutPublicId),
                },
              ]}
            />
          )}
          framed={false}
          look="modern"
        />
        {report && (
          <div className="border-t border-psp-divider px-5 py-3">
            <Pagination
              page={query.page}
              pageSize={query.size as PageSize}
              totalItems={report.page.total}
              hint="Sorting a column orders this page only"
              // A size change also asks for page 1: carry the new size into that navigation.
              onPageChange={(to) => {
                const next = { ...query, page: to, size: nextSize.current ?? query.size };
                nextSize.current = null;
                startTransition(() => router.replace(chargeReportHref(next)));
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
