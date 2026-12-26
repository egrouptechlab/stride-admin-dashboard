"use client";
import { useCallback, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, RefreshCw, RotateCw } from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { FilterSelect, ListToolbar, ToolbarInput } from "@/components/data-table/list-toolbar";
import { Pagination, PAGE_SIZES, type PageSize } from "@/components/data-table/pagination";
import { dateSortValue, textSortValue } from "@/components/data-table/sorting";
import { useClientSort } from "@/components/data-table/use-client-sort";
import { RowActions } from "@/components/data-table/row-actions";
import { DateRangePicker } from "@/components/portal/date-range-picker";
import { AlertBanner } from "@/components/ui/alert-banner";
import { Button } from "@/components/ui/button";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { FormBanner } from "@/components/ui/form-banner";
import { JsonViewer } from "@/components/ui/json-viewer";
import { FieldGrid } from "@/components/ui/record-parts";
import { StatusBadge } from "@/components/ui/status-badge";
import { statusLook } from "@/lib/status";
import { titleCase } from "@/lib/format";
import { formatDateTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { loadWebhooksPageAction, resendWebhookAction } from "../actions";
import {
  MAX_SERVICE_PAGE_SIZE,
  RESENDABLE_WEBHOOK_STATUSES,
  WEBHOOK_EVENTS,
  WEBHOOK_STATUSES,
  WEBHOOK_STATUS_LOOKS,
  type MerchantOption,
  type ServiceError,
  type WebhookDetail,
  type WebhookPage,
  type WebhookQuery,
  type WebhookRow,
} from "../model";
import { ServiceErrorNotice, showTime } from "./parts";

export const webhookHref = (id: number) => `/collections/webhooks/${id}`;

/** An attempt's answer in words: "HTTP 200 · 320 ms", "No response". */
export function attemptSummary(attempt: { httpStatus: number | null; responseMs: number | null }) {
  const answer = attempt.httpStatus ? `HTTP ${attempt.httpStatus}` : "No response";
  const time =
    attempt.responseMs === null
      ? ""
      : attempt.responseMs < 1000
        ? ` · ${attempt.responseMs} ms`
        : ` · ${(attempt.responseMs / 1000).toFixed(1)} s`;
  return `${answer}${time}`;
}

/** The subject a webhook's event is about: whichever id is set, cross-referenced by its own id. */
function subjectOf(row: Pick<WebhookRow, "paymentRequestId" | "receivedPaymentId">) {
  if (row.paymentRequestId) return `Payment request #${row.paymentRequestId}`;
  if (row.receivedPaymentId) return `Received payment #${row.receivedPaymentId}`;
  return "—";
}

const columns: DataColumn<WebhookRow>[] = [
  {
    id: "event",
    header: "Event · merchant",
    cell: (row) => (
      <span className="flex min-w-0 flex-col">
        <span className="font-semibold">{titleCase(row.eventType)}</span>
        <span className="truncate text-note text-psp-body">
          {row.merchantTradingName ?? `Merchant #${row.merchantId}`}
        </span>
      </span>
    ),
    sortValue: (row) => textSortValue(row.eventType),
  },
  {
    id: "about",
    header: "About",
    cell: (row) => subjectOf(row),
  },
  {
    id: "attempts",
    header: "Attempts",
    cell: (row) => row.attemptCount,
    sortValue: (row) => row.attemptCount,
  },
  {
    id: "status",
    header: "Status",
    cell: (row) => {
      const look = statusLook(WEBHOOK_STATUS_LOOKS, row.status);
      return (
        <span className="flex flex-col gap-0.5">
          <StatusBadge tone={look.tone}>{look.label}</StatusBadge>
          {row.statusDescription && (
            <span className="text-note text-psp-muted">{row.statusDescription}</span>
          )}
        </span>
      );
    },
    sortValue: (row) => row.status,
  },
  {
    id: "when",
    header: "Created · next try",
    cell: (row) => (
      <span className="flex flex-col whitespace-nowrap">
        <span>{showTime(row.createdAt)}</span>
        {row.nextAttemptAt && (
          <span className="text-note text-psp-body">Next {showTime(row.nextAttemptAt)}</span>
        )}
      </span>
    ),
    sortValue: (row) => dateSortValue(row.createdAt),
  },
];

/**
 * Merchant webhook deliveries (COL-05) from collection-service (`GET /reports/webhooks`): every
 * delivery attempt's outcome, newest first, server-paged. A FAILED or DEAD row can be resent.
 */
export function Webhooks({
  initial,
  initialError,
  initialQuery,
  merchants,
  canResend,
}: {
  initial: WebhookPage | null;
  initialError: ServiceError | string | null;
  initialQuery: WebhookQuery;
  /** Null when the list couldn't be loaded; the filter then says so. */
  merchants: MerchantOption[] | null;
  canResend: boolean;
}) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [data, setData] = useState(initial);
  const [error, setError] = useState<ServiceError | string | null>(initialError);
  const [pending, startTransition] = useTransition();
  const [resending, setResending] = useState<WebhookRow | null>(null);
  const [notice, setNotice] = useState("");

  const load = useCallback((next: WebhookQuery) => {
    setQuery(next);
    startTransition(async () => {
      const reply = await loadWebhooksPageAction(next);
      if (reply.success) {
        setData(reply.data);
        setError(null);
      } else setError(reply.error ?? reply.message);
    });
  }, []);
  const update = (change: Partial<WebhookQuery>) => load({ ...query, page: 1, ...change });

  const rows = data?.records ?? [];
  const sorted = useClientSort(rows, columns);
  const filtered = Boolean(query.merchantId || query.status || query.eventType || query.search);

  return (
    <div className="flex flex-col gap-4">
      {notice && <FormBanner tone="success">{notice}</FormBanner>}
      <ListToolbar
        filters={
          <>
            <FilterSelect
              label="Merchant"
              value={query.merchantId}
              onChange={(value) => update({ merchantId: value })}
            >
              <option value="">
                {merchants === null ? "Merchants unavailable" : "Any merchant"}
              </option>
              {(merchants ?? []).map((merchant) => (
                <option key={merchant.id} value={String(merchant.id)}>
                  {merchant.label}
                </option>
              ))}
            </FilterSelect>
            <FilterSelect
              label="Status"
              value={query.status}
              onChange={(value) => update({ status: value })}
            >
              <option value="">Any status</option>
              {WEBHOOK_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {statusLook(WEBHOOK_STATUS_LOOKS, status).label}
                </option>
              ))}
            </FilterSelect>
            <FilterSelect
              label="Event"
              value={query.eventType}
              onChange={(value) => update({ eventType: value })}
            >
              <option value="">Any event</option>
              {WEBHOOK_EVENTS.map((code) => (
                <option key={code} value={code}>
                  {titleCase(code)}
                </option>
              ))}
            </FilterSelect>
            <DateRangePicker
              compact
              clearable
              value={{ from: query.fromDay, to: query.toDay }}
              onChange={(range) => update({ fromDay: range.from, toDay: range.to })}
              hint="UTC days, when the webhook was created"
              busy={pending}
            />
            <ToolbarInput
              label="Search"
              placeholder="Idempotency key"
              value={query.search}
              onChange={(value) => update({ search: value })}
            />
          </>
        }
        actions={
          <Button variant="outline" onClick={() => load(query)} disabled={pending}>
            <RefreshCw aria-hidden="true" className={cn(pending && "animate-spin")} />
            Refresh
          </Button>
        }
      />

      {error && typeof error === "string" && <AlertBanner tone="danger">{error}</AlertBanner>}
      {error && typeof error !== "string" && (
        <ServiceErrorNotice error={error} onRetry={() => load(query)} />
      )}

      <section aria-label="Merchant webhooks" className="overflow-hidden rounded-xl surface-paper">
        <DataTable
          columns={columns}
          rows={sorted.rows}
          {...sorted.sorting}
          getRowId={(row) => String(row.id)}
          label="Merchant webhooks"
          loading={!data && pending}
          error={!data && error ? "The report could not be loaded." : undefined}
          onRetry={() => load(query)}
          filtered={filtered}
          onRowOpen={(row) => router.push(webhookHref(row.id))}
          rowActions={(row) => (
            <RowActions
              label={`${titleCase(row.eventType)} for ${row.merchantTradingName ?? row.merchantId}`}
              actions={[
                {
                  label: "Open webhook",
                  icon: ExternalLink,
                  onSelect: () => router.push(webhookHref(row.id)),
                },
                {
                  label: "Resend",
                  icon: RotateCw,
                  disabled:
                    !canResend ||
                    !RESENDABLE_WEBHOOK_STATUSES.includes(
                      row.status as (typeof RESENDABLE_WEBHOOK_STATUSES)[number]
                    ),
                  onSelect: () => setResending(row),
                },
              ]}
            />
          )}
          framed={false}
          look="modern"
        />
        {data && (
          <div className="border-t border-psp-divider px-5 py-3">
            <Pagination
              page={query.page}
              pageSize={
                (PAGE_SIZES as readonly number[]).includes(query.pageSize)
                  ? (query.pageSize as PageSize)
                  : 25
              }
              totalItems={data.totalRecords}
              onPageChange={(page) => load({ ...query, page })}
              onPageSizeChange={(size) =>
                update({ pageSize: Math.min(size, MAX_SERVICE_PAGE_SIZE) })
              }
            />
          </div>
        )}
      </section>

      <ConfirmActionDialog
        open={resending !== null}
        onClose={() => setResending(null)}
        question={`Resend this ${resending ? titleCase(resending.eventType).toLowerCase() : ""} webhook?`}
        effect={
          <>
            It goes again to{" "}
            {resending?.merchantTradingName ?? `merchant #${resending?.merchantId}`}
            &apos;s endpoint with the same idempotency key ({resending?.idempotencyKey}).
          </>
        }
        confirmLabel="Resend webhook"
        successMessage="Webhook queued again"
        onConfirm={async () => {
          const reply = await resendWebhookAction(resending!.id);
          return reply.success
            ? { success: true, message: "Webhook queued again" }
            : {
                success: false,
                message: reply.message,
                resultCode: reply.error?.status ?? undefined,
              };
        }}
        onDone={(message) => {
          setResending(null);
          setNotice(message);
          load(query);
        }}
        onStale={() => load(query)}
      />
    </div>
  );
}

/** One webhook (COL-05): its row, payload and every delivery attempt, oldest first. */
export function WebhookDetailView({
  webhook,
  canResend,
}: {
  webhook: WebhookDetail;
  canResend: boolean;
}) {
  const router = useRouter();
  const [notice, setNotice] = useState("");
  const [resending, setResending] = useState(false);
  const look = statusLook(WEBHOOK_STATUS_LOOKS, webhook.row.status);
  const resendable = RESENDABLE_WEBHOOK_STATUSES.includes(
    webhook.row.status as (typeof RESENDABLE_WEBHOOK_STATUSES)[number]
  );

  return (
    <div className="flex flex-col gap-6">
      {notice && <FormBanner tone="success">{notice}</FormBanner>}
      <section
        aria-label="Webhook"
        className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-psp-line surface-card p-5"
        style={{ borderLeft: "4px solid var(--psp-workspace-collections)" }}
      >
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-note text-psp-body">
            {webhook.row.merchantTradingName ?? `Merchant #${webhook.row.merchantId}`}
          </p>
          <p className="font-heading text-figure font-bold text-psp-ink">
            {titleCase(webhook.row.eventType)}
          </p>
          <p className="text-body text-psp-body">About {subjectOf(webhook.row)}</p>
        </div>
        <span className="flex flex-col items-end gap-0.5">
          <StatusBadge tone={look.tone}>{look.label}</StatusBadge>
          {webhook.row.statusDescription && (
            <span className="text-note text-psp-muted">{webhook.row.statusDescription}</span>
          )}
        </span>
      </section>

      {canResend && resendable && (
        <section aria-label="Actions" className="flex flex-wrap items-center gap-2">
          <Button onClick={() => setResending(true)}>Resend this webhook</Button>
        </section>
      )}

      <FieldGrid
        fields={[
          [
            "Idempotency key",
            <span key="k" className="font-mono">
              {webhook.row.idempotencyKey}
            </span>,
          ],
          ["Attempts", String(webhook.row.attemptCount)],
          ["Created", formatDateTime(webhook.row.createdAt)],
          ["Next try", webhook.row.nextAttemptAt ? formatDateTime(webhook.row.nextAttemptAt) : "—"],
        ]}
      />
      <div>
        <JsonViewer value={webhook.payload} title="Webhook payload" label="View payload" />
      </div>

      <section aria-label="Delivery attempts" className="flex flex-col gap-2">
        <h2 className="text-body font-semibold text-psp-ink">Delivery attempts</h2>
        <p className="text-note text-psp-muted">Oldest first</p>
        {webhook.attempts.length ? (
          <ol className="divide-y divide-psp-divider rounded-xl border border-psp-line surface-card">
            {webhook.attempts.map((attempt) => (
              <li
                key={attempt.attemptNo}
                className="flex flex-wrap items-center justify-between gap-3 px-[18px] py-3 text-body"
              >
                <span className="font-semibold">Attempt {attempt.attemptNo}</span>
                <span className="font-mono text-note">{attemptSummary(attempt)}</span>
                <span className="min-w-0 flex-1 text-psp-body">
                  {attempt.errorMessage ?? "Delivered"}
                </span>
                <span className="whitespace-nowrap text-psp-body">
                  {formatDateTime(attempt.createdAt)}
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="rounded-xl border border-psp-line surface-card p-[18px] text-body text-psp-muted">
            Not tried yet.
          </p>
        )}
      </section>

      <ConfirmActionDialog
        open={resending}
        onClose={() => setResending(false)}
        question={`Resend this ${titleCase(webhook.row.eventType).toLowerCase()} webhook?`}
        effect={
          <>
            It goes again with the same idempotency key ({webhook.row.idempotencyKey}), so the
            merchant can tell it&apos;s a repeat.
          </>
        }
        confirmLabel="Resend webhook"
        successMessage="Webhook queued again"
        onConfirm={async () => {
          const reply = await resendWebhookAction(webhook.row.id);
          return reply.success
            ? { success: true, message: "Webhook queued again" }
            : {
                success: false,
                message: reply.message,
                resultCode: reply.error?.status ?? undefined,
              };
        }}
        onDone={(message) => {
          setResending(false);
          setNotice(message);
          router.refresh();
        }}
        onStale={() => router.refresh()}
      />
    </div>
  );
}
