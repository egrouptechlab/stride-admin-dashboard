"use client";
import { MoneyCards } from "@/components/data-table/money-cards";
import { useState } from "react";
import Link from "next/link";
import { Banknote, CircleCheck, CircleX, ShieldAlert } from "lucide-react";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { usePagedList } from "@/components/data-table/use-paged-list";
import { Button } from "@/components/ui/button";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { FormBanner } from "@/components/ui/form-banner";
import { Money } from "@/components/ui/money";
import { SegmentedFilter } from "@/components/ui/segmented-filter";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatUpdated, titleCase } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { statusLook } from "@/lib/status";
import { cn } from "@/lib/utils";
import { decideApprovalAction, loadApprovalsPageAction } from "../approval-actions";
import {
  ORIGIN_LABELS,
  PRINCIPAL_LABELS,
  SCREENING_LOOKS,
  SCREENING_TYPE_LABELS,
  VERIFICATION_LOOKS,
  labelOf,
  payoutHref,
  type ApprovalItem,
  type ApprovalPage,
  type ApprovalQuery,
} from "../model";

type Decision = { item: ApprovalItem; decision: "APPROVED" | "REJECTED" };

/** "KES 250,000 to ••••7731 (Equity Bank)" or "2 payouts, KES 8,300". */
function describe(item: ApprovalItem) {
  const total = formatMoney(item.amount, item.currency);
  if (!item.beneficiary) return `${item.itemCount} payouts, ${total}`;
  const where = item.beneficiary.destinationInstitution
    ? ` (${item.beneficiary.destinationInstitution})`
    : "";
  return `${total} to ${item.beneficiary.destinationMasked}${where}`;
}

/** The merchant's debits today against its daily limit, as a meter and in words. */
function TodayMeter({ item }: { item: ApprovalItem }) {
  const { debited, dailyLimit, currency } = item.merchantToday;
  const limit = BigInt(dailyLimit);
  const over = limit > BigInt(0) && BigInt(debited) > limit;
  // The width is only the bar's length; the figures shown are formatted from the exact strings.
  const share =
    limit > BigInt(0) ? Math.min(100, Number((BigInt(debited) * BigInt(100)) / limit)) : 0;
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[12.5px] text-psp-faint">Merchant today vs daily limit</span>
      <span className={cn("text-[14px] font-semibold", over && "text-psp-danger")}>
        {formatMoney(debited, currency)}{" "}
        <span className="font-normal text-psp-body">of {formatMoney(dailyLimit, currency)}</span>
        {over && " · over the limit"}
      </span>
      <span
        aria-hidden="true"
        className="block h-1.5 overflow-hidden rounded-full bg-psp-brand-soft"
      >
        <span
          className={cn("block h-full rounded-full", over ? "bg-psp-danger" : "bg-psp-brand")}
          style={{ width: `${share}%` }}
        />
      </span>
    </div>
  );
}

function ApprovalCard({
  item,
  onDecide,
}: {
  item: ApprovalItem;
  onDecide: (decision: Decision) => void;
}) {
  const verification = item.beneficiary?.verificationStatus;
  return (
    <article
      aria-label={`${item.subjectType === "BATCH" ? "Batch" : "Payout"} ${item.reference}`}
      className="card-shade flex flex-col gap-4 rounded-2xl border border-psp-line bg-white p-5"
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge tone={item.subjectType === "BATCH" ? "info" : "neutral"}>
              {item.subjectType === "BATCH" ? `Batch · ${item.itemCount} payouts` : "Payout"}
            </StatusBadge>
            {item.subjectType === "PAYOUT" ? (
              <Link
                href={payoutHref(item.publicId)}
                className="font-mono text-[13.5px] font-semibold text-primary underline-offset-2 hover:underline"
              >
                {item.reference}
              </Link>
            ) : (
              <span className="font-mono text-[13.5px] font-semibold">{item.reference}</span>
            )}
          </span>
          <span className="text-[13px] text-psp-body">
            {item.merchantName} · {labelOf(ORIGIN_LABELS, item.originSystem)} · waiting since{" "}
            {formatUpdated(item.waitingSince).toLowerCase()}
          </span>
        </div>
        <div className="text-right">
          <p className="text-[12.5px] text-psp-faint">Total debit</p>
          <p className="font-heading text-[22px] font-bold">
            <Money amount={item.totalDebit} currency={item.currency} />
          </p>
        </div>
      </header>

      <dl className="grid gap-x-6 gap-y-3 text-[14px] sm:grid-cols-2 xl:grid-cols-4">
        <div className="flex flex-col gap-0.5">
          <dt className="text-[12.5px] text-psp-faint">Made by</dt>
          <dd className="font-semibold">
            {item.maker ? (
              <>
                {item.maker.name}{" "}
                <span className="font-normal text-psp-body">
                  ({labelOf(PRINCIPAL_LABELS, item.maker.type)})
                </span>
              </>
            ) : (
              "A platform job"
            )}
          </dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-[12.5px] text-psp-faint">Amount · fee</dt>
          <dd className="font-semibold">
            <Money amount={item.amount} currency={item.currency} />{" "}
            <span className="font-normal text-psp-body">
              + {formatMoney(item.feeAmount, item.currency)} fee
            </span>
          </dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-[12.5px] text-psp-faint">
            {item.beneficiary ? "Beneficiary" : "Recipients"}
          </dt>
          <dd className="flex flex-col items-start gap-1">
            {item.beneficiary ? (
              <>
                <span className="font-semibold">{item.beneficiary.recipientName}</span>
                <span className="text-[12.5px] text-psp-body">
                  <span className="font-mono">{item.beneficiary.destinationMasked}</span>
                  {item.beneficiary.destinationInstitution &&
                    ` · ${item.beneficiary.destinationInstitution}`}
                </span>
                {verification ? (
                  <StatusBadge tone={statusLook(VERIFICATION_LOOKS, verification).tone}>
                    {statusLook(VERIFICATION_LOOKS, verification).label}
                  </StatusBadge>
                ) : (
                  <span className="text-[12.5px] text-psp-muted">One-off destination</span>
                )}
              </>
            ) : (
              <span className="font-semibold">{item.itemCount} payouts in this batch</span>
            )}
          </dd>
        </div>
        <TodayMeter item={item} />
      </dl>

      <div className="flex flex-col gap-1.5">
        <span className="text-[12.5px] text-psp-faint">Screening</span>
        {item.screening.length ? (
          <ul className="flex flex-wrap gap-2">
            {item.screening.map((row) => {
              const look = statusLook(SCREENING_LOOKS, row.reviewOutcome ? "CLEAR" : row.result);
              return (
                <li key={row.screeningType}>
                  <StatusBadge tone={look.tone}>
                    {labelOf(SCREENING_TYPE_LABELS, row.screeningType)}:{" "}
                    {row.reviewOutcome ? titleCase(row.reviewOutcome) : look.label}
                  </StatusBadge>
                </li>
              );
            })}
          </ul>
        ) : (
          <span className="text-[13.5px] text-psp-body">
            {item.subjectType === "BATCH" ? "No open hits in the batch" : "Not screened yet"}
          </span>
        )}
      </div>

      <footer className="flex flex-wrap items-center justify-end gap-3 border-t border-psp-divider pt-4">
        {item.canDecide ? (
          <>
            {item.screeningOpen && (
              <span className="mr-auto flex items-center gap-1.5 text-[13px] font-semibold text-psp-warning">
                <ShieldAlert size={15} aria-hidden="true" />
                Approval waits until screening is closed
              </span>
            )}
            <Button variant="destructive" onClick={() => onDecide({ item, decision: "REJECTED" })}>
              <CircleX aria-hidden="true" />
              Reject
            </Button>
            <Button
              disabled={item.screeningOpen}
              onClick={() => onDecide({ item, decision: "APPROVED" })}
            >
              <CircleCheck aria-hidden="true" />
              {item.subjectType === "BATCH" ? "Approve batch" : "Approve payout"}
            </Button>
          </>
        ) : (
          <span className="text-[13.5px] text-psp-body">{item.cannotDecideReason}</span>
        )}
      </footer>
    </article>
  );
}

/**
 * PAY-03: what waits for a second person, oldest first. Staff decide what staff or a platform job
 * made; the merchant's own approvals show read-only. The maker sees no buttons.
 */
export function ApprovalQueue({
  initial,
  initialQuery,
}: {
  initial: ApprovalPage;
  initialQuery: ApprovalQuery;
}) {
  const list = usePagedList(initial, initialQuery, loadApprovalsPageAction);
  const page = list.data as ApprovalPage;
  const [deciding, setDeciding] = useState<Decision | null>(null);
  const [notice, setNotice] = useState("");
  const item = deciding?.item;
  const approve = deciding?.decision === "APPROVED";
  const kind = item?.subjectType === "BATCH" ? "batch" : "payout";
  const openScreening = item?.screening.filter(
    (row) => !row.reviewOutcome && row.result !== "CLEAR"
  );

  return (
    <div className="flex flex-col gap-5">
      <MoneyCards
        filtered={Boolean(list.query.merchantId || list.query.subjectType)}
        items={[
          {
            icon: Banknote,
            label: "Waiting for approval",
            sums: page.money.waiting,
            noun: "items",
            tone: "warning",
          },
        ]}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedFilter
          label="Queue"
          value={list.query.queue}
          onChange={(queue) => list.filter({ queue: queue as ApprovalQuery["queue"] })}
          options={[
            { value: "STAFF", label: "For staff", count: page.totals?.STAFF },
            { value: "MERCHANT", label: "Merchants' own", count: page.totals?.MERCHANT },
          ]}
        />
        <p className="text-[13px] text-psp-body">
          {list.query.queue === "STAFF"
            ? "Made by staff or a platform job. The maker can't decide their own."
            : "Made by a merchant's users or apps: their own checkers decide. Read-only here."}
        </p>
      </div>
      <FormBanner tone="success">{notice}</FormBanner>
      {list.error && (
        <p role="alert" className="rounded-xl bg-psp-danger-soft px-4 py-3 text-sm text-psp-danger">
          {list.error}
        </p>
      )}
      <div
        aria-busy={list.loading}
        className={cn("flex flex-col gap-4", list.loading && "opacity-60")}
      >
        {page.items.length ? (
          page.items.map((row) => (
            <ApprovalCard
              key={`${row.subjectType}-${row.publicId}`}
              item={row}
              onDecide={setDeciding}
            />
          ))
        ) : (
          <p className="card-shade rounded-2xl border border-psp-line bg-white p-6 text-sm text-psp-muted">
            Nothing is waiting for approval here.
          </p>
        )}
      </div>
      {page.totalItems > page.pageSize && (
        <Pagination
          layout="centered"
          page={page.page}
          pageSize={page.pageSize as PageSize}
          totalItems={page.totalItems}
          onPageChange={(next) => list.filter({ page: next }, false)}
          onPageSizeChange={(pageSize) => list.filter({ pageSize })}
          hint="Oldest waiting first"
        />
      )}

      <ConfirmActionDialog
        open={deciding !== null}
        onClose={() => setDeciding(null)}
        onStale={list.refresh}
        tone={approve ? "default" : "danger"}
        title={item ? `${approve ? "Approve" : "Reject"} ${kind} of ${describe(item)}?` : ""}
        effect={
          item && (
            <span className="flex flex-col gap-1.5">
              <span>
                Fee {formatMoney(item.feeAmount, item.currency)}, total debit{" "}
                {formatMoney(item.totalDebit, item.currency)} from {item.merchantName}.
              </span>
              <span>
                Screening:{" "}
                {openScreening?.length
                  ? openScreening
                      .map(
                        (row) =>
                          `${labelOf(SCREENING_TYPE_LABELS, row.screeningType)} ${row.result.toLowerCase()}`
                      )
                      .join(", ")
                  : "nothing open"}
                . Merchant today: {formatMoney(item.merchantToday.debited, item.currency)} of{" "}
                {formatMoney(item.merchantToday.dailyLimit, item.currency)}.
              </span>
              <span>
                {approve
                  ? "The payout service then sends it. This can't be undone here."
                  : "It is cancelled and the merchant's funds hold is released."}
              </span>
            </span>
          )
        }
        confirmLabel={
          approve ? (kind === "batch" ? "Approve batch" : "Approve payout") : `Reject ${kind}`
        }
        successMessage={approve ? "Approved" : "Rejected"}
        reason={
          approve
            ? undefined
            : { label: "Why is it rejected?", placeholder: "e.g. Invoice not received" }
        }
        onConfirm={({ reason, idempotencyKey }) => {
          if (!deciding) return Promise.resolve({ success: false, message: "Nothing to decide" });
          // The version now shown: after a refused stale decision the list holds the fresh item.
          const current = page.items.find((row) => row.publicId === deciding.item.publicId);
          return decideApprovalAction({
            subjectType: deciding.item.subjectType === "BATCH" ? "batch" : "payout",
            publicId: deciding.item.publicId,
            decision: deciding.decision,
            ...(reason ? { comment: reason } : {}),
            updatedAt: (current ?? deciding.item).updatedAt,
            idempotencyKey,
          });
        }}
        onDone={(message) => {
          const done = deciding;
          setDeciding(null);
          setNotice(done ? `${message}: ${done.item.reference}` : message);
          void list.refresh();
        }}
      />
    </div>
  );
}
