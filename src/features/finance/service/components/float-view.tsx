"use client";
import Link from "next/link";
import { Clock, Coins, Landmark, TriangleAlert } from "lucide-react";
import { PeriodStatement } from "@/components/dashboard/period-statement";
import { formatCount } from "@/features/collections/service/model";
import { Panel } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { TABLE } from "@/components/ui/table-styles";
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

const { head, cell } = TABLE;

/**
 * Money held at providers: every payout float and collection clearing account beside the
 * provider's newest balance, so a gap shows at a glance. Live from the ledger and read-only.
 */
export function FloatView({
  data,
  canRecord = false,
}: {
  data: FloatPosition;
  /** Whether the viewer may record deposits and withdrawals (`psp.float.fund`). */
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
        <div className="overflow-x-auto">
          <table className="w-full text-body">
            <thead className={head}>
              <tr>
                <th className={cell}>Account</th>
                <th className={cell}>Account ID</th>
                <th className={cell}>Held by</th>
                <th className={cell}>Provider reference</th>
                <th className={cn(cell, "text-right")}>Ledger balance</th>
                <th className={cn(cell, "text-right")}>Provider balance</th>
                <th className={cell}>Provider reported</th>
                <th className={cn(cell, "text-right")}>Difference then</th>
                <th className={cell}>Open findings</th>
                {canRecord && <th className={cell}>Record</th>}
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <HeldAccountRow
                  key={item.account.accountId}
                  item={item}
                  canRecord={canRecord}
                  floats={floats}
                />
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="px-5 py-4 text-body text-psp-muted">{empty}</p>
      )}
    </Panel>
  );
}

function HeldAccountRow({
  item,
  canRecord,
  floats,
}: {
  item: ProviderHeldAccount;
  canRecord: boolean;
  floats: SettlementFloat[];
}) {
  const payoutAccountId = payoutAccountIdOf(item.account);
  const collectionAccountId = collectionAccountIdOf(item.account);
  const { account, latest } = item;
  const gap = latest && !isZeroAmount(latest.differenceThen);
  return (
    <tr className="border-t border-psp-divider align-top">
      <td className={cell}>
        <AccountLink accountId={account.accountId} accountName={account.accountName} />
      </td>
      <td className={cell}>
        <Plain value={`#${account.accountId}`} mono />
      </td>
      <td className={cell}>
        <Plain value={label(OWNER_TYPE_LABELS, account.ownerType)} />
      </td>
      <td className={cell}>
        <Plain value={account.ownerRef} mono />
      </td>
      <td className={cn(cell, "text-right")}>
        <Amount amount={account.balance} currency={account.currency} strong />
      </td>
      <td className={cn(cell, "text-right")}>
        {latest ? (
          <Amount amount={latest.providerBalance} currency={account.currency} />
        ) : (
          <StatusBadge tone="warning">Never reported</StatusBadge>
        )}
      </td>
      <td className={cell}>
        {latest ? (
          item.stale ? (
            <StatusBadge tone="warning">
              Stale · {formatUpdated(latest.providerBalanceAt)}
            </StatusBadge>
          ) : (
            <TimeCell value={latest.providerBalanceAt} />
          )
        ) : (
          <Plain value={null} />
        )}
      </td>
      <td className={cn(cell, "text-right")}>
        {latest ? (
          <span className={cn("font-semibold", gap ? "text-psp-danger" : "text-psp-success")}>
            <Amount amount={latest.differenceThen} currency={account.currency} />
          </span>
        ) : (
          <span className="text-psp-muted">—</span>
        )}
      </td>
      <td className={cell}>
        {item.openFindings.length ? (
          <Link
            href={findingsHref({ account: String(account.accountId) })}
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
        )}
      </td>
      {canRecord && (
        <td className={cell}>
          {payoutAccountId !== null && (
            <div className="flex gap-2">
              {(["funding", "withdrawal"] as const).map((movement) => (
                <RecordFloatButton
                  key={movement}
                  movement={movement}
                  payoutAccountId={payoutAccountId}
                  accountName={item.account.accountName}
                  currency={item.account.currency}
                />
              ))}
            </div>
          )}
          {collectionAccountId !== null && (
            <RecordSettlementButton
              collectionAccountId={collectionAccountId}
              accountName={item.account.accountName}
              currency={item.account.currency}
              floats={floats}
            />
          )}
        </td>
      )}
    </tr>
  );
}
