import Link from "next/link";
import { Clock, Coins, Landmark, TriangleAlert } from "lucide-react";
import { ListStats } from "@/components/data-table/list-stats";
import { Panel } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { TABLE } from "@/components/ui/table-styles";
import { formatUpdated } from "@/lib/format";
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
import { AccountCell, Amount, showTime } from "./cells";

const { head, cell } = TABLE;

/**
 * Money held at providers: every payout float and collection clearing account beside the
 * provider's newest balance, so a gap shows at a glance. Live from the ledger and read-only.
 */
export function FloatView({ data }: { data: FloatPosition }) {
  const all = [...data.floatAccounts, ...data.clearingAccounts];
  const stale = all.filter((item) => item.stale).length;
  const findings = all.reduce((sum, item) => sum + item.openFindings.length, 0);
  return (
    <div className="flex flex-col gap-5">
      <ListStats
        items={[
          { icon: Coins, label: "Payout floats", value: data.floatAccounts.length },
          { icon: Landmark, label: "Collection clearing", value: data.clearingAccounts.length },
          {
            icon: Clock,
            label: "Stale balances",
            value: stale,
            tone: stale ? "warning" : "success",
            note: stale ? "No recent balance from the provider" : "Every provider reported lately",
          },
          {
            icon: TriangleAlert,
            label: "Open findings",
            value: findings,
            tone: findings ? "danger" : "success",
            note: findings ? "Where provider and ledger disagree" : "Provider and ledger agree",
          },
        ]}
      />
      <HeldAccounts
        title="Payout floats"
        note="Money at providers for paying out"
        items={data.floatAccounts}
        empty="No payout float accounts yet."
      />
      <HeldAccounts
        title="Collection clearing"
        note="Money collected at providers, not yet settled"
        items={data.clearingAccounts}
        empty="No collection clearing accounts yet."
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
}: {
  title: string;
  note: string;
  items: ProviderHeldAccount[];
  empty: string;
}) {
  return (
    <Panel level={2} flush title={title} note={note}>
      {items.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-body">
            <thead className={head}>
              <tr>
                <th className={cell}>Account</th>
                <th className={cell}>Provider account</th>
                <th className={cn(cell, "text-right")}>Ledger balance</th>
                <th className={cn(cell, "text-right")}>Provider balance</th>
                <th className={cn(cell, "text-right")}>Difference then</th>
                <th className={cell}>Findings</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <HeldAccountRow key={item.account.accountId} item={item} />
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

function HeldAccountRow({ item }: { item: ProviderHeldAccount }) {
  const { account, latest } = item;
  const gap = latest && !isZeroAmount(latest.differenceThen);
  return (
    <tr className="border-t border-psp-divider align-top">
      <td className={cell}>
        <AccountCell
          accountId={account.accountId}
          accountName={account.accountName}
          accountType={account.accountType}
        />
      </td>
      <td className={cell}>
        <span className="flex flex-col">
          <span>{label(OWNER_TYPE_LABELS, account.ownerType)}</span>
          {account.ownerRef && (
            <span className="font-mono text-note text-psp-muted">{account.ownerRef}</span>
          )}
        </span>
      </td>
      <td className={cn(cell, "text-right")}>
        <Amount amount={account.balance} currency={account.currency} strong />
      </td>
      <td className={cn(cell, "text-right")}>
        {latest ? (
          <span className="flex flex-col items-end">
            <Amount amount={latest.providerBalance} currency={account.currency} />
            <span
              className={cn("text-note", item.stale ? "text-psp-warning" : "text-psp-muted")}
              title={showTime(latest.providerBalanceAt)}
            >
              {item.stale ? "Stale · " : ""}
              {formatUpdated(latest.providerBalanceAt)}
            </span>
          </span>
        ) : (
          <StatusBadge tone="warning">Never reported</StatusBadge>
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
            className="flex flex-col gap-1 hover:underline"
          >
            <StatusBadge tone="danger">{item.openFindings.length} open</StatusBadge>
            <span className="text-note text-psp-body">
              {[
                ...new Set(
                  item.openFindings.map(
                    (finding) => RULE_LABELS[finding.rule]?.label ?? finding.rule
                  )
                ),
              ].join(", ")}
            </span>
          </Link>
        ) : (
          <StatusBadge tone="success">None</StatusBadge>
        )}
      </td>
    </tr>
  );
}
