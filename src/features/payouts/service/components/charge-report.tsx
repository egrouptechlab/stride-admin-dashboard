"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Copy, ExternalLink, Receipt, ReceiptText, Wallet } from "lucide-react";
import { PeriodBar, RefreshButton } from "@/components/dashboard/dashboard-parts";
import { PeriodStatement } from "@/components/dashboard/period-statement";
import { useColumnChoice } from "@/components/data-table/column-choice";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { FilterSelect, ListToolbar, ToolbarInput } from "@/components/data-table/list-toolbar";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { RowActions } from "@/components/data-table/row-actions";
import { dateSortValue, textSortValue } from "@/components/data-table/sorting";
import { useClientSort } from "@/components/data-table/use-client-sort";
import { DateRangePicker } from "@/components/portal/date-range-picker";
import { formatMoney } from "@/lib/money";
import { statusLook } from "@/lib/status";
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
  showPayoutTime,
  type ChargeQuery,
  type ChargeReport,
  type PayoutChargeRow,
} from "../model";
import { PayoutStatus } from "./parts";

const none = <span className="text-psp-muted">—</span>;
const plain = (value: string | null) =>
  value ? <span className="whitespace-nowrap text-psp-ink">{value}</span> : none;
const mono = (value: string | null) =>
  value ? (
    <span className="whitespace-nowrap font-mono text-note font-semibold text-psp-ink">
      {value}
    </span>
  ) : (
    none
  );
const amount = (value: string | null) => formatAmount(value);
const amountSort = (value: string | null) => (value === null ? null : Number(value));
const chargeType = (row: PayoutChargeRow) => row.chargeTypeName ?? row.chargeTypeCode;
const feePlan = (row: PayoutChargeRow) => row.feePlanName ?? row.feePlanCode;
const paidBy = (row: PayoutChargeRow) =>
  row.paidBy ? (PAID_BY_LABELS[row.paidBy] ?? row.paidBy) : null;

/** One value per cell: when, which payout, whose, what charge, who paid, and how much. */
const chargeColumns: DataColumn<PayoutChargeRow>[] = [
  {
    id: "created",
    header: "Charged",
    cell: (row) => (
      <span className="whitespace-nowrap text-note text-psp-body">
        {showPayoutTime(row.createdAt)}
      </span>
    ),
    sortValue: (row) => dateSortValue(row.createdAt),
  },
  {
    id: "reference",
    header: "Merchant transaction ID",
    pinned: true,
    cell: (row) => mono(row.merchantTransactionReference),
    sortValue: (row) => textSortValue(row.merchantTransactionReference),
  },
  {
    id: "payoutId",
    optional: true,
    header: "Payout ID",
    cell: (row) => mono(row.payoutPublicId),
    sortValue: (row) => textSortValue(row.payoutPublicId),
  },
  {
    id: "merchant",
    header: "Merchant",
    cell: (row) => plain(row.merchantTradingName),
    sortValue: (row) => textSortValue(row.merchantTradingName),
  },
  {
    id: "merchantCode",
    optional: true,
    header: "Merchant code",
    cell: (row) => mono(row.merchantCode),
    sortValue: (row) => textSortValue(row.merchantCode),
  },
  {
    id: "service",
    optional: true,
    header: "Service code",
    cell: (row) => mono(row.serviceCode),
    sortValue: (row) => textSortValue(row.serviceCode),
  },
  {
    id: "chargeType",
    header: "Charge type",
    cell: (row) => plain(chargeType(row)),
    sortValue: (row) => textSortValue(chargeType(row)),
  },
  {
    id: "feePlan",
    optional: true,
    header: "Fee plan",
    cell: (row) => plain(feePlan(row)),
    sortValue: (row) => textSortValue(feePlan(row)),
  },
  {
    id: "paidBy",
    header: "Paid by",
    cell: (row) => plain(paidBy(row)),
    sortValue: (row) => textSortValue(paidBy(row)),
  },
  {
    id: "base",
    optional: true,
    header: "Charged on",
    className: "figures text-right tabular-nums",
    cell: (row) => amount(row.baseAmount),
    sortValue: (row) => amountSort(row.baseAmount),
  },
  {
    id: "amount",
    header: "Charge",
    className: "figures text-right tabular-nums",
    cell: (row) => amount(row.amount),
    sortValue: (row) => amountSort(row.amount),
  },
  {
    id: "currency",
    header: "Currency",
    cell: (row) => row.currency ?? "—",
    sortValue: (row) => textSortValue(row.currency),
  },
  {
    id: "payoutStatus",
    header: "Payout status",
    cell: (row) => (row.payoutStatus ? <PayoutStatus status={row.payoutStatus} /> : none),
    sortValue: (row) => textSortValue(row.payoutStatus),
  },
  {
    id: "ledger",
    optional: true,
    header: "Ledger account",
    cell: (row) => mono(row.ledgerAccountCode),
    sortValue: (row) => textSortValue(row.ledgerAccountCode),
  },
  {
    id: "payee",
    optional: true,
    header: "Payee",
    cell: (row) => mono(row.payeeRef),
    sortValue: (row) => textSortValue(row.payeeRef),
  },
];

/**
 * The charges payouts carried, across merchants, live from payout-service
 * (`GET /ops/payouts/charges`). The cards show the service's own totals per currency over every
 * matching charge, not just this page, and never add currencies together. Days are EAT, matched
 * on when each charge was recorded.
 */
export function ChargeReportView({
  report,
  error,
  query,
}: {
  report: ChargeReport | null;
  error: ServiceError | null;
  query: ChargeQuery;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [payoutId, setPayoutId] = useState(query.payoutPublicId);
  const [merchant, setMerchant] = useState(query.merchantId);
  const [chargeTypeId, setChargeTypeId] = useState(query.chargeTypeId);
  const rows = report?.page.records ?? [];
  // The service sends no charge ID, and one payout can carry several charges: key by position.
  const keys = new Map(rows.map((row, index) => [row, `${query.page}-${index}`]));
  const sorted = useClientSort(rows, chargeColumns);
  const choice = useColumnChoice("Payout charges", chargeColumns);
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

  // Typed filters apply when typing pauses, and only once they are something the service takes.
  const typing = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typed = (change: Partial<ChargeQuery>) => {
    if (typing.current) clearTimeout(typing.current);
    typing.current = setTimeout(() => go(change), 450);
  };
  useEffect(
    () => () => {
      if (typing.current) clearTimeout(typing.current);
    },
    []
  );
  const whole = (value: string) => value === "" || /^\d{1,18}$/.test(value);

  const totals = report?.totals ?? [];
  const totalNote = filtered ? "Every page, these filters" : "Every page";

  return (
    <div className="flex flex-col gap-4">
      <PeriodBar
        groupLabel="Charged between"
        icon={ReceiptText}
        label={query.fromDay ? `${query.fromDay} to ${query.toDay}` : "All dates"}
        against=""
        caption="All merchants · EAT days"
        controls={
          <div className="flex flex-wrap items-center gap-2">
            <DateRangePicker
              compact
              clearable
              value={{ from: query.fromDay, to: query.toDay }}
              onChange={(range) => go({ fromDay: range.from, toDay: range.to })}
              hint="the day each charge was recorded (EAT)"
              busy={pending}
            />
            <RefreshButton onClick={() => startTransition(() => router.refresh())} busy={pending} />
          </div>
        }
      />
      <PeriodStatement
        label="Charge figures"
        figures={[
          {
            id: "count",
            icon: Receipt,
            hue: "blue",
            label: "Charges",
            value: report ? formatCount(report.page.total) : "—",
            note: filtered ? "Matching the filters below" : "Every charge recorded",
          },
          ...(report && totals.length === 0
            ? [
                {
                  id: "total",
                  icon: Wallet,
                  hue: "teal" as const,
                  label: "Total charged",
                  value: "—",
                  note: filtered ? "None for these filters" : "None yet",
                },
              ]
            : (report ? totals : [{ currency: "", amount: "" }]).map((total) => ({
                id: `total-${total.currency || "none"}`,
                icon: Wallet,
                hue: "teal" as const,
                label: total.currency ? `Total charged, ${total.currency}` : "Total charged",
                value: report ? formatMoney(total.amount, total.currency) : "—",
                note: report ? totalNote : undefined,
              }))),
        ]}
      />
      <ListToolbar
        search={{
          value: payoutId,
          onChange: (value) => {
            setPayoutId(value);
            const id = value.trim();
            if (id === "" || PAYOUT_UUID.test(id)) typed({ payoutPublicId: id.toLowerCase() });
          },
          label: "Show one payout's charges by its payout ID",
          placeholder: "Payout ID",
        }}
        actions={choice.menu}
        filters={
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
              <option value="">Any status</option>
              {PAYOUT_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {statusLook(PAYOUT_STATUS_LOOKS, value).label}
                </option>
              ))}
            </FilterSelect>
            <ToolbarInput
              label="Merchant ID"
              value={merchant}
              onChange={(value) => {
                setMerchant(value);
                if (whole(value.trim())) typed({ merchantId: value.trim() });
              }}
              inputMode="numeric"
              maxLength={18}
              mono
              className="w-36"
            />
            <ToolbarInput
              label="Charge type ID"
              value={chargeTypeId}
              onChange={(value) => {
                setChargeTypeId(value);
                if (whole(value.trim())) typed({ chargeTypeId: value.trim() });
              }}
              inputMode="numeric"
              maxLength={18}
              mono
              className="w-36"
            />
          </>
        }
      />
      {error && <ServiceErrorNotice error={error} onRetry={() => router.refresh()} />}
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
          error={!report && error ? "The payout charges could not be loaded." : undefined}
          onRetry={() => router.refresh()}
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
