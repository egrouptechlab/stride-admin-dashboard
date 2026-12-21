"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  CircleCheck,
  Coins,
  Copy,
  ExternalLink,
  Hourglass,
  Lock,
  Receipt,
  Wallet,
} from "lucide-react";
import { ListPeriodBar } from "@/components/dashboard/list-period-bar";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { FilterSelect, ToolbarInput } from "@/components/data-table/list-toolbar";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { RowActions } from "@/components/data-table/row-actions";
import { ExportButton } from "@/components/ui/export-button";
import { Identifier } from "@/components/ui/identifier";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatCount } from "@/features/collections/service/model";
import { eatToday } from "@/lib/time";
import {
  DESTINATION_TYPE_LABELS,
  PLATFORM_PAYMENT_STATUSES,
  PLATFORM_STATUS_LABELS,
  PLATFORM_STATUS_TONES,
} from "../../platform-payments";
import { MAX_DEPARTMENT_ID, walletTabHref } from "../../wallets/model";
import { loadWalletPaymentsAction } from "../actions";
import { exportWalletPaymentsAction } from "../export-actions";
import {
  label,
  MAX_PERIOD_DAYS,
  payoutHref,
  type ServiceError,
  type WalletPaymentRow,
  type WalletPaymentsQuery,
  type WalletPaymentsReport,
  type WalletPaymentTotal,
} from "../model";
import { Amount, Plain, TimeCell } from "./cells";
import { amountsTile } from "./figures";
import { FinanceList, useReportList, useTypedFilter } from "./parts";
import { WalletReportProblem } from "./wallet-report-problem";

const columns: DataColumn<WalletPaymentRow>[] = [
  { id: "proposed", header: "Proposed", cell: (row) => <TimeCell value={row.proposedAt} /> },
  {
    id: "wallet",
    header: "Wallet",
    cell: (row) => (
      <span className="flex min-w-0 flex-col">
        <span className="truncate font-semibold text-psp-ink">{row.displayName}</span>
        <span className="whitespace-nowrap text-caption text-psp-muted">{row.ownerId}</span>
      </span>
    ),
  },
  {
    id: "payee",
    header: "Payee",
    cell: (row) => (
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-psp-ink">{row.payeeName}</span>
        <span className="text-caption text-psp-muted">
          {label(DESTINATION_TYPE_LABELS, row.destinationType)}
        </span>
      </span>
    ),
  },
  {
    id: "reference",
    header: "Reference",
    cell: (row) => <Identifier value={row.reference} className="whitespace-nowrap" />,
  },
  {
    id: "amount",
    header: "Amount",
    className: "text-right",
    cell: (row) => <Amount amount={row.amount} currency={row.currency} strong />,
  },
  {
    id: "fee",
    header: "Provider fee",
    className: "text-right",
    cell: (row) =>
      row.fee === null ? (
        <Plain value={null} />
      ) : (
        <Amount amount={row.fee} currency={row.currency} />
      ),
  },
  {
    id: "total",
    header: "Total from budget",
    className: "text-right",
    cell: (row) =>
      row.totalDebit === null ? (
        <Plain value={null} />
      ) : (
        <Amount amount={row.totalDebit} currency={row.currency} />
      ),
  },
  {
    id: "status",
    header: "Status",
    cell: (row) => (
      <span className="flex flex-col items-start gap-1">
        <StatusBadge tone={PLATFORM_STATUS_TONES[row.status] ?? "neutral"}>
          {PLATFORM_STATUS_LABELS[row.status] ?? row.status}
        </StatusBadge>
        {row.failureCode && (
          <span className="font-mono text-caption text-psp-muted">{row.failureCode}</span>
        )}
      </span>
    ),
  },
  {
    id: "proposedBy",
    header: "Proposed by",
    cell: (row) => <Plain value={row.proposedBy === null ? null : `#${row.proposedBy}`} mono />,
  },
  {
    id: "approvedBy",
    header: "Approved by",
    cell: (row) => <Plain value={row.approvedBy === null ? null : `#${row.approvedBy}`} mono />,
  },
];

/** The service's sums for one status, per currency, as the amount cards read them. */
const sumOf = (
  totals: readonly WalletPaymentTotal[] | undefined,
  status: string,
  figure: "amount" | "fees",
  filtered: boolean
) =>
  amountsTile(
    totals
      ?.filter((total) => total.status === status)
      .map((total) => ({ currency: total.currency, amount: total[figure] })),
    filtered
  );

/**
 * The wallet payments report (`GET /reports/wallets/payments`): payments proposed from department
 * wallets in the period, newest first, with what each took from its budget and totals over every
 * matching payment. A row opens its wallet's payments.
 */
export function WalletPaymentsRegister({
  initial,
  initialError,
  initialQuery,
  canExport,
}: {
  initial: WalletPaymentsReport | null;
  initialError: ServiceError | null;
  initialQuery: WalletPaymentsQuery;
  canExport: boolean;
}) {
  const router = useRouter();
  const list = useReportList(initialQuery, initial, initialError, loadWalletPaymentsAction);
  const { query, data } = list;
  const [walletId, setWalletId] = useTypedFilter(query.walletId, (value) =>
    list.update({ walletId: value })
  );
  const [department, setDepartment] = useTypedFilter(query.ownerId, (value) =>
    list.update({ ownerId: value })
  );
  const [currency, setCurrency] = useTypedFilter(query.currency, (value) =>
    list.update({ currency: value })
  );
  const [today] = useState(() => eatToday());
  const filtered = Boolean(query.walletId || query.ownerId || query.currency || query.status);
  const unpaid = (data?.totals ?? [])
    .filter((total) => total.status === "FAILED" || total.status === "REFUSED")
    .reduce((sum, total) => sum + total.count, 0);
  const open = (row: WalletPaymentRow) =>
    router.push(
      walletTabHref(row.walletId, "payments", {
        status: row.status === "PENDING_APPROVAL" ? undefined : row.status,
      })
    );

  return (
    <FinanceList
      label="Wallet payments"
      busy={list.pending}
      period={
        <ListPeriodBar
          range={{ fromDay: query.fromDay, toDay: query.toDay }}
          today={today}
          onChange={(range) => list.update(range)}
          onRefresh={() => list.load(query)}
          busy={list.pending}
          all=""
          allowAll={false}
          caption="Live from Finance · EAT days, by when each payment was proposed"
          hint="proposed on, East Africa Time"
          maxDays={MAX_PERIOD_DAYS}
        />
      }
      figures={[
        {
          id: "payments",
          icon: Receipt,
          hue: "grey",
          label: "Payments",
          value: data ? formatCount(data.payments.totalRecords) : "—",
          note: unpaid ? `${formatCount(unpaid)} failed or refused` : "Matching the filters",
          warn: unpaid > 0,
        },
        {
          id: "pending",
          icon: Hourglass,
          hue: "amber",
          label: PLATFORM_STATUS_LABELS.PENDING_APPROVAL,
          ...sumOf(data?.totals, "PENDING_APPROVAL", "amount", filtered),
        },
        {
          id: "held",
          icon: Lock,
          hue: "blue",
          label: "Sent, awaiting provider",
          ...sumOf(data?.totals, "HELD", "amount", filtered),
        },
        {
          id: "paid",
          icon: CircleCheck,
          hue: "teal",
          label: PLATFORM_STATUS_LABELS.SUCCEEDED,
          ...sumOf(data?.totals, "SUCCEEDED", "amount", filtered),
        },
        {
          id: "fees",
          icon: Coins,
          hue: "violet",
          label: "Provider fees paid",
          ...sumOf(data?.totals, "SUCCEEDED", "fees", filtered),
        },
      ]}
      banner={
        list.error ? (
          <WalletReportProblem error={list.error} onRetry={() => list.load(query)} />
        ) : undefined
      }
      toolbar={{
        filters: (
          <>
            <FilterSelect
              label="Status"
              value={query.status}
              onChange={(value) => list.update({ status: value })}
            >
              <option value="">Any status</option>
              {PLATFORM_PAYMENT_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {PLATFORM_STATUS_LABELS[value]}
                </option>
              ))}
            </FilterSelect>
            <ToolbarInput
              label="Department"
              value={department}
              onChange={setDepartment}
              maxLength={MAX_DEPARTMENT_ID}
              className="w-48"
            />
            <ToolbarInput
              label="Wallet ID"
              value={walletId}
              onChange={(value) => setWalletId(value.toUpperCase())}
              maxLength={64}
              mono
              className="w-56"
            />
            <ToolbarInput
              label="Currency"
              value={currency}
              onChange={(value) => setCurrency(value.replace(/[^a-z]/gi, "").toUpperCase())}
              maxLength={3}
              mono
              className="w-32"
            />
          </>
        ),
        actions: (
          <ExportButton
            exportAction={() => exportWalletPaymentsAction(query)}
            disabled={!canExport}
            iconOnly
          />
        ),
      }}
      table={
        <DataTable
          framed={false}
          look="modern"
          label="Wallet payments"
          columns={columns}
          rows={data?.payments.records ?? []}
          getRowId={(row) => row.paymentId}
          loading={list.pending && !data}
          error={!data && list.error ? "The report could not be loaded." : undefined}
          onRetry={() => list.load(query)}
          filtered={filtered}
          empty={{
            title: "No wallet payments in this period",
            body: "Choose a longer period to see earlier payments.",
          }}
          onRowOpen={open}
          rowOpenLabel={(row) => `Open the payments of ${row.displayName}`}
          rowActions={(row) => (
            <RowActions
              label={`payment to ${row.payeeName}`}
              actions={[
                { label: "Open its wallet", icon: Wallet, onSelect: () => open(row) },
                ...(row.payoutId
                  ? [
                      {
                        label: "Open its payout",
                        icon: ExternalLink,
                        onSelect: () => router.push(payoutHref(row.payoutId!)),
                      },
                    ]
                  : []),
                {
                  label: "Copy payment ID",
                  icon: Copy,
                  onSelect: () => void navigator.clipboard?.writeText(row.paymentId),
                },
              ]}
            />
          )}
        />
      }
      pagination={
        data && (
          <Pagination
            page={query.page}
            pageSize={query.pageSize as PageSize}
            totalItems={data.payments.totalRecords}
            onPageChange={list.toPage}
            onPageSizeChange={(pageSize) => list.update({ pageSize })}
            hint="Newest first"
          />
        )
      }
    />
  );
}
