"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { toolbarSelectClass } from "@/components/data-table/list-toolbar";
import { RegisterLayout } from "@/components/data-table/register-layout";
import { RowActions } from "@/components/data-table/row-actions";
import { serverSortable } from "@/components/data-table/sorting";
import { usePagedList } from "@/components/data-table/use-paged-list";
import { DateRangePicker } from "@/components/portal/date-range-picker";
import { Identifier } from "@/components/ui/identifier";
import { Money } from "@/components/ui/money";
import { SegmentedNav } from "@/components/ui/segmented-filter";
import { titleCase } from "@/lib/format";
import { DEFAULT_PHONE_COUNTRY, formatPhoneInput } from "@/lib/phone";
import { formatDateTime } from "@/lib/time";
import {
  ArrowDownToLine,
  Banknote,
  CircleCheck,
  CircleX,
  ExternalLink,
  Hash,
  Hourglass,
  Inbox,
  Receipt,
  Send,
  Wallet,
  Webhook,
  X,
} from "lucide-react";
import { feeSums } from "@/lib/money-cards";
import { loadPaymentsPageAction, loadPushesPageAction, loadRequestsPageAction } from "../actions";
import { formatSeconds } from "@/lib/dashboard-series";
import {
  ATTEMPT_LOOKS,
  PUSH_SORT_FIELDS,
  type PushListQuery,
  type PushPage,
  type PushRow,
  PAYMENT_LOOKS,
  PAYMENT_SORT_FIELDS,
  REQUEST_LOOKS,
  REQUEST_SORT_FIELDS,
  SOURCE_LABELS,
  paymentModeLabel,
  type Paybill,
  type PaymentListQuery,
  type PaymentPage,
  type PaymentSummary,
  type RequestListQuery,
  type RequestPage,
  type RequestSummary,
} from "../model";
import { groupReference, notPostedFor } from "../reference";
import { paymentHref, requestHref, Status } from "./parts";

/** Payments has two lists (COL-01); each is its own page so a filter link can open either. */
export function PaymentsNav({ current }: { current: "requests" | "pushes" | "payments" }) {
  return (
    <SegmentedNav
      label="Payments"
      items={[
        {
          href: "/collections/requests",
          label: "Payment requests",
          current: current === "requests",
        },
        {
          href: "/collections/pushes",
          label: "STK pushes",
          current: current === "pushes",
        },
        {
          href: "/collections/payments",
          label: "Received payments",
          current: current === "payments",
        },
      ]}
    />
  );
}

/** Any filter on, so the money cards say they follow them. */
const requestsFiltered = (query: RequestListQuery) =>
  Boolean(query.status || query.paybillId || query.search || query.fromDay);
const paymentsFiltered = (query: PaymentListQuery) =>
  Boolean(
    query.status ||
    query.paybillId ||
    query.search ||
    query.fromDay ||
    query.source ||
    query.posted ||
    query.merchantId ||
    query.currency
  );

const who = (row: { merchantName: string | null; serviceCode: string | null }) =>
  row.merchantName ? (
    <span className="flex flex-col">
      <span className="font-semibold">{row.merchantName}</span>
      <span className="text-[12.5px] text-psp-body">{row.serviceCode}</span>
    </span>
  ) : (
    <span className="text-psp-muted">Not allocated</span>
  );

const requestColumns: DataColumn<RequestSummary>[] = [
  {
    id: "txn",
    header: "Transaction · reference",
    cell: (row) => (
      <span className="flex flex-col">
        <span className="font-mono text-[13px]">{row.merchantTransactionId}</span>
        <span className="font-mono text-[12.5px] whitespace-nowrap text-psp-body">
          {row.referenceCode ? groupReference(row.referenceCode) : "No reference"}
        </span>
      </span>
    ),
  },
  { id: "merchant", header: "Merchant · service", cell: who },
  {
    id: "payer",
    header: "Payer",
    cell: (row) => (
      <span className="font-mono text-[13px] whitespace-nowrap">
        {formatPhoneInput(row.payerNumber, DEFAULT_PHONE_COUNTRY)}
      </span>
    ),
  },
  {
    id: "provider",
    header: "Provider · mode",
    cell: (row) => (
      <span className="flex flex-col">
        <span className="font-semibold whitespace-nowrap">{row.provider.name}</span>
        <span className="text-[12.5px] text-psp-body">{paymentModeLabel(row.paymentMode)}</span>
      </span>
    ),
  },
  {
    id: "amount",
    header: "Amount",
    className: "text-right",
    cell: (row) => <Money amount={row.amount} currency={row.currency} className="font-semibold" />,
  },
  {
    id: "charges",
    header: "Charges",
    className: "text-right",
    cell: (row) => <Money amount={row.feeAmount} currency={row.currency} />,
  },
  {
    id: "chargedTo",
    header: "Charged to",
    cell: (row) => (row.feePaidByCustomer ? "Customer" : "Merchant"),
  },
  {
    id: "providerCharge",
    header: "Provider fee",
    className: "text-right",
    cell: (row) => <Money amount={row.providerCharge} currency={row.currency} />,
  },
  {
    id: "commission",
    header: "Commission",
    className: "text-right",
    cell: (row) => <Money amount={row.pspCommission} currency={row.currency} />,
  },
  {
    id: "status",
    header: "Status",
    cell: (row) => <Status looks={REQUEST_LOOKS} value={row.status} />,
  },
  {
    id: "created",
    header: "Created",
    cell: (row) => <span className="whitespace-nowrap">{formatDateTime(row.createdAt)}</span>,
  },
];

const paymentColumns = (now: Date): DataColumn<PaymentSummary>[] => [
  { id: "receipt", header: "Receipt", cell: (row) => <Identifier value={row.receipt} keep={12} /> },
  {
    id: "request",
    header: "Request · reference",
    cell: (row) =>
      row.request ? (
        <span className="flex flex-col">
          <Link
            href={requestHref(row.request.publicId)}
            onClick={(event) => event.stopPropagation()}
            className="font-mono text-[13px] text-primary underline-offset-2 hover:underline"
          >
            {row.request.merchantTransactionId}
          </Link>
          <span className="font-mono text-[12.5px] whitespace-nowrap text-psp-body">
            {row.referenceCode ? groupReference(row.referenceCode) : "No reference"}
          </span>
        </span>
      ) : (
        <span className="text-[13px] text-psp-muted">No request</span>
      ),
  },
  {
    id: "paybill",
    header: "Paybill · source",
    cell: (row) => (
      <span className="flex flex-col">
        <span className="font-mono text-[13px]">{row.paybill.shortcode}</span>
        <span className="text-[12.5px] text-psp-body">
          {SOURCE_LABELS[row.source] ?? row.source}
        </span>
      </span>
    ),
  },
  { id: "merchant", header: "Merchant · service", cell: who },
  {
    id: "allocation",
    header: "Matched by",
    cell: (row) => (row.allocationMethod ? titleCase(row.allocationMethod) : "—"),
  },
  {
    id: "amount",
    header: "Amount",
    className: "text-right",
    cell: (row) => <Money amount={row.amount} currency={row.currency} className="font-semibold" />,
  },
  {
    id: "net",
    header: "Net amount",
    className: "text-right",
    cell: (row) => <Money amount={row.netAmount} currency={row.currency} />,
  },
  {
    id: "status",
    header: "Status",
    cell: (row) => {
      const waiting = notPostedFor(row, now);
      return (
        <span className="flex flex-col items-start gap-1">
          <Status looks={PAYMENT_LOOKS} value={row.status} />
          {waiting && (
            <span className="text-[12.5px] font-semibold text-psp-warning">
              Not yet posted · {waiting}
            </span>
          )}
        </span>
      );
    },
  },
  {
    id: "received",
    header: "Received",
    cell: (row) => <span className="whitespace-nowrap">{formatDateTime(row.receivedAt)}</span>,
  },
];

function PaybillFilter({
  paybills,
  value,
  onChange,
}: {
  paybills: Paybill[];
  value: number | undefined;
  onChange: (id: number | undefined) => void;
}) {
  return (
    <label>
      <span className="sr-only">Paybill</span>
      <select
        value={value ?? ""}
        onChange={(event) => onChange(event.target.value ? Number(event.target.value) : undefined)}
        className={toolbarSelectClass}
      >
        <option value="">All paybills</option>
        {paybills.map((paybill) => (
          <option key={paybill.id} value={paybill.id}>
            {paybill.shortcode} · {paybill.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function StatusFilter({
  looks,
  value,
  label,
  onChange,
}: {
  looks: Record<string, { label: string }>;
  value: string | undefined;
  label: string;
  onChange: (value: string | undefined) => void;
}) {
  return (
    <label>
      <span className="sr-only">Status</span>
      <select
        value={value ?? ""}
        onChange={(event) => onChange(event.target.value || undefined)}
        className={toolbarSelectClass}
      >
        <option value="">{label}</option>
        {Object.entries(looks).map(([code, look]) => (
          <option key={code} value={code}>
            {look.label}
          </option>
        ))}
      </select>
    </label>
  );
}

const paged = (
  page: { page: number; pageSize: number; totalItems: number },
  list: {
    filter: (patch: { page?: number; pageSize?: number }, reset?: boolean) => void;
  },
  hint: string
) => (
  <Pagination
    layout="centered"
    page={page.page}
    pageSize={page.pageSize as PageSize}
    totalItems={page.totalItems}
    onPageChange={(next) => list.filter({ page: next }, false)}
    onPageSizeChange={(pageSize) => list.filter({ pageSize })}
    hint={hint}
  />
);

const sum = (totals: Record<string, number>, keys?: readonly string[]) =>
  Object.entries(totals)
    .filter(([key]) => !keys || keys.includes(key))
    .reduce((total, [, count]) => total + count, 0);

/** COL-01 requests list: every push asked for, newest first. Read-only. */
export function RequestRegister({
  initial,
  initialQuery,
  paybills,
}: {
  initial: RequestPage;
  initialQuery: RequestListQuery;
  paybills: Paybill[];
}) {
  const router = useRouter();
  const list = usePagedList(initial, initialQuery, loadRequestsPageAction);
  const { query } = list;
  const page = list.data as RequestPage;
  const totals = page.totals ?? {};
  return (
    <RegisterLayout
      stats={[
        { icon: Send, value: sum(totals), label: "Payment requests" },
        {
          icon: CircleCheck,
          value: totals.SUCCESS ?? 0,
          label: "Paid",
          tone: "success",
          active: query.status === "SUCCESS",
        },
        {
          icon: Hourglass,
          value: totals.PENDING ?? 0,
          label: "Pending",
          tone: "warning",
          active: query.status === "PENDING",
        },
        {
          icon: CircleX,
          value: sum(totals, ["FAILED", "EXPIRED", "CANCELLED"]),
          label: "Failed or expired",
          tone: "danger",
        },
      ]}
      money={{
        filtered: requestsFiltered(query),
        items: [
          { icon: Banknote, label: "Requested", sums: page.money.requested, noun: "requests" },
          {
            icon: Wallet,
            label: "Paid",
            sums: page.money.paid,
            noun: "requests",
            tone: "success",
          },
        ],
      }}
      tabs={<PaymentsNav current="requests" />}
      toolbar={{
        search: {
          value: query.search ?? "",
          onChange: (search) => list.filter({ search }),
          label: "Search payment requests",
          placeholder: "Search by merchant transaction id or reference code",
        },
        filters: (
          <>
            <StatusFilter
              looks={REQUEST_LOOKS}
              value={query.status}
              label="Any status"
              onChange={(status) => list.filter({ status })}
            />
            <PaybillFilter
              paybills={paybills}
              value={query.paybillId}
              onChange={(paybillId) => list.filter({ paybillId })}
            />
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
          label="Payment requests"
          columns={serverSortable(requestColumns, Object.keys(REQUEST_SORT_FIELDS))}
          sort={query.sort}
          onSortChange={(sort) => list.filter({ sort })}
          rows={page.items}
          getRowId={(row) => row.publicId}
          loading={list.loading}
          error={list.error || undefined}
          filtered={requestsFiltered(query)}
          onRetry={list.refresh}
          onRowOpen={(row) => router.push(requestHref(row.publicId))}
          openButton={false}
          rowActions={(row) => (
            <RowActions
              label={row.merchantTransactionId}
              actions={[
                {
                  label: "Open request",
                  icon: ExternalLink,
                  onSelect: () => router.push(requestHref(row.publicId)),
                },
                {
                  label: "Look up its reference",
                  icon: Hash,
                  disabled: !row.referenceCode,
                  onSelect: () =>
                    router.push(
                      `/collections/references?paybill=${row.paybill.id}&code=${row.referenceCode}`
                    ),
                },
              ]}
            />
          )}
        />
      }
      pagination={paged(page, list, "Open a row to see its attempts and timeline")}
    />
  );
}

const filterChip =
  "inline-flex h-11 items-center gap-1.5 rounded-[10px] border border-psp-brand-line bg-psp-brand-soft px-3 text-[13px] font-semibold text-primary";

/** COL-01 received payments list: money in, by push or paybill, posted or not. Read-only. */
export function PaymentRegister({
  initial,
  initialQuery,
  paybills,
  merchantName,
}: {
  initial: PaymentPage;
  initialQuery: PaymentListQuery;
  paybills: Paybill[];
  /** The merchant `initialQuery.merchantId` filters by, for its chip. */
  merchantName?: string;
}) {
  const router = useRouter();
  const list = usePagedList(initial, initialQuery, loadPaymentsPageAction);
  const { query } = list;
  const page = list.data as PaymentPage;
  const totals = page.totals ?? {};
  const now = new Date();
  return (
    <RegisterLayout
      stats={[
        { icon: ArrowDownToLine, value: sum(totals), label: "Received payments" },
        {
          icon: CircleCheck,
          value: totals.ALLOCATED ?? 0,
          label: "Allocated",
          tone: "success",
          active: query.status === "ALLOCATED",
        },
        {
          icon: Inbox,
          value: totals.SUSPENSE ?? 0,
          label: "In suspense",
          tone: "warning",
          active: query.status === "SUSPENSE",
        },
        {
          icon: Hourglass,
          value: page.unposted ?? 0,
          label: "Not yet posted",
          tone: "warning",
          active: query.posted === "no",
        },
      ]}
      money={{
        filtered: paymentsFiltered(query),
        items: [
          { icon: Banknote, label: "Received", sums: page.money.received, noun: "payments" },
          {
            icon: Receipt,
            label: "Fees charged",
            sums: feeSums(page.money.received),
            noun: "payments",
          },
          {
            icon: Hourglass,
            label: "Not yet posted",
            sums: page.money.unposted,
            noun: "payments",
            tone: "warning",
          },
        ],
      }}
      tabs={<PaymentsNav current="payments" />}
      toolbar={{
        search: {
          value: query.search ?? "",
          onChange: (search) => list.filter({ search }),
          label: "Search received payments",
          placeholder: "Search by receipt",
        },
        filters: (
          <>
            <StatusFilter
              looks={PAYMENT_LOOKS}
              value={query.status}
              label="Any status"
              onChange={(status) => list.filter({ status })}
            />
            <PaybillFilter
              paybills={paybills}
              value={query.paybillId}
              onChange={(paybillId) => list.filter({ paybillId })}
            />
            <label>
              <span className="sr-only">Source</span>
              <select
                value={query.source ?? ""}
                onChange={(event) =>
                  list.filter({
                    source: (event.target.value || undefined) as PaymentListQuery["source"],
                  })
                }
                className={toolbarSelectClass}
              >
                <option value="">Any source</option>
                <option value="PUSH">{SOURCE_LABELS.PUSH}</option>
                <option value="C2B">{SOURCE_LABELS.C2B}</option>
              </select>
            </label>
            {query.merchantId && (
              <button
                type="button"
                onClick={() => list.filter({ merchantId: undefined })}
                className={filterChip}
              >
                {merchantName ?? `Merchant #${query.merchantId}`}
                <X size={14} aria-label="Clear merchant filter" />
              </button>
            )}
            {query.currency && (
              <button
                type="button"
                onClick={() => list.filter({ currency: undefined })}
                className={filterChip}
              >
                {query.currency}
                <X size={14} aria-label="Clear currency filter" />
              </button>
            )}
            <label>
              <span className="sr-only">Posted to the ledger</span>
              <select
                value={query.posted ?? ""}
                onChange={(event) =>
                  list.filter({
                    posted: (event.target.value || undefined) as PaymentListQuery["posted"],
                  })
                }
                className={toolbarSelectClass}
              >
                <option value="">Posted or not</option>
                <option value="yes">Posted</option>
                <option value="no">Not yet posted</option>
              </select>
            </label>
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
      }}
      table={
        <DataTable
          framed={false}
          look="modern"
          label="Received payments"
          columns={serverSortable(paymentColumns(now), Object.keys(PAYMENT_SORT_FIELDS))}
          sort={query.sort}
          onSortChange={(sort) => list.filter({ sort })}
          rows={page.items}
          getRowId={(row) => row.publicId}
          loading={list.loading}
          error={list.error || undefined}
          filtered={paymentsFiltered(query)}
          onRetry={list.refresh}
          onRowOpen={(row) => router.push(paymentHref(row.publicId))}
          openButton={false}
          rowActions={(row) => (
            <RowActions
              label={row.receipt}
              actions={[
                {
                  label: "Open payment",
                  icon: ExternalLink,
                  onSelect: () => router.push(paymentHref(row.publicId)),
                },
                {
                  label: "Open request",
                  icon: Send,
                  disabled: !row.request,
                  onSelect: () => row.request && router.push(requestHref(row.request.publicId)),
                },
                {
                  label: "Find its webhooks",
                  icon: Webhook,
                  onSelect: () =>
                    router.push(`/collections/webhooks?search=${encodeURIComponent(row.receipt)}`),
                },
              ]}
            />
          )}
        />
      }
      pagination={paged(page, list, "Open a row to see its source, messages and ledger posting")}
    />
  );
}

const pushesFiltered = (query: PushListQuery) =>
  Boolean(
    query.status ||
    query.paybillId ||
    query.merchantId ||
    query.resultCode ||
    query.search ||
    query.fromDay
  );

const pushColumns: DataColumn<PushRow>[] = [
  {
    id: "sent",
    header: "Sent",
    cell: (row) => (
      <span className="whitespace-nowrap">
        {row.sentAt ? formatDateTime(row.sentAt) : "Not sent"}
      </span>
    ),
  },
  {
    id: "request",
    header: "Request · attempt",
    cell: (row) => (
      <span className="flex flex-col">
        <Link
          href={requestHref(row.request.publicId)}
          onClick={(event) => event.stopPropagation()}
          className="font-mono text-[13px] text-primary underline-offset-2 hover:underline"
        >
          {row.request.merchantTransactionId}
        </Link>
        <span className="text-[12.5px] text-psp-body">Attempt {row.attemptNo}</span>
      </span>
    ),
  },
  {
    id: "merchant",
    header: "Merchant",
    cell: (row) => <span className="font-semibold">{row.merchantName ?? "—"}</span>,
  },
  {
    id: "payer",
    header: "Payer",
    cell: (row) => (
      <span className="font-mono text-[13px] whitespace-nowrap">
        {formatPhoneInput(row.payerMsisdn, DEFAULT_PHONE_COUNTRY)}
      </span>
    ),
  },
  {
    id: "paybill",
    header: "Paybill · provider",
    cell: (row) => (
      <span className="flex flex-col">
        <span className="font-mono text-[13px]">{row.paybill.shortcode}</span>
        <span className="text-[12.5px] whitespace-nowrap text-psp-body">{row.provider.name}</span>
      </span>
    ),
  },
  {
    id: "amount",
    header: "Amount",
    className: "text-right",
    cell: (row) => <Money amount={row.amount} currency={row.currency} className="font-semibold" />,
  },
  {
    id: "status",
    header: "Status",
    cell: (row) => <Status looks={ATTEMPT_LOOKS} value={row.status} />,
  },
  {
    id: "result",
    header: "Provider result",
    cell: (row) =>
      row.resultCode || row.statusDescription ? (
        <span className="flex max-w-[260px] flex-col">
          {row.resultCode && <span className="font-mono text-[13px]">{row.resultCode}</span>}
          {row.statusDescription && (
            <span className="truncate text-[12.5px] text-psp-body" title={row.statusDescription}>
              {row.statusDescription}
            </span>
          )}
        </span>
      ) : (
        <span className="text-psp-muted">—</span>
      ),
  },
  {
    id: "took",
    header: "Took",
    className: "text-right",
    cell: (row) =>
      row.durationSeconds === null ? (
        <span className="text-psp-muted">Waiting</span>
      ) : (
        <span className="whitespace-nowrap tabular-nums">{formatSeconds(row.durationSeconds)}</span>
      ),
  },
];

/**
 * STK pushes (contract → STK pushes): every prompt sent to a customer's phone, newest first, with
 * the provider's answer verbatim. Read-only; a row opens its payment request and the timeline.
 */
export function PushRegister({
  initial,
  initialQuery,
  paybills,
  merchants,
}: {
  initial: PushPage;
  initialQuery: PushListQuery;
  paybills: Paybill[];
  merchants: { id: number; name: string }[];
}) {
  const router = useRouter();
  const list = usePagedList(initial, initialQuery, loadPushesPageAction);
  const { query } = list;
  const page = list.data as PushPage;
  const totals = page.totals ?? {};
  const ended = sum(totals, ["SUCCESS", "FAILED", "TIMED_OUT", "CANCELLED_BY_USER"]);
  return (
    <RegisterLayout
      stats={[
        { icon: Send, value: sum(totals), label: "STK pushes" },
        {
          icon: CircleCheck,
          value: totals.SUCCESS ?? 0,
          label: "Paid",
          tone: "success",
          active: query.status === "SUCCESS",
          note: ended
            ? `${Math.round(((totals.SUCCESS ?? 0) * 100) / ended)}% of ended pushes`
            : undefined,
        },
        {
          icon: Hourglass,
          value: sum(totals, ["CREATED", "SENT"]),
          label: "Waiting for the customer",
          tone: "warning",
        },
        {
          icon: CircleX,
          value: sum(totals, ["FAILED", "TIMED_OUT", "CANCELLED_BY_USER"]),
          label: "Failed, timed out or cancelled",
          tone: "danger",
        },
      ]}
      money={{
        filtered: pushesFiltered(query),
        items: [
          { icon: Banknote, label: "Pushed", sums: page.money.pushed, noun: "pushes" },
          {
            icon: Wallet,
            label: "Paid",
            sums: page.money.paid,
            noun: "pushes",
            tone: "success",
          },
        ],
      }}
      tabs={<PaymentsNav current="pushes" />}
      toolbar={{
        search: {
          value: query.search ?? "",
          onChange: (search) => list.filter({ search }),
          label: "Search STK pushes",
          placeholder: "Search by merchant transaction id or provider request id",
        },
        filters: (
          <>
            <StatusFilter
              looks={ATTEMPT_LOOKS}
              value={query.status}
              label="Any status"
              onChange={(status) => list.filter({ status })}
            />
            <label>
              <span className="sr-only">Merchant</span>
              <select
                value={query.merchantId ?? ""}
                onChange={(event) =>
                  list.filter({
                    merchantId: event.target.value ? Number(event.target.value) : undefined,
                  })
                }
                className={toolbarSelectClass}
              >
                <option value="">All merchants</option>
                {merchants.map((merchant) => (
                  <option key={merchant.id} value={merchant.id}>
                    {merchant.name}
                  </option>
                ))}
              </select>
            </label>
            <PaybillFilter
              paybills={paybills}
              value={query.paybillId}
              onChange={(paybillId) => list.filter({ paybillId })}
            />
            {query.resultCode && (
              <button
                type="button"
                onClick={() => list.filter({ resultCode: undefined })}
                className={filterChip}
              >
                Result <span className="font-mono">{query.resultCode}</span>
                <X size={14} aria-label="Clear result code filter" />
              </button>
            )}
            <DateRangePicker
              compact
              clearable
              value={{ from: query.fromDay ?? "", to: query.toDay ?? "" }}
              hint="sent on, East Africa Time"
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
          label="STK pushes"
          columns={serverSortable(pushColumns, Object.keys(PUSH_SORT_FIELDS))}
          sort={query.sort}
          onSortChange={(sort) => list.filter({ sort })}
          rows={page.items}
          getRowId={(row) => String(row.id)}
          loading={list.loading}
          error={list.error || undefined}
          filtered={pushesFiltered(query)}
          onRetry={list.refresh}
          onRowOpen={(row) => router.push(requestHref(row.request.publicId))}
          openButton={false}
          rowActions={(row) => (
            <RowActions
              label={row.request.merchantTransactionId}
              actions={[
                {
                  label: "Open its payment request",
                  icon: ExternalLink,
                  onSelect: () => router.push(requestHref(row.request.publicId)),
                },
                ...(row.resultCode
                  ? [
                      {
                        label: `Show pushes with result ${row.resultCode}`,
                        icon: Hash,
                        onSelect: () => list.filter({ resultCode: row.resultCode ?? undefined }),
                      },
                    ]
                  : []),
              ]}
            />
          )}
        />
      }
      pagination={paged(page, list, "Newest sent first")}
    />
  );
}
