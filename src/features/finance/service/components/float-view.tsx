"use client";
import Link from "next/link";
import { Clock, Coins, Landmark, TriangleAlert } from "lucide-react";
import { PeriodStatement } from "@/components/dashboard/period-statement";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { formatCount } from "@/features/collections/service/model";
import { Panel } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatUpdated } from "@/lib/format";
import { RecordFloatButton } from "@/features/finance/components/record-float-dialog";
import { collectionAccountIdOf, payoutAccountIdOf } from "@/features/finance/float";
import {
  RecordSettlementButton,
  type SettlementFloat,
} from "@/features/finance/components/record-settlement-dialog";
import { cn } from "@/lib/utils";
import {
  findingsHref,
  isZeroAmount,
  OWNER_TYPE_LABELS,
  label,
  RULE_LABELS,
  type FloatPosition,
  type ProviderHeldAccount,
} from "../model";
import { AccountLink, Amount, Plain, showTime, TimeCell } from "./cells";

/**
 * Money held at providers: every payout float and collection clearing account beside the
 * provider's newest balance, so a gap shows at a glance. Live from the ledger and read-only.
 */
export function FloatView({
  data,
  canRecord = false,
}: {
  data: FloatPosition;
  /** Whether the viewer may record deposits and withdrawals (`backoffice.float.fund`). */
  canRecord?: boolean;
}) {
  const floats: SettlementFloat[] = data.floatAccounts.flatMap((item) => {
    const payoutAccountId = payoutAccountIdOf(item.account);
    return payoutAccountId === null
      ? []
      : [{ payoutAccountId, name: item.account.accountName, currency: item.account.currency }];
  });
  const all = [...data.floatAccounts, ...data.clearingAccounts];
  const stale = all.filter((item) => item.stale).length;
  const findings = all.reduce((sum, item) => sum + item.openFindings.length, 0);
  return (
    <div className="flex flex-col gap-5">
      <PeriodStatement
        compact
        label="Float figures"
        figures={[
          {
            id: "floats",
            icon: Coins,
            hue: "blue",
            label: "Payout floats",
            value: formatCount(data.floatAccounts.length),
          },
          {
            id: "clearing",
            icon: Landmark,
            hue: "violet",
            label: "Collection clearing",
            value: formatCount(data.clearingAccounts.length),
          },
          {
            id: "stale",
            icon: Clock,
            hue: stale ? "amber" : "teal",
            label: "Stale balances",
            value: formatCount(stale),
            warn: Boolean(stale),
          },
          {
            id: "findings",
            icon: TriangleAlert,
            hue: findings ? "red" : "teal",
            label: "Open findings",
            value: formatCount(findings),
            href: findings ? findingsHref({}) : undefined,
            warn: Boolean(findings),
          },
        ]}
      />
      <HeldAccounts
        title="Payout floats"
        note="Money at providers for paying out"
        items={data.floatAccounts}
        empty="No payout float accounts yet."
        canRecord={canRecord}
      />
      <HeldAccounts
        title="Collection clearing"
        note="Money collected at providers, not yet settled"
        items={data.clearingAccounts}
        empty="No collection clearing accounts yet."
        canRecord={canRecord}
        floats={floats}
      />
      <p className="text-note text-psp-muted">Checked {showTime(data.checkedAt)}.</p>
    </div>
  );
}

function HeldAccounts({
  title,
  note,
  items,
  empty,
  canRecord = false,
  floats = [],
}: {
  title: string;
  note: string;
  items: ProviderHeldAccount[];
  empty: string;
  canRecord?: boolean;
  floats?: SettlementFloat[];
}) {
  return (
    <Panel level={2} flush title={title} note={note}>
      {items.length ? (
        <DataTable
          columns={heldAccountColumns(canRecord, floats)}
          rows={items}
          getRowId={(item) => item.account.accountId}
          label={title}
          framed={false}
          look="modern"
        />
      ) : (
        <p className="px-5 py-4 text-body text-psp-muted">{empty}</p>
      )}
    </Panel>
  );
}

function heldAccountColumns(canRecord: boolean, floats: SettlementFloat[]) {
  const columns: DataColumn<ProviderHeldAccount>[] = [
    {
      id: "account",
      header: "Account",
      pinned: true,
      cell: ({ account }) => (
        <span className="flex flex-col">
          <AccountLink accountId={account.accountId} accountName={account.accountName} />
          <span className="text-note text-psp-muted">
            #{account.accountId} · {label(OWNER_TYPE_LABELS, account.ownerType)}
          </span>
        </span>
      ),
    },
    {
      id: "providerReference",
      header: "Provider reference",
      cell: ({ account }) => <Plain value={account.ownerRef} mono />,
    },
    {
      id: "ledgerBalance",
      header: "Ledger balance",
      className: "text-right",
      cell: ({ account }) => <Amount amount={account.balance} currency={account.currency} strong />,
    },
    {
      id: "providerBalance",
      header: "Provider balance",
      className: "text-right",
      cell: (item) =>
        item.latest ? (
          <span className="flex flex-col items-end gap-1">
            <Amount amount={item.latest.providerBalance} currency={item.account.currency} />
            {item.stale ? (
              <StatusBadge tone="warning">
                Stale · {formatUpdated(item.latest.providerBalanceAt)}
              </StatusBadge>
            ) : (
              <span className="text-note text-psp-muted">
                Reported <TimeCell value={item.latest.providerBalanceAt} />
              </span>
            )}
          </span>
        ) : (
          <StatusBadge tone="warning">Never reported</StatusBadge>
        ),
    },
    {
      id: "difference",
      header: "Difference",
      className: "text-right",
      cell: (item) => {
        if (!item.latest) return <span className="text-psp-muted">—</span>;
        const gap = !isZeroAmount(item.latest.differenceThen);
        return (
          <span className={cn("font-semibold", gap ? "text-psp-danger" : "text-psp-success")}>
            <Amount amount={item.latest.differenceThen} currency={item.account.currency} />
          </span>
        );
      },
    },
    {
      id: "findings",
      header: "Open findings",
      cell: (item) =>
        item.openFindings.length ? (
          <Link
            href={findingsHref({ account: String(item.account.accountId) })}
            className="hover:underline"
            title={[
              ...new Set(
                item.openFindings.map((finding) => RULE_LABELS[finding.rule]?.label ?? finding.rule)
              ),
            ].join(", ")}
          >
            <StatusBadge tone="danger">{item.openFindings.length} open</StatusBadge>
          </Link>
        ) : (
          <StatusBadge tone="success">None</StatusBadge>
        ),
    },
  ];

  if (canRecord) {
    columns.push({
      id: "record",
      header: "Record",
      cell: (item) => {
        const payoutAccountId = payoutAccountIdOf(item.account);
        const collectionAccountId = collectionAccountIdOf(item.account);
        return (
          <div className="flex flex-wrap gap-2">
            {payoutAccountId !== null &&
              (["funding", "withdrawal"] as const).map((movement) => (
                <RecordFloatButton
                  key={movement}
                  movement={movement}
                  payoutAccountId={payoutAccountId}
                  accountName={item.account.accountName}
                  currency={item.account.currency}
                />
              ))}
            {collectionAccountId !== null && (
              <RecordSettlementButton
                collectionAccountId={collectionAccountId}
                accountName={item.account.accountName}
                currency={item.account.currency}
                floats={floats}
              />
            )}
          </div>
        );
      },
    });
  }

  return columns;
}
