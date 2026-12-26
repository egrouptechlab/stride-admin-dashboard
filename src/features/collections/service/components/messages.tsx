"use client";
import { useCallback, useState, useTransition } from "react";
import { RefreshCw } from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { FilterSelect, ListToolbar, ToolbarInput } from "@/components/data-table/list-toolbar";
import { Pagination, PAGE_SIZES, type PageSize } from "@/components/data-table/pagination";
import { dateSortValue, textSortValue } from "@/components/data-table/sorting";
import { useClientSort } from "@/components/data-table/use-client-sort";
import { DateRangePicker } from "@/components/portal/date-range-picker";
import { AlertBanner } from "@/components/ui/alert-banner";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { statusLook } from "@/lib/status";
import { cn } from "@/lib/utils";
import { loadMessagesPageAction } from "../actions";
import {
  MAX_SERVICE_PAGE_SIZE,
  MESSAGE_DECISIONS,
  MESSAGE_DECISION_LOOKS,
  MESSAGE_STAGES,
  type MessagePage,
  type MessageQuery,
  type MessageRow,
  type PaybillOption,
  type ServiceError,
} from "../model";
import { ServiceErrorNotice, showTime } from "./parts";

const columns: DataColumn<MessageRow>[] = [
  {
    id: "paybill",
    header: "Paybill",
    cell: (row) => (
      <span className="flex min-w-0 flex-col">
        <span className="font-mono text-psp-ink">{row.shortcode}</span>
        <span className="truncate text-caption text-psp-muted">{row.paybillName ?? "—"}</span>
      </span>
    ),
    sortValue: (row) => textSortValue(row.shortcode),
  },
  {
    id: "stage",
    header: "Stage",
    cell: (row) => row.stage,
    sortValue: (row) => textSortValue(row.stage),
  },
  {
    id: "providerTransactionId",
    header: "Provider receipt",
    cell: (row) => <span className="font-mono">{row.providerTransactionId}</span>,
    sortValue: (row) => textSortValue(row.providerTransactionId),
  },
  {
    id: "amount",
    header: "Amount",
    className: "text-right tabular-nums",
    cell: (row) => <span className="figures">{row.amount ?? "—"}</span>,
    sortValue: (row) => (row.amount === null ? null : Number(row.amount)),
  },
  {
    id: "billRef",
    header: "Bill ref",
    cell: (row) => row.billRef ?? "—",
    sortValue: (row) => textSortValue(row.billRef),
  },
  {
    id: "payer",
    header: "Payer",
    cell: (row) => (
      <span className="flex min-w-0 flex-col">
        <span className="font-mono text-psp-ink">{row.payerMsisdn ?? "—"}</span>
        {row.payerFirstName && (
          <span className="truncate text-caption text-psp-muted">{row.payerFirstName}</span>
        )}
      </span>
    ),
    sortValue: (row) => textSortValue(row.payerMsisdn),
  },
  {
    id: "decision",
    header: "Decision",
    cell: (row) => {
      const look = statusLook(MESSAGE_DECISION_LOOKS, row.decision);
      return <StatusBadge tone={look.tone}>{look.label}</StatusBadge>;
    },
    sortValue: (row) => row.decision,
  },
  {
    id: "reasonCode",
    header: "Reason",
    cell: (row) => row.reasonCode ?? "—",
    sortValue: (row) => textSortValue(row.reasonCode),
  },
  {
    id: "createdAt",
    header: "Received",
    cell: (row) => <span className="whitespace-nowrap">{showTime(row.createdAt)}</span>,
    sortValue: (row) => dateSortValue(row.createdAt),
  },
];

/**
 * Raw paybill messages (COL-03) from collection-service (`GET /reports/messages`): every provider
 * callback and its committed decision, newest first, server-paged. Read-only; never edited here.
 */
export function Messages({
  initial,
  initialError,
  initialQuery,
  paybills,
}: {
  initial: MessagePage | null;
  initialError: ServiceError | string | null;
  initialQuery: MessageQuery;
  /** Null when the list couldn't be loaded; the filter then says so. */
  paybills: PaybillOption[] | null;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [data, setData] = useState(initial);
  const [error, setError] = useState<ServiceError | string | null>(initialError);
  const [pending, startTransition] = useTransition();

  const load = useCallback((next: MessageQuery) => {
    setQuery(next);
    startTransition(async () => {
      const reply = await loadMessagesPageAction(next);
      if (reply.success) {
        setData(reply.data);
        setError(null);
      } else setError(reply.error ?? reply.message);
    });
  }, []);
  const update = (change: Partial<MessageQuery>) => load({ ...query, page: 1, ...change });

  const rows = data?.records ?? [];
  const sorted = useClientSort(rows, columns);
  const filtered = Boolean(
    query.collectionAccountId || query.stage || query.decision || query.reasonCode || query.search
  );

  return (
    <div className="flex flex-col gap-4">
      <ListToolbar
        filters={
          <>
            <FilterSelect
              label="Paybill"
              value={query.collectionAccountId}
              onChange={(value) => update({ collectionAccountId: value })}
            >
              <option value="">{paybills === null ? "Paybills unavailable" : "Any paybill"}</option>
              {(paybills ?? []).map((paybill) => (
                <option key={paybill.id} value={String(paybill.id)}>
                  {paybill.shortcode} · {paybill.name}
                </option>
              ))}
            </FilterSelect>
            <FilterSelect
              label="Stage"
              value={query.stage}
              onChange={(value) => update({ stage: value })}
            >
              <option value="">Any stage</option>
              {MESSAGE_STAGES.map((stage) => (
                <option key={stage} value={stage}>
                  {stage}
                </option>
              ))}
            </FilterSelect>
            <FilterSelect
              label="Decision"
              value={query.decision}
              onChange={(value) => update({ decision: value })}
            >
              <option value="">Any decision</option>
              {MESSAGE_DECISIONS.map((decision) => (
                <option key={decision} value={decision}>
                  {statusLook(MESSAGE_DECISION_LOOKS, decision).label}
                </option>
              ))}
            </FilterSelect>
            <DateRangePicker
              compact
              clearable
              value={{ from: query.fromDay, to: query.toDay }}
              onChange={(range) => update({ fromDay: range.from, toDay: range.to })}
              hint="UTC days, when the message was received"
              busy={pending}
            />
            <ToolbarInput
              label="Search"
              placeholder="Receipt or bill ref"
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

      <section aria-label="Paybill messages" className="overflow-hidden rounded-xl surface-paper">
        <DataTable
          columns={columns}
          rows={sorted.rows}
          {...sorted.sorting}
          getRowId={(row) => String(row.id)}
          label="Paybill messages"
          loading={!data && pending}
          error={!data && error ? "The report could not be loaded." : undefined}
          onRetry={() => load(query)}
          filtered={filtered}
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
    </div>
  );
}
