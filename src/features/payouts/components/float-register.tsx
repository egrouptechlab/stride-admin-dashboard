"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { History, Pencil, RefreshCw } from "lucide-react";
import { RowActions } from "@/components/data-table/row-actions";
import { Button } from "@/components/ui/button";
import { ActionDialog } from "@/components/ui/action-dialog";
import { AlertBanner } from "@/components/ui/alert-banner";
import { fieldProps } from "@/components/ui/field-error";
import { FormField } from "@/components/ui/form-field";
import { MaskedValue } from "@/components/ui/masked-value";
import { StatusBadge } from "@/components/ui/status-badge";
import { useActionSubmit } from "@/components/ui/use-action-submit";
import { useSubmissionKey } from "@/components/ui/use-submission-key";
import { formatMoney } from "@/lib/money";
import { formatDateTime } from "@/lib/time";
import {
  BALANCE_SOURCE_LABELS,
  FUNDING_ACCOUNT_TYPE_LABELS,
  type FundingAccount,
  type FundingAccounts,
  type FundingBalanceHistoryItem,
} from "../model";
import {
  loadFundingAccountBalancesAction,
  queryFundingAccountBalanceAction,
  setFundingAccountThresholdAction,
} from "../float-actions";
import { TABLE } from "@/components/ui/table-styles";

type Props = {
  initial: FundingAccounts;
  canQuery: boolean;
  canEditThreshold: boolean;
};

const thresholdInput = (value: string) => value.replace(/\.00$/, "");

const columns: DataColumn<FundingAccount>[] = [
  {
    id: "account",
    header: "Funding account",
    cell: (account) => (
      <span className="flex flex-col items-start gap-1">
        <span className="font-semibold">{account.name}</span>
        <span className="text-note text-psp-body">
          {account.providerName} · {FUNDING_ACCOUNT_TYPE_LABELS[account.accountType]}
        </span>
        <MaskedValue value={account.identifierMasked} />
      </span>
    ),
  },
  {
    id: "balance",
    header: "Latest reported balance",
    className: "text-right",
    cell: (account) => (
      <span className="flex flex-col items-end gap-1 tabular-nums">
        <span className="font-semibold">
          {account.availableBalance === null
            ? "No report yet"
            : formatMoney(account.availableBalance, account.currency)}
        </span>
        {account.reportedAt && account.balanceSource && (
          <span className="text-caption text-psp-body">
            {BALANCE_SOURCE_LABELS[account.balanceSource]} · {formatDateTime(account.reportedAt)}
          </span>
        )}
      </span>
    ),
  },
  {
    id: "threshold",
    header: "Low-balance threshold",
    className: "text-right",
    cell: (account) => (
      <span className="font-semibold tabular-nums">
        {formatMoney(account.lowBalanceThreshold, account.currency)}
      </span>
    ),
  },
  {
    id: "status",
    header: "Status",
    cell: (account) => (
      <span className="flex flex-col items-start gap-1.5">
        {account.stale ? (
          <StatusBadge tone="warning">
            {account.availableBalance === null ? "No report" : "Stale"}
          </StatusBadge>
        ) : account.belowThreshold ? (
          <StatusBadge tone="danger">Below threshold</StatusBadge>
        ) : (
          <StatusBadge tone="success">Above threshold</StatusBadge>
        )}
        {account.stale && account.belowThreshold && (
          <StatusBadge tone="danger">Below threshold</StatusBadge>
        )}
        {account.pendingBalanceQuery && (
          <StatusBadge tone="info">Balance query pending</StatusBadge>
        )}
      </span>
    ),
  },
];

export function FloatRegister({ initial, canQuery, canEditThreshold }: Props) {
  const router = useRouter();
  const [queryingId, setQueryingId] = useState<number | null>(null);
  const querying = useRef(new Set<number>());
  const queryKeys = useRef(new Map<number, string>());
  const [editing, setEditing] = useState<FundingAccount | null>(null);
  const [notice, setNotice] = useState<{ message: string; tone: "info" | "danger" } | null>(null);
  const [history, setHistory] = useState<{
    account: FundingAccount;
    loading: boolean;
    items: FundingBalanceHistoryItem[] | null;
    error: string;
  } | null>(null);
  const historyRequest = useRef(0);

  async function requestBalance(account: FundingAccount) {
    if (querying.current.has(account.id) || account.pendingBalanceQuery) return;
    querying.current.add(account.id);
    setQueryingId(account.id);
    setNotice(null);
    const idempotencyKey = queryKeys.current.get(account.id) ?? crypto.randomUUID();
    queryKeys.current.set(account.id, idempotencyKey);
    try {
      const result = await queryFundingAccountBalanceAction({
        id: account.id,
        idempotencyKey,
      });
      if (result.success) {
        queryKeys.current.delete(account.id);
        setNotice({ message: result.message, tone: "info" });
        router.refresh();
      } else {
        setNotice({ message: result.message, tone: result.resultCode >= 500 ? "danger" : "info" });
        if (result.resultCode === 409) router.refresh();
      }
    } catch {
      setNotice({ message: "Could not request a balance query. Try again.", tone: "danger" });
    } finally {
      querying.current.delete(account.id);
      setQueryingId(null);
    }
  }

  async function toggleHistory(account: FundingAccount) {
    if (history?.account.id === account.id) {
      historyRequest.current += 1;
      setHistory(null);
      return;
    }
    const requestId = ++historyRequest.current;
    setHistory({ account, loading: true, items: null, error: "" });
    try {
      const result = await loadFundingAccountBalancesAction(account.id);
      if (requestId !== historyRequest.current) return;
      setHistory({
        account,
        loading: false,
        items: result.success ? result.data : null,
        error: result.success ? "" : result.message,
      });
    } catch {
      if (requestId === historyRequest.current)
        setHistory({
          account,
          loading: false,
          items: null,
          error: "Balance history could not be loaded. Try again.",
        });
    }
  }

  const rows = initial.accounts;
  return (
    <div className="flex flex-col gap-5">
      <p className="text-body text-psp-body">
        Balances are provider-reported. A report older than {initial.staleAfterSeconds / 3600} hour
        is stale; provider-reported cents are shown exactly.
      </p>
      {notice && <AlertBanner tone={notice.tone}>{notice.message}</AlertBanner>}
      {rows.length ? (
        <DataTable
          columns={columns}
          rows={rows}
          getRowId={(account) => account.id}
          label="Funding accounts"
          look="modern"
          rowActions={(account) => (
            <RowActions
              label={`funding account ${account.id}`}
              actions={[
                {
                  label: history?.account.id === account.id ? "Hide history" : "Balance history",
                  icon: History,
                  onSelect: () => void toggleHistory(account),
                },
                ...(canQuery
                  ? [
                      {
                        label:
                          queryingId === account.id
                            ? "Requesting…"
                            : account.pendingBalanceQuery
                              ? "Waiting for report"
                              : "Query balance",
                        icon: RefreshCw,
                        disabled: queryingId !== null || Boolean(account.pendingBalanceQuery),
                        onSelect: () => void requestBalance(account),
                      },
                    ]
                  : []),
                ...(canEditThreshold
                  ? [
                      {
                        label: "Edit threshold",
                        icon: Pencil,
                        onSelect: () => {
                          setNotice(null);
                          setEditing(account);
                        },
                      },
                    ]
                  : []),
              ]}
            />
          )}
        />
      ) : (
        <div className="rounded-xl border border-psp-line surface-card p-8 text-center">
          <h2 className="font-semibold">No funding accounts</h2>
          <p className="mt-2 text-body text-psp-body">
            Payout funding accounts will appear here when they are configured.
          </p>
        </div>
      )}
      {history && (
        <section
          aria-labelledby="balance-history-heading"
          className="rounded-xl border border-psp-line surface-card p-5"
        >
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 id="balance-history-heading" className="font-semibold">
                Balance history · {history.account.name}
              </h2>
              <p className="mt-1 text-note text-psp-body">
                Provider reports are shown newest first, with cents preserved.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void toggleHistory(history.account)}
            >
              Close history
            </Button>
          </div>
          {history.loading ? (
            <p role="status" className="py-6 text-center text-body text-psp-body">
              Loading balance history…
            </p>
          ) : history.error ? (
            <AlertBanner tone="warning">{history.error}</AlertBanner>
          ) : history.items?.length ? (
            <div className="overflow-x-auto">
              <table
                aria-label={`Balance history for ${history.account.name}`}
                className="w-full min-w-[420px] text-left text-body"
              >
                <thead className={TABLE.head}>
                  <tr>
                    <th scope="col" className="px-4 py-3">
                      Reported
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Source
                    </th>
                    <th scope="col" className="px-4 py-3 text-right">
                      Available balance
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {history.items.map((item, index) => (
                    <tr key={`${item.reportedAt}-${index}`} className="border-t border-psp-divider">
                      <td className="px-4 py-3">{formatDateTime(item.reportedAt)}</td>
                      <td className="px-4 py-3">{BALANCE_SOURCE_LABELS[item.source]}</td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums">
                        {formatMoney(item.availableBalance, history.account.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="py-6 text-center text-body text-psp-body">
              No provider balance reports are recorded for this account.
            </p>
          )}
        </section>
      )}
      {editing && (
        <ThresholdEditor
          account={editing}
          latestAccount={rows.find((account) => account.id === editing.id) ?? editing}
          onClose={() => setEditing(null)}
          onChanged={(message) => {
            setNotice({ message, tone: "info" });
            setEditing(null);
            router.refresh();
          }}
          onStale={() => router.refresh()}
        />
      )}
    </div>
  );
}

function ThresholdEditor({
  account,
  latestAccount,
  onClose,
  onChanged,
  onStale,
}: {
  account: FundingAccount;
  latestAccount: FundingAccount;
  onClose: () => void;
  onChanged: (message: string) => void;
  onStale: () => void;
}) {
  const [value, setValue] = useState(thresholdInput(account.lowBalanceThreshold));
  const [version, setVersion] = useState(account.version);
  const [stale, setStale] = useState(false);
  const submit = useActionSubmit(onChanged, {
    onStale: () => {
      setStale(true);
      onStale();
    },
  });
  const submission = useSubmissionKey();
  const freshVersionAvailable = latestAccount.version !== version;

  return (
    <ActionDialog
      open
      busy={submit.busy}
      onClose={onClose}
      title={`Edit threshold · ${account.name}`}
      description="Set a non-negative whole-unit amount. Provider-reported balances may include cents."
      error={submit.error}
    >
      {stale && (
        <AlertBanner
          tone="warning"
          action={
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!freshVersionAvailable || submit.busy}
              onClick={() => {
                setValue(thresholdInput(latestAccount.lowBalanceThreshold));
                setVersion(latestAccount.version);
                setStale(false);
                submit.clearError();
              }}
            >
              Review latest values
            </Button>
          }
        >
          Changed by someone else. The current threshold is{" "}
          {formatMoney(latestAccount.lowBalanceThreshold, latestAccount.currency)}.
        </AlertBanner>
      )}
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (submit.busy || stale) return;
          const body = { id: account.id, lowBalanceThreshold: value, version };
          void submit.run(
            setFundingAccountThresholdAction({
              ...body,
              idempotencyKey: submission.keyFor(body),
            }),
            "Low-balance threshold updated"
          );
        }}
      >
        <FormField
          label={`Low-balance threshold (${account.currency})`}
          name="lowBalanceThreshold"
          errors={submit.fieldErrors}
          required
          hint="Enter a whole amount. Fractions are not accepted."
        >
          <input
            {...fieldProps(submit.fieldErrors, "lowBalanceThreshold")}
            inputMode="numeric"
            autoComplete="off"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            required
          />
        </FormField>
        <div className="flex justify-end gap-2 border-t border-psp-divider pt-4">
          <Button type="button" variant="outline" onClick={onClose} disabled={submit.busy}>
            Cancel
          </Button>
          <Button type="submit" disabled={submit.busy || stale}>
            {submit.busy ? "Saving…" : "Save threshold"}
          </Button>
        </div>
      </form>
    </ActionDialog>
  );
}
