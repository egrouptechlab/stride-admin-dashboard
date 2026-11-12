"use client";
import { useRouter } from "next/navigation";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { TableCard } from "@/components/data-table/table-card";
import { usePagedList } from "@/components/data-table/use-paged-list";
import { DateRangePicker } from "@/components/portal/date-range-picker";
import { filterSelectClass } from "@/components/ui/form-styles";
import { Identifier } from "@/components/ui/identifier";
import { Money } from "@/components/ui/money";
import { SegmentedNav } from "@/components/ui/segmented-filter";
import { titleCase } from "@/lib/format";
import { DEFAULT_PHONE_COUNTRY, formatPhoneInput } from "@/lib/phone";
import { formatDateTime } from "@/lib/time";
import type { PaginatedData } from "@/types/api";
import { loadPaymentsPageAction, loadRequestsPageAction } from "../actions";
import {
  PAYMENT_LOOKS,
  REQUEST_LOOKS,
  SOURCE_LABELS,
  paymentModeLabel,
  type Paybill,
  type PaymentListQuery,
  type PaymentSummary,
  type RequestListQuery,
  type RequestSummary,
} from "../model";
import { groupReference, notPostedFor } from "../reference";
import { paymentHref, requestHref, Status } from "./parts";

/** Payments has two lists (COL-01); each is its own page so a filter link can open either. */
export function PaymentsNav({ current }: { current: "requests" | "payments" }) {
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
          href: "/collections/payments",
          label: "Received payments",
          current: current === "payments",
        },
      ]}
    />
  );
}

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
    cell: (row) => (
      <span className="flex flex-col items-end text-[12.5px] whitespace-nowrap text-psp-body">
        <span className="text-[14px] font-semibold text-psp-ink">
          <Money amount={row.feeAmount} currency={row.currency} />
          <span className="text-[12px] font-normal text-psp-body">
            {row.feePaidByCustomer ? " · customer" : " · merchant"}
          </span>
        </span>
        <span>
          Provider <Money amount={row.providerCharge} currency={row.currency} />
        </span>
        <span>
          Commission <Money amount={row.pspCommission} currency={row.currency} />
        </span>
      </span>
    ),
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
    cell: (row) => (
      <span className="flex flex-col items-end">
        <Money amount={row.amount} currency={row.currency} className="font-semibold" />
        <span className="text-[12px] text-psp-body">
          Net <Money amount={row.netAmount} currency={row.currency} />
        </span>
      </span>
    ),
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
        className={filterSelectClass}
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
        className={filterSelectClass}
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

/** COL-01 requests list: every push asked for, newest first. Read-only. */
export function RequestRegister({
  initial,
  initialQuery,
  paybills,
}: {
  initial: PaginatedData<RequestSummary>;
  initialQuery: RequestListQuery;
  paybills: Paybill[];
}) {
  const router = useRouter();
  const list = usePagedList(initial, initialQuery, loadRequestsPageAction);
  const { query } = list;
  return (
    <TableCard
      title="Payment requests"
      subtitle="Every STK push a merchant asked for, with its reference and outcome."
      search={{
        value: query.search ?? "",
        onChange: (search) => list.filter({ search }),
        label: "Search by merchant transaction id or reference code",
      }}
      filters={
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
      }
      footer={
        <Pagination
          page={list.data.page}
          pageSize={list.data.pageSize as PageSize}
          totalItems={list.data.totalItems}
          onPageChange={(page) => list.filter({ page }, false)}
          onPageSizeChange={(pageSize) => list.filter({ pageSize })}
          hint="Open a row to see its attempts and timeline"
        />
      }
    >
      <DataTable
        framed={false}
        look="modern"
        label="Payment requests"
        columns={requestColumns}
        rows={list.data.items}
        getRowId={(row) => row.publicId}
        loading={list.loading}
        error={list.error || undefined}
        filtered={Boolean(query.status || query.paybillId || query.search || query.fromDay)}
        onRetry={list.refresh}
        onRowOpen={(row) => router.push(requestHref(row.publicId))}
        rowOpenLabel={(row) => `Open request ${row.merchantTransactionId}`}
      />
    </TableCard>
  );
}

/** COL-01 received payments list: money in, by push or paybill, posted or not. Read-only. */
export function PaymentRegister({
  initial,
  initialQuery,
  paybills,
}: {
  initial: PaginatedData<PaymentSummary>;
  initialQuery: PaymentListQuery;
  paybills: Paybill[];
}) {
  const router = useRouter();
  const list = usePagedList(initial, initialQuery, loadPaymentsPageAction);
  const { query } = list;
  const now = new Date();
  return (
    <TableCard
      title="Received payments"
      subtitle="Money in, by STK push or paid on a paybill. Unposted payments show how long they've waited."
      search={{
        value: query.search ?? "",
        onChange: (search) => list.filter({ search }),
        label: "Search by receipt",
      }}
      filters={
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
              className={filterSelectClass}
            >
              <option value="">Any source</option>
              <option value="PUSH">{SOURCE_LABELS.PUSH}</option>
              <option value="C2B">{SOURCE_LABELS.C2B}</option>
            </select>
          </label>
          <label>
            <span className="sr-only">Posted to the ledger</span>
            <select
              value={query.posted ?? ""}
              onChange={(event) =>
                list.filter({
                  posted: (event.target.value || undefined) as PaymentListQuery["posted"],
                })
              }
              className={filterSelectClass}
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
      }
      footer={
        <Pagination
          page={list.data.page}
          pageSize={list.data.pageSize as PageSize}
          totalItems={list.data.totalItems}
          onPageChange={(page) => list.filter({ page }, false)}
          onPageSizeChange={(pageSize) => list.filter({ pageSize })}
          hint="Open a row to see its source, messages and ledger posting"
        />
      }
    >
      <DataTable
        framed={false}
        look="modern"
        label="Received payments"
        columns={paymentColumns(now)}
        rows={list.data.items}
        getRowId={(row) => row.publicId}
        loading={list.loading}
        error={list.error || undefined}
        filtered={Boolean(
          query.status ||
          query.paybillId ||
          query.search ||
          query.fromDay ||
          query.source ||
          query.posted
        )}
        onRetry={list.refresh}
        onRowOpen={(row) => router.push(paymentHref(row.publicId))}
        rowOpenLabel={(row) => `Open payment ${row.receipt}`}
      />
    </TableCard>
  );
}
