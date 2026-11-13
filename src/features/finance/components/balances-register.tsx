"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Archive,
  Banknote,
  ExternalLink,
  Lock,
  LockOpen,
  Snowflake,
  Users,
  Wallet,
} from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { FilterSelect } from "@/components/data-table/list-toolbar";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { RegisterLayout } from "@/components/data-table/register-layout";
import { RowActions } from "@/components/data-table/row-actions";
import { serverSortable } from "@/components/data-table/sorting";
import { usePagedList } from "@/components/data-table/use-paged-list";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { Money } from "@/components/ui/money";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatMoney } from "@/lib/money";
import { statusLook } from "@/lib/status";
import { loadBalancesPageAction, setMerchantAccountsStatusAction } from "../actions";
import {
  ACCOUNT_LOOKS,
  BALANCE_SORT_FIELDS,
  FREEZE_EFFECT,
  statementHref,
  type BalancePage,
  type BalanceQuery,
  type MerchantBalance,
} from "../model";

const columns: DataColumn<MerchantBalance>[] = [
  {
    id: "merchant",
    header: "Merchant",
    cell: (row) => (
      <span className="flex flex-col">
        <span className="font-semibold">{row.merchantName}</span>
        <span className="font-mono text-[12.5px] text-psp-body">{row.currency}</span>
      </span>
    ),
  },
  {
    id: "available",
    header: "Available",
    className: "text-right",
    cell: (row) => (
      <Money amount={row.available} currency={row.currency} problem className="font-semibold" />
    ),
  },
  {
    id: "reserved",
    header: "Reserved",
    className: "text-right",
    cell: (row) => <Money amount={row.reserved} currency={row.currency} />,
  },
  {
    id: "total",
    header: "Total",
    className: "text-right",
    cell: (row) => <Money amount={row.total} currency={row.currency} problem />,
  },
  {
    id: "holds",
    header: "Active holds",
    cell: (row) =>
      row.activeHolds.count ? (
        <span className="flex flex-col">
          <span className="tabular-nums">{row.activeHolds.count}</span>
          <span className="text-[12.5px] text-psp-body">
            {formatMoney(row.activeHolds.amount, row.currency)}
          </span>
        </span>
      ) : (
        <span className="text-psp-muted">None</span>
      ),
  },
  {
    id: "status",
    header: "Status",
    cell: (row) => {
      const look = statusLook(ACCOUNT_LOOKS, row.status);
      return (
        <StatusBadge tone={look.tone} dot>
          {look.label}
        </StatusBadge>
      );
    },
  },
];

/**
 * FIN-01: each merchant's money in the ledger, per currency, with its active holds. Ledger and
 * payout viewers read it; a finance controller freezes or unfreezes, with a reason.
 */
export function BalancesRegister({
  initial,
  initialQuery,
  canFreeze,
  canOpenStatements,
}: {
  initial: BalancePage;
  initialQuery: BalanceQuery;
  /** psp.ledger.adjust; the BFF checks again. */
  canFreeze: boolean;
  /** psp.ledger.view: statements are finance's. */
  canOpenStatements: boolean;
}) {
  const router = useRouter();
  const list = usePagedList(initial, initialQuery, loadBalancesPageAction);
  const { query } = list;
  const page = list.data as BalancePage;
  const totals = page.totals ?? {};
  const [changing, setChanging] = useState<MerchantBalance | null>(null);
  const filtered = Boolean(query.search || query.status || query.merchantId);
  const freeze = changing?.status !== "FROZEN";

  return (
    <>
      <RegisterLayout
        stats={[
          {
            icon: Users,
            value: Object.values(totals).reduce((sum, count) => sum + count, 0),
            label: "Merchant accounts",
          },
          { icon: Wallet, value: totals.ACTIVE ?? 0, label: "Active", tone: "success" },
          {
            icon: Snowflake,
            value: totals.FROZEN ?? 0,
            label: "Frozen",
            tone: "danger",
            active: query.status === "FROZEN",
          },
          { icon: Archive, value: totals.CLOSED ?? 0, label: "Closed", tone: "neutral" },
        ]}
        money={{
          filtered,
          items: [
            { icon: Banknote, label: "Available", sums: page.money.available, noun: "accounts" },
            {
              icon: Lock,
              label: "Reserved for payouts",
              sums: page.money.reserved,
              noun: "accounts",
              tone: "warning",
            },
          ],
        }}
        toolbar={{
          search: {
            value: query.search ?? "",
            onChange: (search) => list.filter({ search }),
            label: "Search merchant balances",
            placeholder: "Merchant name",
          },
          filters: (
            <FilterSelect
              label="Status"
              value={query.status ?? ""}
              onChange={(status) => list.filter({ status: status || undefined })}
            >
              <option value="">Any status</option>
              {Object.entries(ACCOUNT_LOOKS).map(([code, look]) => (
                <option key={code} value={code}>
                  {look.label}
                </option>
              ))}
            </FilterSelect>
          ),
        }}
        table={
          <DataTable
            framed={false}
            look="modern"
            label="Merchant balances"
            columns={serverSortable(columns, Object.keys(BALANCE_SORT_FIELDS))}
            sort={query.sort}
            onSortChange={(sort) => list.filter({ sort })}
            rows={page.items}
            getRowId={(row) => `${row.merchantId}-${row.currency}`}
            loading={list.loading}
            error={list.error || undefined}
            filtered={filtered}
            onRetry={list.refresh}
            openButton={false}
            rowActions={(row) => (
              <RowActions
                label={row.merchantName}
                actions={[
                  ...(canOpenStatements
                    ? [
                        {
                          label: "Open available statement",
                          icon: ExternalLink,
                          onSelect: () => router.push(statementHref(row.availableAccount.id)),
                        },
                      ]
                    : []),
                  {
                    label: "Show active holds",
                    icon: Lock,
                    onSelect: () =>
                      router.push(
                        `/finance/holds?merchant=${row.merchantId}&merchant_name=${encodeURIComponent(row.merchantName)}`
                      ),
                  },
                  ...(canFreeze && row.status !== "CLOSED"
                    ? [
                        {
                          label: row.status === "FROZEN" ? "Unfreeze accounts" : "Freeze accounts",
                          icon: row.status === "FROZEN" ? LockOpen : Snowflake,
                          onSelect: () => setChanging(row),
                        },
                      ]
                    : []),
                ]}
              />
            )}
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
            hint="Balances come from the ledger"
          />
        }
      />
      <ConfirmActionDialog
        open={changing !== null}
        onClose={() => setChanging(null)}
        title={
          changing
            ? `${freeze ? "Freeze" : "Unfreeze"} ${changing.merchantName}'s ${changing.currency} accounts?`
            : ""
        }
        effect={
          changing &&
          (freeze ? (
            <>
              {FREEZE_EFFECT} Available {formatMoney(changing.available, changing.currency)},
              reserved {formatMoney(changing.reserved, changing.currency)}.
            </>
          ) : (
            "Payouts and incoming credits resume on these accounts at once."
          ))
        }
        confirmLabel={freeze ? "Freeze accounts" : "Unfreeze accounts"}
        successMessage={
          changing
            ? `${changing.merchantName}'s accounts are ${freeze ? "frozen" : "active again"}`
            : ""
        }
        tone={freeze ? "danger" : "default"}
        reason={{
          label: "Reason",
          placeholder: freeze
            ? "e.g. Fraud investigation on recent payouts"
            : "e.g. Investigation closed",
        }}
        onConfirm={({ reason, idempotencyKey }) =>
          setMerchantAccountsStatusAction({
            merchantId: changing!.merchantId,
            currency: changing!.currency,
            action: freeze ? "FREEZE" : "UNFREEZE",
            reason: reason ?? "",
            availableVersion: changing!.availableAccount.version,
            reservedVersion: changing!.reservedAccount.version,
            idempotencyKey,
          })
        }
        onDone={(message) => {
          toast.success(message);
          setChanging(null);
          list.refresh();
        }}
        onStale={() => list.refresh()}
      />
    </>
  );
}
