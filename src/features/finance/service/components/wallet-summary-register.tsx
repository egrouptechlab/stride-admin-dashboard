"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDownToLine, Banknote, Copy, Lock, Receipt, WalletCards, Wallet } from "lucide-react";
import { ListPeriodBar } from "@/components/dashboard/list-period-bar";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { FilterSelect, ToolbarInput } from "@/components/data-table/list-toolbar";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { RowActions } from "@/components/data-table/row-actions";
import { AlertBanner } from "@/components/ui/alert-banner";
import { ExportButton } from "@/components/ui/export-button";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatCount } from "@/features/collections/service/model";
import { eatToday } from "@/lib/time";
import { MAX_DEPARTMENT_ID, MAX_PURPOSE_CODE, WALLET_STATUS } from "../../wallets/model";
import { loadWalletSummaryAction } from "../actions";
import { exportWalletSummaryAction } from "../export-actions";
import {
  MAX_PERIOD_DAYS,
  walletPaymentsHref,
  type ServiceError,
  type WalletCurrencyTotals,
  type WalletSummaryQuery,
  type WalletSummaryReport,
  type WalletSummaryRow,
} from "../model";
import { Amount, Plain, Status } from "./cells";
import { amountsTile } from "./figures";
import { FinanceList, useReportList, useTypedFilter } from "./parts";
import { WalletReportProblem } from "./wallet-report-problem";

const money = (
  id: "available" | "reserved" | "allocated" | "returned" | "captured" | "fees" | "released",
  header: string,
  strong = false
): DataColumn<WalletSummaryRow> => ({
  id,
  header,
  className: "text-right",
  cell: (row) => <Amount amount={row[id]} currency={row.currency} strong={strong} />,
});

const columns: DataColumn<WalletSummaryRow>[] = [
  {
    id: "wallet",
    header: "Wallet",
    pinned: true,
    cell: (row) => (
      <span className="flex min-w-0 flex-col">
        <span className="truncate font-semibold text-psp-ink">{row.displayName}</span>
        <span className="font-mono text-caption text-psp-muted">{row.purposeCode}</span>
      </span>
    ),
  },
  { id: "department", header: "Department", cell: (row) => <Plain value={row.ownerId} /> },
  {
    id: "status",
    header: "Status",
    cell: (row) => <Status looks={WALLET_STATUS} value={row.status} />,
  },
  {
    id: "check",
    header: "Balance check",
    cell: (row) => (
      <StatusBadge tone={row.balanceMatchesMovements ? "success" : "danger"}>
        {row.balanceMatchesMovements ? "Agrees" : "Doesn't agree"}
      </StatusBadge>
    ),
  },
  money("available", "Available now", true),
  money("reserved", "Reserved now"),
  money("allocated", "Allocated"),
  money("returned", "Returned"),
  money("captured", "Spent"),
  money("fees", "Provider fees"),
  money("released", "Released"),
];

/** One figure of the report's totals per currency, as the amount cards read them. */
const totalOf = (
  totals: readonly WalletCurrencyTotals[] | undefined,
  figure: "available" | "reserved" | "allocated" | "captured" | "fees",
  filtered: boolean
) =>
  amountsTile(
    totals?.map((total) => ({ currency: total.currency, amount: total[figure] })),
    filtered
  );

/**
 * The wallet summary report (`GET /reports/wallets/summary`): each department wallet's budget now
 * and what moved it in the period, with totals per currency over every matching wallet. A wallet
 * whose budget disagrees with its movements is called out. A row opens its wallet.
 */
export function WalletSummaryRegister({
  initial,
  initialError,
  initialQuery,
  canExport,
}: {
  initial: WalletSummaryReport | null;
  initialError: ServiceError | null;
  initialQuery: WalletSummaryQuery;
  canExport: boolean;
}) {
  const router = useRouter();
  const list = useReportList(initialQuery, initial, initialError, loadWalletSummaryAction);
  const { query, data } = list;
  const [department, setDepartment] = useTypedFilter(query.ownerId, (value) =>
    list.update({ ownerId: value })
  );
  const [purpose, setPurpose] = useTypedFilter(query.purposeCode, (value) =>
    list.update({ purposeCode: value })
  );
  const [currency, setCurrency] = useTypedFilter(query.currency, (value) =>
    list.update({ currency: value })
  );
  const [today] = useState(() => eatToday());
  const filtered = Boolean(query.ownerId || query.purposeCode || query.currency || query.status);
  const rows = data?.wallets.records ?? [];
  const broken = rows.filter((row) => !row.balanceMatchesMovements);
  const fees = totalOf(data?.totals, "fees", filtered);

  return (
    <FinanceList
      label="Wallet summary"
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
          caption="Live from Finance · EAT days, by when each movement took effect"
          hint="moved on, East Africa Time"
          maxDays={MAX_PERIOD_DAYS}
        />
      }
      figures={[
        {
          id: "wallets",
          icon: WalletCards,
          hue: "grey",
          label: "Wallets",
          value: data ? formatCount(data.wallets.totalRecords) : "—",
          note: filtered ? "Matching the filters" : "Every department",
        },
        {
          id: "available",
          icon: Banknote,
          hue: "blue",
          label: "Available now",
          ...totalOf(data?.totals, "available", filtered),
        },
        {
          id: "reserved",
          icon: Lock,
          hue: "amber",
          label: "Reserved now",
          ...totalOf(data?.totals, "reserved", filtered),
        },
        {
          id: "allocated",
          icon: ArrowDownToLine,
          hue: "teal",
          label: "Allocated in the period",
          ...totalOf(data?.totals, "allocated", filtered),
        },
        {
          id: "spent",
          icon: Receipt,
          hue: "violet",
          label: "Spent in the period",
          value: totalOf(data?.totals, "captured", filtered).value,
          note:
            totalOf(data?.totals, "captured", filtered).note ??
            (data?.totals.length ? `${fees.value} of it provider fees` : undefined),
        },
      ]}
      banner={
        list.error ? (
          <WalletReportProblem error={list.error} onRetry={() => list.load(query)} />
        ) : broken.length > 0 ? (
          <AlertBanner tone="danger">
            {broken.length === 1
              ? `${broken[0].displayName}'s budget doesn't agree with its movements. Check its statement.`
              : `${formatCount(broken.length)} wallets on this page have a budget that doesn't agree with their movements. Check their statements.`}
          </AlertBanner>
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
              {Object.entries(WALLET_STATUS).map(([value, look]) => (
                <option key={value} value={value}>
                  {look.label}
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
              label="Purpose"
              value={purpose}
              onChange={(value) => setPurpose(value.toUpperCase())}
              maxLength={MAX_PURPOSE_CODE}
              mono
              className="w-44"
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
            exportAction={() => exportWalletSummaryAction(query)}
            disabled={!canExport}
            iconOnly
          />
        ),
      }}
      table={
        <DataTable
          framed={false}
          look="modern"
          label="Wallet summary"
          columns={columns}
          rows={rows}
          getRowId={(row) => row.walletId}
          loading={list.pending && !data}
          error={!data && list.error ? "The report could not be loaded." : undefined}
          onRetry={() => list.load(query)}
          filtered={filtered}
          empty={{
            title: "No wallets yet",
            body: "Each department wallet shows here once it is opened.",
          }}
          onRowOpen={(row) => router.push(`/finance/wallets/${row.walletId}`)}
          rowOpenLabel={(row) => `Open ${row.displayName}`}
          rowActions={(row) => (
            <RowActions
              label={row.displayName}
              actions={[
                {
                  label: "Open wallet",
                  icon: Wallet,
                  onSelect: () => router.push(`/finance/wallets/${row.walletId}`),
                },
                {
                  label: "Payments in this period",
                  icon: Receipt,
                  onSelect: () => router.push(walletPaymentsHref(row.walletId, query)),
                },
                {
                  label: "Copy wallet ID",
                  icon: Copy,
                  onSelect: () => void navigator.clipboard?.writeText(row.walletId),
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
            totalItems={data.wallets.totalRecords}
            onPageChange={list.toPage}
            onPageSizeChange={(pageSize) => list.update({ pageSize })}
            hint="By department, then currency"
          />
        )
      }
    />
  );
}
