"use client";
import { feeSums } from "@/lib/money-cards";
import { useRouter } from "next/navigation";
import {
  ArrowUpFromLine,
  Banknote,
  CircleCheck,
  CircleX,
  ExternalLink,
  FileQuestionMark,
  Hourglass,
  Receipt,
  X,
} from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { toolbarSelectClass } from "@/components/data-table/list-toolbar";
import { RegisterLayout } from "@/components/data-table/register-layout";
import { RowActions } from "@/components/data-table/row-actions";
import { serverSortable } from "@/components/data-table/sorting";
import { usePagedList } from "@/components/data-table/use-paged-list";
import { DateRangePicker } from "@/components/portal/date-range-picker";
import { Money } from "@/components/ui/money";
import { StatusBadge } from "@/components/ui/status-badge";
import { statusLook } from "@/lib/status";
import { formatDateTime } from "@/lib/time";
import { loadPayoutsPageAction } from "../actions";
import {
  DESTINATION_TYPE_LABELS,
  ORIGIN_LABELS,
  PAYOUT_LOOKS,
  PAYOUT_SORT_FIELDS,
  PURPOSE_LABELS,
  RAIL_LABELS,
  labelOf,
  originHref,
  payoutHref,
  type PayoutListQuery,
  type PayoutOptions,
  type PayoutPage,
  type PayoutSummary,
} from "../model";

/** Payouts on their way: everything that hasn't ended. */
const IN_PROGRESS = [
  "RECEIVED",
  "VALIDATED",
  "FUNDS_RESERVED",
  "PENDING_APPROVAL",
  "APPROVED",
  "SUBMITTED",
  "UNKNOWN",
];

const columns: DataColumn<PayoutSummary>[] = [
  {
    id: "payout",
    header: "Payout · merchant",
    cell: (row) => (
      <span className="flex flex-col">
        <span className="font-mono text-[13px] font-semibold">{row.clientReference}</span>
        <span className="text-[12.5px] text-psp-body">{row.merchantName}</span>
      </span>
    ),
  },
  {
    id: "status",
    header: "Status",
    cell: (row) => {
      const look = statusLook(PAYOUT_LOOKS, row.status);
      return (
        <span className="inline-flex flex-col items-start gap-1">
          <StatusBadge tone={look.tone}>{look.label}</StatusBadge>
          {row.failureCode && (
            <span className="font-mono text-[12px] text-psp-danger">{row.failureCode}</span>
          )}
        </span>
      );
    },
  },
  {
    id: "recipient",
    header: "Recipient",
    cell: (row) => (
      <span className="flex flex-col">
        <span className="font-semibold">{row.recipientName}</span>
        <span className="text-[12.5px] whitespace-nowrap text-psp-body">
          <span className="font-mono">{row.destinationMasked}</span>
          {row.destinationInstitution && ` · ${row.destinationInstitution}`}
        </span>
      </span>
    ),
  },
  {
    id: "rail",
    header: "Rail · provider",
    cell: (row) =>
      row.rail ? (
        <span className="flex flex-col">
          <span className="whitespace-nowrap">{labelOf(RAIL_LABELS, row.rail)}</span>
          <span className="text-[12.5px] text-psp-body">{row.provider?.name}</span>
        </span>
      ) : (
        <span className="text-[13px] text-psp-muted">Not sent yet</span>
      ),
  },
  {
    id: "purpose",
    header: "Purpose · origin",
    cell: (row) => (
      <span className="flex flex-col">
        <span>{labelOf(PURPOSE_LABELS, row.purpose)}</span>
        <span className="text-[12.5px] whitespace-nowrap text-psp-body">
          {labelOf(ORIGIN_LABELS, row.originSystem)}
        </span>
      </span>
    ),
  },
  {
    id: "amount",
    header: "Amount",
    className: "text-right",
    cell: (row) => <Money amount={row.amount} currency={row.currency} className="font-semibold" />,
  },
  {
    id: "fee",
    header: "Fee",
    className: "text-right",
    cell: (row) => <Money amount={row.feeAmount} currency={row.currency} />,
  },
  {
    id: "debit",
    header: "Total debit",
    className: "text-right",
    cell: (row) => <Money amount={row.totalDebit} currency={row.currency} />,
  },
  {
    id: "created",
    header: "Created",
    cell: (row) => <span className="whitespace-nowrap">{formatDateTime(row.createdAt)}</span>,
  },
];

function Select<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T | undefined;
  options: readonly (readonly [T, string])[];
  onChange: (value: T | undefined) => void;
}) {
  return (
    <label>
      <span className="sr-only">{label}</span>
      <select
        className={toolbarSelectClass}
        value={value ?? ""}
        onChange={(event) => {
          const raw = event.target.value;
          const match = options.find(([key]) => String(key) === raw);
          onChange(match?.[0]);
        }}
      >
        <option value="">{label}</option>
        {options.map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Any filter on, so the money cards say they follow them. */
const payoutsFiltered = (query: PayoutListQuery) =>
  Boolean(
    query.status ||
    query.merchantId ||
    query.rail ||
    query.destinationType ||
    query.originSystem ||
    query.purpose ||
    query.providerId ||
    query.batchId ||
    query.currency ||
    query.failureCode ||
    query.search ||
    query.fromDay
  );

const sum = (totals: Record<string, number>, keys?: readonly string[]) =>
  Object.entries(totals)
    .filter(([key]) => !keys || keys.includes(key))
    .reduce((total, [, count]) => total + count, 0);

/**
 * PAY-01 payouts list: money out on every rail, newest first, server-paged and filtered.
 * Read-only; approvals, status queries and retries come with PAY-03 and PAY-04.
 */
export function PayoutsRegister({
  initial,
  initialQuery,
  options,
}: {
  initial: PayoutPage;
  initialQuery: PayoutListQuery;
  options: PayoutOptions;
}) {
  const router = useRouter();
  const list = usePagedList(initial, initialQuery, loadPayoutsPageAction);
  const { query } = list;
  const page = list.data as PayoutPage;
  const totals = page.totals ?? {};
  const entries = <T extends Record<string, string>>(labels: T) =>
    Object.entries(labels) as [keyof T & string, string][];
  return (
    <RegisterLayout
      stats={[
        { icon: ArrowUpFromLine, value: sum(totals), label: "Payouts" },
        {
          icon: CircleCheck,
          value: totals.SUCCESS ?? 0,
          label: "Paid",
          tone: "success",
          active: query.status === "SUCCESS",
        },
        { icon: Hourglass, value: sum(totals, IN_PROGRESS), label: "In progress", tone: "warning" },
        {
          icon: CircleX,
          value: sum(totals, ["FAILED", "RETURNED"]),
          label: "Failed or returned",
          tone: "danger",
        },
      ]}
      money={{
        filtered: payoutsFiltered(query),
        items: [
          {
            icon: Banknote,
            label: "Paid out",
            sums: page.money.paid,
            noun: "payouts",
            tone: "success",
          },
          {
            icon: Receipt,
            label: "Fees charged",
            sums: feeSums(page.money.total),
            noun: "payouts",
          },
          {
            icon: Hourglass,
            label: "In flight",
            sums: page.money.in_flight,
            noun: "payouts",
            tone: "warning",
          },
        ],
      }}
      toolbar={{
        search: {
          value: query.search ?? "",
          onChange: (search) => list.filter({ search }),
          label: "Search payouts",
          placeholder: "Search by client reference, payout id or receipt",
        },
        filters: (
          <>
            <Select
              label="Any status"
              value={query.status}
              options={Object.entries(PAYOUT_LOOKS).map(
                ([key, look]) => [key, look.label] as const
              )}
              onChange={(status) => list.filter({ status })}
            />
            <Select
              label="All merchants"
              value={query.merchantId}
              options={options.merchants.map((merchant) => [merchant.id, merchant.name] as const)}
              onChange={(merchantId) => list.filter({ merchantId })}
            />
            <Select
              label="Any rail"
              value={query.rail || undefined}
              options={entries(RAIL_LABELS)}
              onChange={(rail) => list.filter({ rail })}
            />
            <Select
              label="Any destination"
              value={query.destinationType || undefined}
              options={entries(DESTINATION_TYPE_LABELS)}
              onChange={(destinationType) => list.filter({ destinationType })}
            />
            <Select
              label="Any origin"
              value={query.originSystem || undefined}
              options={entries(ORIGIN_LABELS)}
              onChange={(originSystem) => list.filter({ originSystem })}
            />
            {options.currencies.length > 1 && (
              <Select
                label="Any currency"
                value={query.currency}
                options={options.currencies.map((currency) => [currency, currency] as const)}
                onChange={(currency) => list.filter({ currency })}
              />
            )}
            {query.failureCode && (
              <button
                type="button"
                onClick={() => list.filter({ failureCode: undefined })}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-psp-line bg-white px-3 text-[13px] text-psp-ink-soft hover:bg-psp-surface"
                aria-label={`Remove the failure code filter ${query.failureCode}`}
              >
                Failure code <span className="font-mono">{query.failureCode}</span>
                <X size={14} aria-hidden="true" />
              </button>
            )}
            <DateRangePicker
              compact
              clearable
              value={{ from: query.fromDay ?? "", to: query.toDay ?? "" }}
              hint="created on, East Africa Time"
              busy={list.loading}
              onChange={(range) =>
                list.filter({ fromDay: range.from || undefined, toDay: range.to || undefined })
              }
            />
          </>
        ),
      }}
      table={
        <DataTable
          framed={false}
          look="modern"
          label="Payouts"
          columns={serverSortable(columns, Object.keys(PAYOUT_SORT_FIELDS))}
          sort={query.sort}
          onSortChange={(sort) => list.filter({ sort })}
          rows={page.items}
          getRowId={(row) => row.publicId}
          loading={list.loading}
          error={list.error || undefined}
          filtered={payoutsFiltered(query)}
          onRetry={list.refresh}
          onRowOpen={(row) => router.push(payoutHref(row.publicId))}
          openButton={false}
          rowActions={(row) => {
            const origin = originHref(row.originReference);
            return (
              <RowActions
                label={row.clientReference}
                actions={[
                  {
                    label: "Open payout",
                    icon: ExternalLink,
                    onSelect: () => router.push(payoutHref(row.publicId)),
                  },
                  ...(origin
                    ? [
                        {
                          label: "Open its suspense case",
                          icon: FileQuestionMark,
                          onSelect: () => router.push(origin),
                        },
                      ]
                    : []),
                ]}
              />
            );
          }}
        />
      }
      pagination={
        <Pagination
          layout="centered"
          page={page.page}
          pageSize={page.pageSize as PageSize}
          totalItems={page.totalItems}
          onPageChange={(next) => list.filter({ page: next }, false)}
          onPageSizeChange={(pageSize) => list.filter({ pageSize })}
          hint="Open a row to see its attempts, hold and screening"
        />
      }
    />
  );
}
