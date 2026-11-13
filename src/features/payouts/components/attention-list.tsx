"use client";
import { MoneyCards } from "@/components/data-table/money-cards";
import { useState } from "react";
import Link from "next/link";
import { Banknote, RefreshCw, RotateCw } from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { usePagedList } from "@/components/data-table/use-paged-list";
import { Button } from "@/components/ui/button";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { FormBanner } from "@/components/ui/form-banner";
import { Money } from "@/components/ui/money";
import { SegmentedFilter } from "@/components/ui/segmented-filter";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatUpdated } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { statusLook } from "@/lib/status";
import { formatDateTime } from "@/lib/time";
import {
  loadAttentionPageAction,
  retryPayoutAction,
  statusQueryAction,
} from "../attention-actions";
import {
  ATTENTION_LOOKS,
  PAYOUT_ATTEMPT_LOOKS,
  RAIL_LABELS,
  labelOf,
  payoutHref,
  type AttentionItem,
  type AttentionPage,
  type AttentionQuery,
} from "../model";

const columns: DataColumn<AttentionItem>[] = [
  {
    id: "payout",
    header: "Payout · merchant",
    cell: (row) => (
      <span className="flex flex-col">
        <Link
          href={payoutHref(row.publicId)}
          onClick={(event) => event.stopPropagation()}
          className="font-mono text-[13px] font-semibold text-primary underline-offset-2 hover:underline"
        >
          {row.clientReference}
        </Link>
        <span className="text-[12.5px] text-psp-body">{row.merchantName}</span>
      </span>
    ),
  },
  {
    id: "reason",
    header: "Why",
    cell: (row) => {
      const look = statusLook(ATTENTION_LOOKS, row.reason);
      const attempt = statusLook(PAYOUT_ATTEMPT_LOOKS, row.attempt.status);
      return (
        <span className="inline-flex flex-col items-start gap-1">
          <StatusBadge tone={look.tone}>{look.label}</StatusBadge>
          <span className="text-[12.5px] whitespace-nowrap text-psp-body">
            Attempt {row.attempt.attemptNo}: {attempt.label}
          </span>
        </span>
      );
    },
  },
  {
    id: "amount",
    header: "Amount",
    className: "text-right",
    cell: (row) => <Money amount={row.amount} currency={row.currency} className="font-semibold" />,
  },
  {
    id: "since",
    header: "Sent · checks",
    cell: (row) => (
      <span className="flex flex-col">
        <span className="whitespace-nowrap">
          {row.attempt.submittedAt ? formatUpdated(row.attempt.submittedAt) : "—"}
        </span>
        <span className="max-w-[180px] text-[12.5px] text-psp-body">
          {row.attempt.statusCheckCount} {row.attempt.statusCheckCount === 1 ? "check" : "checks"}
          {row.attempt.lastStatusCheckAt &&
            ` · last ${formatDateTime(row.attempt.lastStatusCheckAt)}`}
        </span>
      </span>
    ),
  },
  {
    id: "provider",
    header: "Provider · request",
    cell: (row) => (
      <span className="flex flex-col">
        <span className="whitespace-nowrap">{row.attempt.provider.name}</span>
        <span className="text-[12.5px] whitespace-nowrap text-psp-body">
          {row.rail && `${labelOf(RAIL_LABELS, row.rail)} · `}
          <span className="font-mono">{row.attempt.requestId}</span>
        </span>
      </span>
    ),
  },
  {
    id: "result",
    header: "Provider said",
    cell: (row) =>
      row.attempt.resultCode || row.attempt.resultDesc ? (
        <span className="flex max-w-[220px] flex-col">
          <span className="font-mono text-[13px] font-semibold">
            {row.attempt.resultCode ?? "—"}
          </span>
          <span className="font-mono text-[12px] text-psp-body">{row.attempt.resultDesc}</span>
        </span>
      ) : (
        <span className="text-[13px] text-psp-muted">Nothing yet</span>
      ),
  },
];

/**
 * PAY-04: payouts whose attempt is unknown, stuck past the provider's limit, or failed in a way
 * that is safe to retry. Oldest first. A status query asks the provider now; a retry is offered
 * only when no attempt is live, because a second send could pay twice.
 */
export function AttentionList({
  initial,
  initialQuery,
  canAct,
}: {
  initial: AttentionPage;
  initialQuery: AttentionQuery;
  /** psp.payout.status_query; the BFF checks again. */
  canAct: boolean;
}) {
  const list = usePagedList(initial, initialQuery, loadAttentionPageAction);
  const page = list.data as AttentionPage;
  const totals = page.totals ?? {};
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [retrying, setRetrying] = useState<AttentionItem | null>(null);

  async function checkStatus(row: AttentionItem) {
    if (busy) return;
    setBusy(row.publicId);
    setNotice(null);
    // One key per click: a dropped connection retried by the transport is replayed, not re-sent.
    const reply = await statusQueryAction({
      publicId: row.publicId,
      updatedAt: row.updatedAt,
      idempotencyKey: crypto.randomUUID(),
    }).catch(() => ({ success: false, message: "Could not reach the payout service. Try again." }));
    setNotice({
      tone: reply.success ? "success" : "error",
      text: `${row.clientReference}: ${reply.message}`,
    });
    setBusy(null);
    await list.refresh();
  }

  return (
    <div className="flex flex-col gap-5">
      <MoneyCards
        filtered={Boolean(list.query.reason || list.query.providerId)}
        items={[
          {
            icon: Banknote,
            label: "At stake",
            sums: page.money.at_stake,
            noun: "payouts",
            tone: "warning",
          },
        ]}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedFilter
          label="Why it needs attention"
          value={list.query.reason ?? ""}
          onChange={(reason) => list.filter({ reason: reason as AttentionQuery["reason"] })}
          options={[
            {
              value: "",
              label: "All",
              count: (totals.UNKNOWN ?? 0) + (totals.STUCK ?? 0) + (totals.RETRYABLE ?? 0),
            },
            { value: "UNKNOWN", label: "Unknown", count: totals.UNKNOWN ?? 0 },
            { value: "STUCK", label: "Stuck", count: totals.STUCK ?? 0 },
            { value: "RETRYABLE", label: "Can retry", count: totals.RETRYABLE ?? 0 },
          ]}
        />
        <p className="max-w-[520px] text-[13px] text-psp-body">
          Only a status query settles an unknown payout. A retry is offered only after a failure the
          provider says is safe to retry, never while an attempt is live.
        </p>
      </div>
      {notice && <FormBanner tone={notice.tone}>{notice.text}</FormBanner>}
      <section className="card-shade overflow-hidden rounded-2xl border border-psp-line bg-white">
        <DataTable
          framed={false}
          look="modern"
          label="Payouts needing attention"
          columns={columns}
          rows={page.items}
          getRowId={(row) => row.publicId}
          loading={list.loading}
          error={list.error || undefined}
          filtered={Boolean(list.query.reason)}
          onRetry={list.refresh}
          rowActions={
            canAct
              ? (row) =>
                  row.canRetry ? (
                    <Button size="sm" variant="outline" onClick={() => setRetrying(row)}>
                      <RotateCw aria-hidden="true" />
                      Retry
                    </Button>
                  ) : row.canStatusQuery ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy !== null}
                      onClick={() => void checkStatus(row)}
                    >
                      <RefreshCw
                        aria-hidden="true"
                        className={busy === row.publicId ? "animate-spin" : undefined}
                      />
                      {busy === row.publicId ? "Asking…" : "Check status"}
                    </Button>
                  ) : null
              : undefined
          }
        />
        {page.totalItems > page.pageSize && (
          <div className="border-t border-psp-divider px-5">
            <Pagination
              layout="centered"
              page={page.page}
              pageSize={page.pageSize as PageSize}
              totalItems={page.totalItems}
              onPageChange={(next) => list.filter({ page: next }, false)}
              onPageSizeChange={(pageSize) => list.filter({ pageSize })}
              hint="Oldest attempt first"
            />
          </div>
        )}
      </section>

      <ConfirmActionDialog
        open={retrying !== null}
        onClose={() => setRetrying(null)}
        onStale={list.refresh}
        title={
          retrying
            ? `Send ${retrying.clientReference} again: ${formatMoney(retrying.amount, retrying.currency)} to ${retrying.destinationMasked}?`
            : ""
        }
        effect={
          retrying && (
            <span className="flex flex-col gap-1.5">
              <span>
                Attempt {retrying.attempt.attemptNo} failed at {retrying.attempt.provider.name} with{" "}
                <span className="font-mono">{retrying.attempt.resultCode ?? "no code"}</span>
                {retrying.attempt.resultDesc && ` (${retrying.attempt.resultDesc})`}, which the
                provider marks as safe to retry.
              </span>
              <span>
                Attempt {retrying.attempt.attemptNo + 1} goes to the same route. The funds stay held
                until it ends.
              </span>
            </span>
          )
        }
        confirmLabel="Send again"
        successMessage="Sent again"
        onConfirm={({ idempotencyKey }) => {
          if (!retrying) return Promise.resolve({ success: false, message: "Nothing to retry" });
          // The version now shown: after a refused stale retry the list holds the fresh row.
          const current = page.items.find((row) => row.publicId === retrying.publicId);
          return retryPayoutAction({
            publicId: retrying.publicId,
            updatedAt: (current ?? retrying).updatedAt,
            idempotencyKey,
          });
        }}
        onDone={(message) => {
          const done = retrying;
          setRetrying(null);
          setNotice({
            tone: "success",
            text: done ? `${done.clientReference}: ${message}` : message,
          });
          void list.refresh();
        }}
      />
    </div>
  );
}
