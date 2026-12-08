"use client";
import { useRouter } from "next/navigation";
import { CircleCheck, CircleX, ExternalLink, Hash, Inbox, MessagesSquare } from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { FilterSelect } from "@/components/data-table/list-toolbar";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { RegisterLayout } from "@/components/data-table/register-layout";
import { RowActions } from "@/components/data-table/row-actions";
import { serverSortable } from "@/components/data-table/sorting";
import { usePagedList } from "@/components/data-table/use-paged-list";
import { DateRangePicker } from "@/components/portal/date-range-picker";
import { Identifier } from "@/components/ui/identifier";
import { JsonViewer } from "@/components/ui/json-viewer";
import { Money } from "@/components/ui/money";
import { FieldGrid } from "@/components/ui/record-parts";
import { titleCase } from "@/lib/format";
import { DEFAULT_PHONE_COUNTRY, formatPhoneInput } from "@/lib/phone";
import { formatDateTime } from "@/lib/time";
import { loadMessagesPageAction } from "../message-actions";
import {
  DECISION_LOOKS,
  MESSAGE_SORT_FIELDS,
  PAYMENT_LOOKS,
  SUSPENSE_STATUS_LOOKS,
  type MessageListQuery,
  type MessagePage,
  type Paybill,
  type PaybillMessage,
  type PaybillMessageDetail,
} from "../model";
import { parseReference } from "../reference";
import { SUSPENSE_REASONS, reasonLabel } from "../suspense";
import { Card, MerchantName, RecordLink, Status, paymentHref } from "./parts";

export const messageHref = (id: number) => `/collections/callbacks/${id}`;
const phone = (digits: string | null, masked: string | null) =>
  digits ? formatPhoneInput(digits, DEFAULT_PHONE_COUNTRY) : (masked ?? "—");
/** A typed bill ref that is a valid reference code can be looked up on its paybill. */
const lookupHref = (row: PaybillMessage) => {
  const parsed = row.billRefRaw ? parseReference(row.billRefRaw) : null;
  return parsed?.ok
    ? `/collections/references?paybill=${row.paybill.id}&code=${parsed.code}`
    : null;
};

const columns: DataColumn<PaybillMessage>[] = [
  {
    id: "receipt",
    header: "Receipt · stage",
    cell: (row) => (
      <span className="flex flex-col">
        <span className="font-mono text-note">{row.receipt}</span>
        <span className="text-note text-psp-body">{titleCase(row.stage)}</span>
      </span>
    ),
  },
  {
    id: "paybill",
    header: "Paybill",
    cell: (row) => <span className="font-mono text-note">{row.paybill.shortcode}</span>,
  },
  {
    id: "typed",
    header: "Account number",
    cell: (row) =>
      row.billRefRaw ? (
        <span className="font-mono text-note whitespace-pre">{row.billRefRaw}</span>
      ) : (
        <span className="text-psp-muted">None</span>
      ),
  },
  {
    id: "payer",
    header: "Payer",
    cell: (row) => (
      <span className="font-mono text-note whitespace-nowrap">
        {phone(row.payerNumber, row.payerMasked)}
      </span>
    ),
  },
  {
    id: "amount",
    header: "Amount",
    className: "text-right",
    cell: (row) => (
      <Money amount={row.rawAmount} currency={row.currency} className="font-semibold" />
    ),
  },
  {
    id: "matched",
    header: "Matched",
    cell: (row) => (
      <span className="flex flex-col">
        <span>
          {row.matchedService ? row.matchedService.merchantName : titleCase(row.matchMethod)}
        </span>
        <span className="text-note text-psp-body">
          {row.matchedService
            ? `${row.matchedService.serviceCode} · ${titleCase(row.matchMethod)}`
            : "No service"}
        </span>
      </span>
    ),
  },
  {
    id: "decision",
    header: "Decision",
    cell: (row) => (
      <Status
        looks={DECISION_LOOKS}
        value={row.decision}
        description={row.reasonCode ? reasonLabel(row.reasonCode) : null}
      />
    ),
  },
  {
    id: "received",
    header: "Received",
    cell: (row) => <span className="whitespace-nowrap">{formatDateTime(row.createdAt)}</span>,
  },
];

/**
 * COL-03: every C2B validation and confirmation message from the paybills, newest first, as the
 * provider sent it. Read-only; nothing here is ever edited or deleted.
 */
export function MessageRegister({
  initial,
  initialQuery,
  paybills,
}: {
  initial: MessagePage;
  initialQuery: MessageListQuery;
  paybills: Paybill[];
}) {
  const router = useRouter();
  const list = usePagedList(initial, initialQuery, loadMessagesPageAction);
  const { query } = list;
  const page = list.data as MessagePage;
  const totals = page.totals ?? {};
  const select = (
    label: string,
    value: string | number | undefined,
    onChange: (value: string) => void,
    all: string,
    choices: readonly (readonly [string, string])[]
  ) => (
    <FilterSelect label={label} value={value ?? ""} onChange={(value) => onChange(value)}>
      <option value="">{all}</option>
      {choices.map(([code, name]) => (
        <option key={code} value={code}>
          {name}
        </option>
      ))}
    </FilterSelect>
  );
  return (
    <RegisterLayout
      stats={[
        {
          icon: MessagesSquare,
          value: Object.values(totals).reduce((a, b) => a + b, 0),
          label: "Callbacks",
        },
        {
          icon: CircleCheck,
          value: totals.ACCEPTED ?? 0,
          label: "Accepted",
          tone: "success",
          active: query.decision === "ACCEPTED",
        },
        {
          icon: Inbox,
          value: totals.SUSPENSE ?? 0,
          label: "To suspense",
          tone: "warning",
          active: query.decision === "SUSPENSE",
        },
        {
          icon: CircleX,
          value: totals.REJECTED ?? 0,
          label: "Rejected",
          tone: "danger",
          active: query.decision === "REJECTED",
        },
      ]}
      toolbar={{
        search: {
          value: query.search ?? "",
          onChange: (search) => list.filter({ search }),
          label: "Search provider callbacks",
          placeholder: "Receipt or account number",
        },
        filters: (
          <>
            {select(
              "Decision",
              query.decision,
              (value) => list.filter({ decision: value || undefined }),
              "Any decision",
              Object.entries(DECISION_LOOKS).map(([code, look]) => [code, look.label] as const)
            )}
            <DateRangePicker
              compact
              clearable
              value={{ from: query.fromDay ?? "", to: query.toDay ?? "" }}
              hint="received on, East Africa Time"
              busy={list.loading}
              onChange={(range) =>
                list.filter({ fromDay: range.from || undefined, toDay: range.to || undefined })
              }
            />
          </>
        ),
        advancedFilters: {
          active: [
            ...(query.paybillId ? ["Paybill"] : []),
            ...(query.stage ? ["Stage"] : []),
            ...(query.reasonCode ? ["Reason"] : []),
          ],
          content: (
            <>
              {select(
                "Paybill",
                query.paybillId,
                (value) => list.filter({ paybillId: value ? Number(value) : undefined }),
                "All paybills",
                paybills.map(
                  (paybill) =>
                    [String(paybill.id), `${paybill.shortcode} · ${paybill.name}`] as const
                )
              )}
              {select(
                "Stage",
                query.stage,
                (value) =>
                  list.filter({ stage: (value || undefined) as MessageListQuery["stage"] }),
                "Both stages",
                [
                  ["VALIDATION", "Validation"],
                  ["CONFIRMATION", "Confirmation"],
                ]
              )}
              {select(
                "Reason",
                query.reasonCode,
                (value) => list.filter({ reasonCode: value || undefined }),
                "Any reason",
                Object.entries(SUSPENSE_REASONS)
              )}
            </>
          ),
        },
      }}
      table={
        <DataTable
          framed={false}
          look="modern"
          label="Provider callbacks"
          columns={serverSortable(columns, Object.keys(MESSAGE_SORT_FIELDS))}
          sort={query.sort}
          onSortChange={(sort) => list.filter({ sort })}
          rows={page.items}
          getRowId={(row) => row.id}
          loading={list.loading}
          error={list.error || undefined}
          filtered={Boolean(
            query.paybillId ||
            query.stage ||
            query.decision ||
            query.reasonCode ||
            query.search ||
            query.fromDay
          )}
          onRetry={list.refresh}
          onRowOpen={(row) => router.push(messageHref(row.id))}
          openButton={false}
          rowActions={(row) => {
            const lookup = lookupHref(row);
            return (
              <RowActions
                label={`${titleCase(row.stage)} ${row.receipt}`}
                actions={[
                  {
                    label: "Open callback",
                    icon: ExternalLink,
                    onSelect: () => router.push(messageHref(row.id)),
                  },
                  {
                    label: "Look up what they typed",
                    icon: Hash,
                    disabled: !lookup,
                    onSelect: () => lookup && router.push(lookup),
                  },
                ]}
              />
            );
          }}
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
          hint="Open a callback to see the raw payload"
        />
      }
    />
  );
}

/** One provider callback (COL-03): its fields as sent, the raw payload and what it led to. */
export function MessageDetailView({
  message,
  canOpenMerchant,
}: {
  message: PaybillMessageDetail;
  canOpenMerchant: boolean;
}) {
  return (
    <div className="flex flex-col gap-6">
      <section
        aria-label="Callback"
        className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-psp-line surface-card p-5"
        style={{
          borderLeft: "4px solid var(--psp-workspace-collections)",
        }}
      >
        <div className="flex min-w-0 flex-col gap-1">
          <Identifier value={message.receipt} keep={12} className="text-psp-body" />
          <p className="font-heading text-figure font-bold text-psp-ink">
            <Money amount={message.rawAmount} currency={message.currency} />
          </p>
          <p className="text-body text-psp-body">
            {titleCase(message.stage)} · paybill {message.paybill.shortcode} ·{" "}
            {formatDateTime(message.createdAt)}
          </p>
        </div>
        <Status
          looks={DECISION_LOOKS}
          value={message.decision}
          description={message.reasonCode ? reasonLabel(message.reasonCode) : null}
        />
      </section>

      <Card title="Callback" note="As the provider sent it; never edited">
        <FieldGrid
          fields={[
            [
              "Account number",
              message.billRefRaw ? (
                <span key="t" className="font-mono whitespace-pre">
                  {message.billRefRaw}
                </span>
              ) : (
                "Nothing"
              ),
            ],
            [
              "Payer",
              <span key="p" className="font-mono">
                {phone(message.payerNumber, message.payerMasked)}
              </span>,
            ],
            ["Matched by", titleCase(message.matchMethod)],
            [
              "Matched merchant",
              message.matchedService ? (
                <span key="m">
                  <MerchantName
                    id={message.matchedService.merchantId}
                    name={message.matchedService.merchantName}
                    canOpen={canOpenMerchant}
                  />{" "}
                  · {message.matchedService.serviceCode}
                </span>
              ) : (
                "None"
              ),
            ],
            ["Matched reference", message.matchedReferenceCode ?? "None"],
            ["Provider time", message.providerTime ? formatDateTime(message.providerTime) : "—"],
          ]}
        />
        <div>
          <JsonViewer value={message.rawPayload} title={`${titleCase(message.stage)} payload`} />
        </div>
      </Card>

      <Card title="What it led to">
        <div className="flex flex-col gap-2 rounded-xl border border-psp-line surface-card p-[18px] text-body">
          {message.receivedPayment ? (
            <span className="flex flex-wrap items-center gap-2">
              Payment
              <RecordLink
                href={paymentHref(message.receivedPayment.publicId)}
                label={<span className="font-mono">{message.receipt}</span>}
                looks={PAYMENT_LOOKS}
                status={message.receivedPayment.status}
              />
            </span>
          ) : (
            <span className="text-psp-muted">No received payment for this receipt.</span>
          )}
          {message.suspenseCase && (
            <span className="flex flex-wrap items-center gap-2">
              Suspense case
              <RecordLink
                href={`/collections/suspense/${message.suspenseCase.id}`}
                label={`#${message.suspenseCase.id}`}
                looks={SUSPENSE_STATUS_LOOKS}
                status={message.suspenseCase.status}
              />
            </span>
          )}
        </div>
      </Card>
    </div>
  );
}
