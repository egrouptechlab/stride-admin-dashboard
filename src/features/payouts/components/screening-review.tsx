"use client";
import { MoneyCards } from "@/components/data-table/money-cards";
import { useState } from "react";
import Link from "next/link";
import { Banknote, ShieldCheck, ShieldX } from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { toolbarSelectClass } from "@/components/data-table/list-toolbar";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { usePagedList } from "@/components/data-table/use-paged-list";
import { Button } from "@/components/ui/button";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { FormBanner } from "@/components/ui/form-banner";
import { Money } from "@/components/ui/money";
import { SegmentedFilter } from "@/components/ui/segmented-filter";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatMoney } from "@/lib/money";
import { statusLook } from "@/lib/status";
import { formatDateTime } from "@/lib/time";
import { loadScreeningPageAction, reviewScreeningAction } from "../screening-actions";
import {
  PAYOUT_LOOKS,
  REVIEW_OUTCOME_LOOKS,
  SCREENING_LOOKS,
  SCREENING_TYPE_LABELS,
  labelOf,
  payoutHref,
  type ScreeningItem,
  type ScreeningPage,
  type ScreeningQuery,
} from "../model";

type Review = { item: ScreeningItem; outcome: "FALSE_POSITIVE" | "CONFIRMED_HIT" };

const badge = (looks: typeof PAYOUT_LOOKS, value: string) => {
  const look = statusLook(looks, value);
  return <StatusBadge tone={look.tone}>{look.label}</StatusBadge>;
};

const columns = (state: ScreeningQuery["state"]): DataColumn<ScreeningItem>[] => [
  {
    id: "payout",
    header: "Payout · merchant",
    cell: (row) => (
      <span className="flex flex-col">
        <Link
          href={payoutHref(row.payout.publicId)}
          className="font-mono text-[13px] font-semibold text-primary underline-offset-2 hover:underline"
        >
          {row.payout.clientReference}
        </Link>
        <span className="text-[12.5px] text-psp-body">{row.payout.merchantName}</span>
      </span>
    ),
  },
  {
    id: "check",
    header: "Check",
    cell: (row) => (
      <span className="inline-flex flex-col items-start gap-1">
        <span className="flex items-center gap-2">
          <span className="font-semibold">{labelOf(SCREENING_TYPE_LABELS, row.screeningType)}</span>
          {badge(SCREENING_LOOKS, row.result)}
        </span>
        <span className="text-[12.5px] whitespace-nowrap text-psp-body">
          {row.vendor}
          {row.vendorReference && <span className="font-mono"> · {row.vendorReference}</span>}
        </span>
      </span>
    ),
  },
  {
    id: "recipient",
    header: "Recipient",
    cell: (row) => (
      <span className="flex flex-col">
        <span className="font-semibold">{row.payout.recipientName}</span>
        <span className="font-mono text-[12.5px] text-psp-body">
          {row.payout.destinationMasked}
        </span>
      </span>
    ),
  },
  {
    id: "amount",
    header: "Amount",
    className: "text-right",
    cell: (row) => (
      <Money amount={row.payout.amount} currency={row.payout.currency} className="font-semibold" />
    ),
  },
  {
    id: "payoutStatus",
    header: "Payout",
    cell: (row) => (
      <span className="inline-flex flex-col items-start gap-1">
        {badge(PAYOUT_LOOKS, row.payout.status)}
        {state === "OPEN" && row.otherOpen > 0 && (
          <span className="text-[12px] whitespace-nowrap text-psp-warning">
            {row.otherOpen} more open
          </span>
        )}
      </span>
    ),
  },
  state === "OPEN"
    ? {
        id: "checked",
        header: "Flagged",
        cell: (row) => <span className="whitespace-nowrap">{formatDateTime(row.checkedAt)}</span>,
      }
    : {
        id: "outcome",
        header: "Closed as",
        cell: (row) => (
          <span className="inline-flex flex-col items-start gap-1">
            {row.reviewOutcome && badge(REVIEW_OUTCOME_LOOKS, row.reviewOutcome)}
            <span className="text-[12.5px] whitespace-nowrap text-psp-body">
              by {row.reviewedBy ?? "—"}
            </span>
          </span>
        ),
      },
];

/**
 * PAY-05: sanctions, PEP, fraud-rules and velocity results that stopped a payout. A false positive
 * lets the payout carry on; a confirmed hit cancels it and releases its hold. Never the payout's
 * maker, and always with a note (decided 2026-11-12).
 */
export function ScreeningReview({
  initial,
  initialQuery,
}: {
  initial: ScreeningPage;
  initialQuery: ScreeningQuery;
}) {
  const list = usePagedList(initial, initialQuery, loadScreeningPageAction);
  const page = list.data as ScreeningPage;
  const [reviewing, setReviewing] = useState<Review | null>(null);
  const [notice, setNotice] = useState("");
  const item = reviewing?.item;
  const confirm = reviewing?.outcome === "CONFIRMED_HIT";
  // "the sanctions hit", "the PEP review": lower case in a sentence, acronyms kept.
  const check = !item
    ? ""
    : item.screeningType === "PEP"
      ? "PEP"
      : labelOf(SCREENING_TYPE_LABELS, item.screeningType).toLowerCase();
  const open = list.query.state === "OPEN";

  return (
    <div className="flex flex-col gap-5">
      <MoneyCards
        filtered={Boolean(list.query.screeningType)}
        items={[
          {
            icon: Banknote,
            label: list.query.state === "OPEN" ? "Held by open results" : "Behind closed results",
            sums: page.money.held,
            noun: "payouts",
            tone: list.query.state === "OPEN" ? "danger" : "neutral",
          },
        ]}
      />
      <div className="flex flex-wrap items-center gap-3">
        <SegmentedFilter
          label="Results"
          value={list.query.state}
          onChange={(state) => list.filter({ state: state as ScreeningQuery["state"] })}
          options={[
            { value: "OPEN", label: "Open", count: page.totals?.OPEN },
            { value: "CLOSED", label: "Closed", count: page.totals?.CLOSED },
          ]}
        />
        <label>
          <span className="sr-only">Check</span>
          <select
            className={toolbarSelectClass}
            value={list.query.screeningType ?? ""}
            onChange={(event) => list.filter({ screeningType: event.target.value || undefined })}
          >
            <option value="">Every check</option>
            {Object.entries(SCREENING_TYPE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <p className="ml-auto max-w-[480px] text-[13px] text-psp-body">
          A payout with an open result is never sent. Its maker can&apos;t close it.
        </p>
      </div>
      <FormBanner tone="success">{notice}</FormBanner>
      <section className="card-shade overflow-hidden rounded-2xl border border-psp-line bg-white">
        <DataTable
          framed={false}
          look="modern"
          label={open ? "Open screening results" : "Closed screening results"}
          columns={columns(list.query.state)}
          rows={page.items}
          getRowId={(row) => String(row.id)}
          loading={list.loading}
          error={list.error || undefined}
          filtered={Boolean(list.query.screeningType)}
          onRetry={list.refresh}
          rowActions={
            open
              ? (row) =>
                  row.canReview ? (
                    <span className="flex justify-end gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setReviewing({ item: row, outcome: "FALSE_POSITIVE" })}
                      >
                        <ShieldCheck aria-hidden="true" />
                        False positive
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => setReviewing({ item: row, outcome: "CONFIRMED_HIT" })}
                      >
                        <ShieldX aria-hidden="true" />
                        Confirm hit
                      </Button>
                    </span>
                  ) : (
                    <span className="text-[12.5px] whitespace-nowrap text-psp-body">
                      {row.cannotReviewReason}
                    </span>
                  )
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
              hint={open ? "Oldest first" : "Newest first"}
            />
          </div>
        )}
      </section>

      <ConfirmActionDialog
        open={reviewing !== null}
        onClose={() => setReviewing(null)}
        onStale={list.refresh}
        tone={confirm ? "danger" : "default"}
        title={
          item
            ? confirm
              ? `Confirm the ${check} hit on ${item.payout.clientReference}?`
              : `Clear the ${check} ${item.result === "HIT" ? "hit" : "review"} on ${item.payout.clientReference} as a false positive?`
            : ""
        }
        effect={
          item &&
          (confirm
            ? `The payout of ${formatMoney(item.payout.amount, item.payout.currency)} to ${item.payout.recipientName} is cancelled and the funds held for ${item.payout.merchantName} are released. This can't be undone.`
            : item.otherOpen > 0
              ? `This result closes, but the payout still waits for ${item.otherOpen} other open ${item.otherOpen === 1 ? "result" : "results"}.`
              : "The payout carries on where it was: an approval waiting on screening can now go ahead.")
        }
        confirmLabel={confirm ? "Confirm hit" : "Clear as false positive"}
        successMessage={confirm ? "Hit confirmed: payout cancelled" : "Cleared as a false positive"}
        reason={{
          label: confirm ? "Why is it a real hit?" : "Why is it a false positive?",
          placeholder: confirm
            ? "e.g. Name, date of birth and country match the list entry"
            : "e.g. Different date of birth from the listed person",
        }}
        onConfirm={({ reason, idempotencyKey }) => {
          if (!reviewing) return Promise.resolve({ success: false, message: "Nothing to review" });
          return reviewScreeningAction({
            id: reviewing.item.id,
            outcome: reviewing.outcome,
            note: reason ?? "",
            idempotencyKey,
          });
        }}
        onDone={(message) => {
          const done = reviewing;
          setReviewing(null);
          setNotice(done ? `${message}: ${done.item.payout.clientReference}` : message);
          void list.refresh();
        }}
      />
    </div>
  );
}
