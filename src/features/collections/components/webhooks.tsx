"use client";
import { useState } from "react";
import Link from "next/link";
import { CircleCheck, CircleX, ExternalLink, Hourglass, RotateCw, Skull, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { FilterSelect } from "@/components/data-table/list-toolbar";
import { RegisterLayout } from "@/components/data-table/register-layout";
import { RowActions } from "@/components/data-table/row-actions";
import { dateSortValue, withSortValues, type SortValues } from "@/components/data-table/sorting";
import { useClientSort } from "@/components/data-table/use-client-sort";
import { usePagedList } from "@/components/data-table/use-paged-list";
import { DateRangePicker } from "@/components/portal/date-range-picker";
import { Button } from "@/components/ui/button";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { FormBanner } from "@/components/ui/form-banner";
import { JsonViewer } from "@/components/ui/json-viewer";
import { FieldGrid } from "@/components/ui/record-parts";
import { SegmentedFilter } from "@/components/ui/segmented-filter";
import { titleCase } from "@/lib/format";
import { formatDateTime } from "@/lib/time";
import {
  loadDeadSummaryAction,
  loadWebhooksPageAction,
  resendDeadWebhooksAction,
  resendWebhookAction,
} from "../webhook-actions";
import {
  WEBHOOK_EVENTS,
  WEBHOOK_LOOKS,
  type WebhookAttempt,
  type WebhookDetail,
  type WebhookListQuery,
  type WebhookPage,
  type WebhookRow,
} from "../model";
import { webhookActions } from "../webhooks";
import { Card, Status, paymentHref, requestHref } from "./parts";

export const webhookHref = (id: number) => `/collections/webhooks/${id}`;
const STATUSES = ["FAILED", "DEAD", "PENDING", "DELIVERED"] as const;

/** "HTTP 503 · 1.2 s", "No response · 10 s" or the error alone. */
/** An attempt's answer in words: "HTTP 200 · 320 ms", "No response". */
export function attemptSummary(attempt: Pick<WebhookAttempt, "httpStatus" | "responseMs">) {
  const answer = attempt.httpStatus ? `HTTP ${attempt.httpStatus}` : "No response";
  const time =
    attempt.responseMs === null
      ? ""
      : attempt.responseMs < 1000
        ? ` · ${attempt.responseMs} ms`
        : ` · ${(attempt.responseMs / 1000).toFixed(1)} s`;
  return `${answer}${time}`;
}

const subjectLink = (subject: WebhookRow["subject"]) =>
  subject ? (
    <Link
      href={
        subject.type === "PAYMENT_REQUEST"
          ? requestHref(subject.publicId)
          : paymentHref(subject.publicId)
      }
      className="font-mono text-note text-primary underline-offset-2 hover:underline"
      onClick={(event) => event.stopPropagation()}
    >
      {subject.label}
    </Link>
  ) : (
    <span className="text-psp-muted">—</span>
  );

const columns: DataColumn<WebhookRow>[] = [
  {
    id: "event",
    header: "Event · merchant",
    cell: (row) => (
      <span className="flex flex-col">
        <span className="font-semibold">{titleCase(row.eventType)}</span>
        <span className="text-note text-psp-body">{row.merchantName}</span>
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
        <span className="text-note text-psp-body">
          {row.lastAttempt ? attemptSummary(row.lastAttempt) : "Not tried yet"}
        </span>
      </span>
    ),
  },
  {
    id: "status",
    header: "Status",
    cell: (row) => (
      <Status looks={WEBHOOK_LOOKS} value={row.status} description={row.statusDescription} />
    ),
  },
  {
    id: "when",
    header: "Created · next try",
    cell: (row) => (
      <span className="flex flex-col whitespace-nowrap">
        <span>{formatDateTime(row.createdAt)}</span>
        {row.nextAttemptAt && (
          <span className="text-note text-psp-body">Next {formatDateTime(row.nextAttemptAt)}</span>
        )}
      </span>
    ),
  },
];

/** Sorts the rows on screen; the API pages the list in its own order and takes no sort. */
const SORT_VALUES: SortValues<WebhookRow> = {
  attempts: (row) => row.attemptCount,
  when: (row) => dateSortValue(row.createdAt),
};

/** COL-05 list: every merchant webhook, newest first, by status. */
export function WebhookRegister({
  initial,
  initialQuery,
  canResend,
  merchantName,
}: {
  initial: WebhookPage;
  initialQuery: WebhookListQuery;
  /** psp.webhook.resend: a FAILED or DEAD row can be resent from its menu. */
  canResend: boolean;
  /** The merchant `initialQuery.merchantId` filters by, for its chip. */
  merchantName?: string;
}) {
  const router = useRouter();
  const list = usePagedList(initial, initialQuery, loadWebhooksPageAction);
  const { query } = list;
  const page = list.data as WebhookPage;
  const sortable = withSortValues(SORT_VALUES, columns);
  const { rows, sorting } = useClientSort(page.items, sortable);
  const totals = page.totals ?? {};
  const [resending, setResending] = useState<WebhookRow | null>(null);
  const [notice, setNotice] = useState("");
  return (
    <>
      <RegisterLayout
        stats={STATUSES.map((status) => ({
          icon: { FAILED: CircleX, DEAD: Skull, PENDING: Hourglass, DELIVERED: CircleCheck }[
            status
          ],
          value: totals[status] ?? 0,
          label: WEBHOOK_LOOKS[status].label,
          tone: WEBHOOK_LOOKS[status].tone,
          active: query.status === status,
        }))}
        banner={<FormBanner tone="success">{notice}</FormBanner>}
        tabs={
          <SegmentedFilter
            label="Webhook status"
            value={query.status ?? ""}
            onChange={(status) => list.filter({ status: status || undefined })}
            options={[
              ...STATUSES.map((status) => ({ value: status, label: WEBHOOK_LOOKS[status].label })),
              { value: "", label: "All" },
            ]}
          />
        }
        toolbar={{
          search: {
            value: query.search ?? "",
            onChange: (search) => list.filter({ search }),
            label: "Search webhooks",
            placeholder: "Receipt or transaction id",
          },
          filters: (
            <>
              {query.merchantId && (
                <button
                  type="button"
                  onClick={() => list.filter({ merchantId: undefined })}
                  className="inline-flex h-11 items-center gap-1.5 rounded-[10px] border border-psp-brand-line bg-psp-brand-soft px-3 text-note font-semibold text-primary"
                >
                  {merchantName ?? `Merchant #${query.merchantId}`}
                  <X size={14} aria-label="Clear merchant filter" />
                </button>
              )}
              <FilterSelect
                label="Event"
                value={query.eventType ?? ""}
                onChange={(value) => list.filter({ eventType: value || undefined })}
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
            label="Merchant webhooks"
            columns={sortable}
            {...sorting}
            rows={rows}
            getRowId={(row) => row.id}
            loading={list.loading}
            error={list.error || undefined}
            filtered={Boolean(query.eventType || query.search || query.fromDay || query.merchantId)}
            onRetry={list.refresh}
            onRowOpen={(row) => router.push(webhookHref(row.id))}
            openButton={false}
            rowActions={(row) => (
              <RowActions
                label={`${titleCase(row.eventType)} for ${row.merchantName}`}
                actions={[
                  {
                    label: "Open webhook",
                    icon: ExternalLink,
                    onSelect: () => router.push(webhookHref(row.id)),
                  },
                  {
                    label: "Resend",
                    icon: RotateCw,
                    disabled: !webhookActions(row.status, { canResend, canBulkResend: false })
                      .resend,
                    onSelect: () => setResending(row),
                  },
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
            hint="Open a webhook to see its attempts"
          />
        }
      />
      <ConfirmActionDialog
        open={resending !== null}
        onClose={() => setResending(null)}
        onStale={() => void list.refresh()}
        question={`Resend this ${resending ? titleCase(resending.eventType).toLowerCase() : ""} webhook?`}
        effect={
          <>
            It goes again to{" "}
            <span className="font-mono break-all">{resending?.webhookUrl ?? "no URL"}</span> with
            the same payload and idempotency key ({resending?.idempotencyKey}).
          </>
        }
        confirmLabel="Resend webhook"
        successMessage="Webhook queued again"
        onConfirm={({ idempotencyKey }) =>
          resendWebhookAction({
            webhookId: resending!.id,
            // The version now listed: after a refused stale resend the list holds the fresh row.
            updatedAt: (page.items.find((row) => row.id === resending!.id) ?? resending!).updatedAt,
            idempotencyKey,
          })
        }
        onDone={(message) => {
          setResending(null);
          setNotice(message);
          void list.refresh();
        }}
      />
    </>
  );
}

/** One webhook (COL-05): where it goes, what it says, every attempt, and the resend actions. */
export function WebhookDetailView({
  webhook,
  access,
}: {
  webhook: WebhookDetail;
  access: { canResend: boolean; canBulkResend: boolean };
}) {
  const router = useRouter();
  const [notice, setNotice] = useState("");
  const [dialog, setDialog] = useState<"resend" | "bulk" | null>(null);
  const [dead, setDead] = useState<{ count: number; webhookUrl: string | null } | null>(null);
  const [deadError, setDeadError] = useState("");
  const actions = webhookActions(webhook.status, access);
  const done = (message: string) => {
    setDialog(null);
    setNotice(message);
    router.refresh();
  };
  async function openBulk() {
    setDeadError("");
    const reply = await loadDeadSummaryAction(webhook.merchantId).catch(() => null);
    if (!reply?.success || !reply.data)
      return setDeadError(reply?.message ?? "Could not count the dead webhooks");
    if (reply.data.count === 0)
      return setDeadError(`${webhook.merchantName} has no dead webhooks.`);
    setDead(reply.data);
    setDialog("bulk");
  }

  return (
    <div className="flex flex-col gap-6">
      <FormBanner tone="success">{notice}</FormBanner>
      <section
        aria-label="Webhook"
        className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-psp-line surface-card p-5"
        style={{
          borderLeft: "4px solid var(--psp-workspace-collections)",
        }}
      >
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-note text-psp-body">{webhook.merchantName}</p>
          <p className="font-heading text-figure font-bold text-psp-ink">
            {titleCase(webhook.eventType)}
          </p>
          <p className="text-body break-all text-psp-body">
            To <span className="font-mono">{webhook.webhookUrl ?? "no webhook URL set"}</span>
          </p>
        </div>
        <Status
          looks={WEBHOOK_LOOKS}
          value={webhook.status}
          description={webhook.statusDescription}
        />
      </section>

      {(actions.resend || actions.bulkResendDead) && (
        <section aria-label="Actions" className="flex flex-wrap items-center gap-2">
          {actions.resend && (
            <Button onClick={() => setDialog("resend")}>Resend this webhook</Button>
          )}
          {actions.bulkResendDead && (
            <Button variant="outline" onClick={() => void openBulk()}>
              Resend all dead webhooks for {webhook.merchantName}
            </Button>
          )}
          {deadError && <span className="text-body text-psp-body">{deadError}</span>}
        </section>
      )}

      <Card title="Webhook">
        <FieldGrid
          fields={[
            [
              "Merchant's URL now",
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
        <div>
          <JsonViewer value={webhook.payload} title="Webhook payload" label="View payload" />
        </div>
      </Card>

      <Card title="Delivery attempts" note="Oldest first · times in East Africa Time">
        {webhook.attempts.length ? (
          <ol className="divide-y divide-psp-divider rounded-xl border border-psp-line surface-card">
            {webhook.attempts.map((attempt, index) => (
              <li
                key={attempt.attemptNo ?? index}
                className="flex flex-wrap items-center justify-between gap-3 px-[18px] py-3 text-body"
              >
                <span className="font-semibold">Attempt {attempt.attemptNo ?? index + 1}</span>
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
      </Card>

      <ConfirmActionDialog
        open={dialog === "resend"}
        onClose={() => setDialog(null)}
        onStale={router.refresh}
        question={`Resend this ${titleCase(webhook.eventType).toLowerCase()} webhook?`}
        effect={
          <>
            It goes again to{" "}
            <span className="font-mono break-all">{webhook.webhookUrl ?? "no URL"}</span> with the
            same payload and idempotency key ({webhook.idempotencyKey}), so the merchant can tell
            it&apos;s a repeat.
          </>
        }
        confirmLabel="Resend webhook"
        successMessage="Webhook queued again"
        onConfirm={({ idempotencyKey }) =>
          resendWebhookAction({
            webhookId: webhook.id,
            updatedAt: webhook.updatedAt,
            idempotencyKey,
          })
        }
        onDone={done}
      />
      <ConfirmActionDialog
        open={dialog === "bulk" && dead !== null}
        onClose={() => setDialog(null)}
        onStale={() => void openBulk()}
        question={`Resend ${dead?.count ?? 0} dead webhook${dead?.count === 1 ? "" : "s"} for ${webhook.merchantName}?`}
        effect={
          <>
            Every dead webhook goes again to{" "}
            <span className="font-mono break-all">{dead?.webhookUrl ?? "no URL"}</span>, each with
            its own payload and idempotency key. Check the URL is the one the merchant has fixed.
          </>
        }
        confirmLabel={`Resend ${dead?.count ?? 0}`}
        successMessage={`${dead?.count ?? 0} webhooks queued again`}
        onConfirm={({ idempotencyKey }) =>
          resendDeadWebhooksAction({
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
