"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { CircleCheck, CircleX, ExternalLink, Hourglass, RotateCw, Skull, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { toolbarSelectClass } from "@/components/data-table/list-toolbar";
import { RegisterLayout } from "@/components/data-table/register-layout";
import { RowActions } from "@/components/data-table/row-actions";
import { serverSortable } from "@/components/data-table/sorting";
import { usePagedList } from "@/components/data-table/use-paged-list";
import { DateRangePicker } from "@/components/portal/date-range-picker";
import { Button } from "@/components/ui/button";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { FormBanner } from "@/components/ui/form-banner";
import { JsonViewer } from "@/components/ui/json-viewer";
import { FieldGrid } from "@/components/ui/record-parts";
import { SegmentedFilter } from "@/components/ui/segmented-filter";
import { StatusBadge } from "@/components/ui/status-badge";
import { titleCase } from "@/lib/format";
import { statusLook } from "@/lib/status";
import { formatDateTime } from "@/lib/time";
import {
  loadDeadPayoutWebhooksAction,
  loadPayoutWebhooksPageAction,
  resendDeadPayoutWebhooksAction,
  resendPayoutWebhookAction,
} from "../webhook-actions";
import {
  batchHref,
  PAYOUT_WEBHOOK_EVENTS,
  PAYOUT_WEBHOOK_LOOKS,
  PAYOUT_WEBHOOK_SORT_FIELDS,
  payoutHref,
  type DeadPayoutWebhookSummary,
  type PayoutWebhook,
  type PayoutWebhookAttempt,
  type PayoutWebhookDetail,
  type PayoutWebhookListQuery,
  type PayoutWebhookPage,
} from "../model";

export const payoutWebhookHref = (id: number) => `/payouts/webhooks/${id}`;
const STATUSES = ["FAILED", "DEAD", "PENDING", "DELIVERED"] as const;
const RESENDABLE = new Set(["FAILED", "DEAD"]);

function WebhookStatus({ value, description }: { value: string; description?: string | null }) {
  const look = statusLook(PAYOUT_WEBHOOK_LOOKS, value);
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <StatusBadge tone={look.tone}>{look.label}</StatusBadge>
      {description && <span className="text-[12.5px] text-psp-body">{description}</span>}
    </span>
  );
}

function attemptSummary(attempt: PayoutWebhookAttempt) {
  const answer = attempt.httpStatus ? `HTTP ${attempt.httpStatus}` : "No response";
  const time =
    attempt.responseMs === null
      ? ""
      : attempt.responseMs < 1000
        ? ` · ${attempt.responseMs} ms`
        : ` · ${(attempt.responseMs / 1000).toFixed(1)} s`;
  return `${answer}${time}`;
}

function subjectLink(subject: PayoutWebhook["subject"]) {
  if (!subject) return <span className="text-psp-muted">—</span>;
  const href =
    subject.type === "PAYOUT" ? payoutHref(subject.publicId) : batchHref(subject.publicId);
  return (
    <Link
      href={href}
      className="font-mono text-[13px] text-primary underline-offset-2 hover:underline"
      onClick={(event) => event.stopPropagation()}
    >
      {subject.label}
    </Link>
  );
}

const columns: DataColumn<PayoutWebhook>[] = [
  {
    id: "event",
    header: "Event · merchant",
    cell: (row) => (
      <span className="flex flex-col">
        <span className="font-semibold">{titleCase(row.eventType)}</span>
        <span className="text-[12.5px] text-psp-body">{row.merchantName}</span>
      </span>
    ),
  },
  { id: "about", header: "About", cell: (row) => subjectLink(row.subject) },
  {
    id: "attempts",
    header: "Attempts · last answer",
    cell: (row) => (
      <span className="flex flex-col">
        <span>{row.attemptCount}</span>
        <span className="text-[12.5px] text-psp-body">
          {row.lastAttempt ? attemptSummary(row.lastAttempt) : "Not tried yet"}
        </span>
      </span>
    ),
  },
  {
    id: "status",
    header: "Status",
    cell: (row) => <WebhookStatus value={row.status} description={row.statusDescription} />,
  },
  {
    id: "when",
    header: "Created · next try",
    cell: (row) => (
      <span className="flex flex-col whitespace-nowrap">
        <span>{formatDateTime(row.createdAt)}</span>
        {row.nextAttemptAt && (
          <span className="text-[12.5px] text-psp-body">
            Next {formatDateTime(row.nextAttemptAt)}
          </span>
        )}
      </span>
    ),
  },
];

export function PayoutWebhookRegister({
  initial,
  initialQuery,
  canResend,
}: {
  initial: PayoutWebhookPage;
  initialQuery: PayoutWebhookListQuery;
  canResend: boolean;
}) {
  const router = useRouter();
  const list = usePagedList(initial, initialQuery, loadPayoutWebhooksPageAction);
  const { query } = list;
  const page = list.data as PayoutWebhookPage;
  const totals = page.totals ?? {};
  const [resending, setResending] = useState<PayoutWebhook | null>(null);
  const [notice, setNotice] = useState("");

  return (
    <>
      <RegisterLayout
        stats={STATUSES.map((status) => ({
          icon: { FAILED: CircleX, DEAD: Skull, PENDING: Hourglass, DELIVERED: CircleCheck }[
            status
          ],
          value: totals[status] ?? 0,
          label: PAYOUT_WEBHOOK_LOOKS[status].label,
          tone: PAYOUT_WEBHOOK_LOOKS[status].tone,
          active: query.status === status,
        }))}
        banner={<FormBanner tone="success">{notice}</FormBanner>}
        tabs={
          <SegmentedFilter
            label="Payout webhook status"
            value={query.status ?? ""}
            onChange={(status) => list.filter({ status: status || undefined })}
            options={[
              ...STATUSES.map((status) => ({
                value: status,
                label: PAYOUT_WEBHOOK_LOOKS[status].label,
              })),
              { value: "", label: "All" },
            ]}
          />
        }
        toolbar={{
          search: {
            value: query.search ?? "",
            onChange: (search) => list.filter({ search }),
            label: "Search payout webhooks",
            placeholder: "Search by payout reference, batch reference or idempotency key",
          },
          filters: (
            <>
              {query.merchantId && (
                <button
                  type="button"
                  onClick={() => list.filter({ merchantId: undefined })}
                  className="inline-flex h-11 items-center gap-1.5 rounded-[10px] border border-psp-brand-line bg-psp-brand-soft px-3 text-[13px] font-semibold text-primary"
                >
                  Merchant #{query.merchantId}
                  <X size={14} aria-label="Clear merchant filter" />
                </button>
              )}
              <label>
                <span className="sr-only">Payout webhook event</span>
                <select
                  value={query.eventType ?? ""}
                  onChange={(event) => list.filter({ eventType: event.target.value || undefined })}
                  className={toolbarSelectClass}
                >
                  <option value="">Any event</option>
                  {PAYOUT_WEBHOOK_EVENTS.map((event) => (
                    <option key={event} value={event}>
                      {titleCase(event)}
                    </option>
                  ))}
                </select>
              </label>
              <DateRangePicker
                compact
                clearable
                value={{ from: query.fromDay ?? "", to: query.toDay ?? "" }}
                hint="created on, East Africa Time"
                busy={list.loading}
                onChange={(range) =>
                  list.filter({ fromDay: range.from || undefined, toDay: range.to || undefined })
                }
              />
            </>
          ),
        }}
        table={
          <DataTable
            framed={false}
            look="modern"
            label="Payout webhooks"
            columns={serverSortable(columns, Object.keys(PAYOUT_WEBHOOK_SORT_FIELDS))}
            sort={query.sort}
            onSortChange={(sort) => list.filter({ sort })}
            rows={page.items}
            getRowId={(row) => row.id}
            loading={list.loading}
            error={list.error || undefined}
            filtered={Boolean(
              query.eventType || query.search || query.fromDay || query.toDay || query.merchantId
            )}
            onRetry={list.refresh}
            onRowOpen={(row) => router.push(payoutWebhookHref(row.id))}
            openButton={!canResend}
            rowActions={
              canResend
                ? (row) => (
                    <RowActions
                      label={`${titleCase(row.eventType)} for ${row.merchantName}`}
                      actions={[
                        {
                          label: "Open webhook",
                          icon: ExternalLink,
                          onSelect: () => router.push(payoutWebhookHref(row.id)),
                        },
                        {
                          label: "Resend",
                          icon: RotateCw,
                          disabled: !RESENDABLE.has(row.status),
                          onSelect: () => setResending(row),
                        },
                      ]}
                    />
                  )
                : undefined
            }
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
            hint="Open a payout webhook to see its payload and attempts"
          />
        }
      />
      <ConfirmActionDialog
        open={resending !== null}
        onClose={() => setResending(null)}
        onStale={() => void list.refresh()}
        title={`Resend this ${resending ? titleCase(resending.eventType).toLowerCase() : ""} webhook?`}
        effect={
          <>
            It goes again to{" "}
            <span className="font-mono break-all">{resending?.webhookUrl ?? "no URL"}</span> with
            the same payload and idempotency key ({resending?.idempotencyKey}).
          </>
        }
        confirmLabel="Resend webhook"
        successMessage="Payout webhook queued"
        onConfirm={({ idempotencyKey }) => {
          if (!resending) return Promise.resolve({ success: false, message: "Refresh the page" });
          const current = page.items.find((row) => row.id === resending.id) ?? resending;
          return resendPayoutWebhookAction({
            webhookId: current.id,
            version: current.version,
            idempotencyKey,
          });
        }}
        onDone={(message) => {
          setResending(null);
          setNotice(message);
          void list.refresh();
        }}
      />
    </>
  );
}

function Card({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-heading text-lg font-bold text-psp-ink">{title}</h2>
        {note && <span className="text-[13px] text-psp-muted">{note}</span>}
      </div>
      {children}
    </section>
  );
}

export function PayoutWebhookDetailView({
  webhook,
  access,
  deadWebhookCount,
}: {
  webhook: PayoutWebhookDetail;
  access: { canResend: boolean; canBulkResend: boolean };
  deadWebhookCount: number | null;
}) {
  const router = useRouter();
  const [notice, setNotice] = useState("");
  const [dialog, setDialog] = useState<"resend" | "bulk" | null>(null);
  const [dead, setDead] = useState<DeadPayoutWebhookSummary | null>(null);
  const [deadError, setDeadError] = useState("");
  const actions = {
    resend: RESENDABLE.has(webhook.status) && access.canResend,
    bulkResendDead: access.canBulkResend && (deadWebhookCount ?? 0) > 0,
  };
  const done = (message: string) => {
    setDialog(null);
    setNotice(message);
    router.refresh();
  };
  async function openBulk() {
    setDeadError("");
    const reply = await loadDeadPayoutWebhooksAction(webhook.merchantId).catch(() => null);
    if (!reply?.success || !reply.data)
      return setDeadError(reply?.message ?? "Could not count the dead payout webhooks");
    if (reply.data.count === 0)
      return setDeadError(`${webhook.merchantName} has no dead payout webhooks.`);
    setDead(reply.data);
    setDialog("bulk");
  }

  return (
    <div className="flex flex-col gap-6">
      <FormBanner tone="success">{notice}</FormBanner>
      <section
        aria-label="Payout webhook"
        className="flex flex-wrap items-start justify-between gap-4 rounded-[16px] border border-psp-line bg-white p-5"
        style={{
          borderLeft: "4px solid var(--psp-workspace-payouts)",
          backgroundImage:
            "linear-gradient(135deg, color-mix(in srgb, var(--psp-workspace-payouts) 14%, white), white 70%)",
        }}
      >
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-[13px] text-psp-body">{webhook.merchantName}</p>
          <p className="font-heading text-[24px] font-bold text-psp-ink">
            {titleCase(webhook.eventType)}
          </p>
          <p className="text-[13.5px] break-all text-psp-body">
            To{" "}
            <span className="font-mono">{webhook.webhookUrl ?? "no payout webhook URL set"}</span>
          </p>
        </div>
        <WebhookStatus value={webhook.status} description={webhook.statusDescription} />
      </section>

      {(actions.resend || actions.bulkResendDead) && (
        <section aria-label="Actions" className="flex flex-wrap items-center gap-2">
          {actions.resend && (
            <Button onClick={() => setDialog("resend")}>Resend this webhook</Button>
          )}
          {actions.bulkResendDead && (
            <Button
              variant="outline"
              className="h-auto min-h-[42px] w-full max-w-full whitespace-normal text-left sm:w-auto"
              onClick={() => void openBulk()}
            >
              Resend all dead payout webhooks for {webhook.merchantName}
            </Button>
          )}
          {deadError && (
            <span role="alert" className="text-sm text-psp-body">
              {deadError}
            </span>
          )}
        </section>
      )}

      <Card title="Webhook">
        <FieldGrid
          fields={[
            [
              "Merchant's payout URL now",
              <span key="u" className="font-mono break-all">
                {webhook.webhookUrl ?? "Not set"}
              </span>,
            ],
            ["About", subjectLink(webhook.subject)],
            [
              "Idempotency key",
              <span key="k" className="font-mono">
                {webhook.idempotencyKey}
              </span>,
            ],
            ["Attempts", String(webhook.attemptCount)],
            ["Created", formatDateTime(webhook.createdAt)],
            ["Next try", webhook.nextAttemptAt ? formatDateTime(webhook.nextAttemptAt) : "—"],
          ]}
        />
        <JsonViewer value={webhook.payload} title="Webhook payload" label="View payload" />
      </Card>

      <Card title="Delivery attempts" note="Oldest first · times in East Africa Time">
        {webhook.attempts.length ? (
          <ol className="divide-y divide-psp-divider rounded-[14px] border border-psp-line bg-white">
            {webhook.attempts.map((attempt) => (
              <li
                key={attempt.attemptNo}
                className="flex flex-wrap items-center justify-between gap-3 px-[18px] py-3 text-sm"
              >
                <span className="font-semibold">Attempt {attempt.attemptNo}</span>
                <span className="font-mono text-[13px]">{attemptSummary(attempt)}</span>
                <span className="min-w-0 flex-1 text-psp-body">
                  {attempt.errorMessage ?? "Delivered"}
                </span>
                <span className="whitespace-nowrap text-psp-body">
                  {formatDateTime(attempt.attemptedAt)}
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="rounded-[14px] border border-psp-line bg-white p-[18px] text-sm text-psp-muted">
            Not tried yet.
          </p>
        )}
      </Card>

      <ConfirmActionDialog
        open={dialog === "resend"}
        onClose={() => setDialog(null)}
        onStale={router.refresh}
        title={`Resend this ${titleCase(webhook.eventType).toLowerCase()} webhook?`}
        effect={
          <>
            It goes again to{" "}
            <span className="font-mono break-all">{webhook.webhookUrl ?? "no URL"}</span> with the
            same payload and idempotency key ({webhook.idempotencyKey}), so the merchant can
            recognize it as a repeat.
          </>
        }
        confirmLabel="Resend webhook"
        successMessage="Payout webhook queued"
        onConfirm={({ idempotencyKey }) =>
          resendPayoutWebhookAction({
            webhookId: webhook.id,
            version: webhook.version,
            idempotencyKey,
          })
        }
        onDone={done}
      />
      <ConfirmActionDialog
        open={dialog === "bulk" && dead !== null}
        onClose={() => setDialog(null)}
        onStale={() => void openBulk()}
        title={`Resend ${dead?.count ?? 0} dead payout webhook${dead?.count === 1 ? "" : "s"} for ${webhook.merchantName}?`}
        effect={
          <>
            Every dead payout webhook goes again to{" "}
            <span className="font-mono break-all">{dead?.webhookUrl ?? "no URL"}</span>, each with
            its own payload and idempotency key.
          </>
        }
        confirmLabel={`Resend ${dead?.count ?? 0}`}
        successMessage={`${dead?.count ?? 0} payout webhooks queued`}
        onConfirm={({ idempotencyKey }) =>
          resendDeadPayoutWebhooksAction({
            merchantId: webhook.merchantId,
            expectedCount: dead?.count ?? 0,
            idempotencyKey,
          })
        }
        onDone={done}
      />
    </div>
  );
}
