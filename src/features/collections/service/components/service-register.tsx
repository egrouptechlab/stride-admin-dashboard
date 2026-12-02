"use client";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Banknote,
  CircleCheck,
  CircleX,
  Copy,
  ExternalLink,
  Hourglass,
  ListChecks,
  RefreshCw,
  SmartphoneNfc,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { PeriodStatement } from "@/components/dashboard/period-statement";
import { DataTable } from "@/components/data-table/data-table";
import {
  FilterSelect,
  ListToolbar,
  toolbarSelectClass,
} from "@/components/data-table/list-toolbar";
import { Pagination, PAGE_SIZES, type PageSize } from "@/components/data-table/pagination";
import { RowActions } from "@/components/data-table/row-actions";
import { useClientSort } from "@/components/data-table/use-client-sort";
import { DateRangePicker } from "@/components/portal/date-range-picker";
import { AlertBanner } from "@/components/ui/alert-banner";
import { Button } from "@/components/ui/button";
import { statusLook } from "@/lib/status";
import { cn } from "@/lib/utils";
import { loadListCountsAction, loadLookupPageAction } from "../actions";
import {
  formatCount,
  formatRate,
  OUTCOME_LABELS,
  OUTCOME_NOTES,
  PAYMENT_MODE_LABELS,
  PAYMENT_MODES,
  SEARCH_LABELS,
  SOURCE_LABELS,
  STATUS_LOOKS,
  STATUSES,
  type LookupQuery,
  type LookupRow,
  type LookupSource,
  type LookupSummary,
  type PaybillOption,
  type SearchKind,
  type ServiceError,
} from "../model";
import { columnsFor, ServiceErrorNotice } from "./parts";

type PageData = { rows: LookupRow[]; total: number; search: SearchKind | null };

/** Where a row opens: the record's page in Collections. */
export const RECORD_HREF = {
  requests: (publicId: string) => `/collections/requests/${publicId}`,
  receipts: (publicId: string) => `/collections/payments/${publicId}`,
} as const;

const ICONS: Record<LookupSource, Record<"total" | "success" | "open" | "failed", LucideIcon>> = {
  requests: { total: ListChecks, success: CircleCheck, open: Hourglass, failed: CircleX },
  receipts: { total: Banknote, success: CircleCheck, open: Hourglass, failed: Undo2 },
};

/**
 * The list's figures as plain cards: everything matching the filters, then how many ended well,
 * are still open and went wrong. Exact counts from the service; the status filter and the search
 * narrow the table only.
 */
function ListMetrics({
  source,
  counts,
  error,
}: {
  source: LookupSource;
  counts: LookupSummary | null;
  error: boolean;
}) {
  const labels = OUTCOME_LABELS[source];
  const notes = OUTCOME_NOTES[source];
  const icons = ICONS[source];
  const show = (value: number | undefined) =>
    value === undefined ? (error ? "Unavailable" : "—") : formatCount(value);
  return (
    <PeriodStatement
      label={`${SOURCE_LABELS[source]} figures`}
      figures={[
        {
          id: "total",
          icon: icons.total,
          hue: "blue",
          label: source === "requests" ? "All requests" : "All received",
          value: show(counts?.total),
          note: "Matching the date, paybill and phone filters",
        },
        {
          id: "success",
          icon: icons.success,
          hue: "teal",
          label: labels.success,
          value: show(counts?.counts.success),
          note:
            counts && counts.failureRateBps !== null
              ? `${formatRate(10_000 - counts.failureRateBps)} of those that ended`
              : notes.success,
        },
        {
          id: "open",
          icon: icons.open,
          hue: "amber",
          label: labels.open,
          value: show(counts?.counts.open),
          note: notes.open,
        },
        {
          id: "failed",
          icon: icons.failed,
          hue: "red",
          label: labels.failed,
          value: show(counts?.counts.failed),
          note: notes.failed,
          warn: Boolean(counts?.counts.failed),
        },
      ]}
    />
  );
}

/**
 * A live list from collection-service (`GET /charge`, read as one organisation, or
 * `GET /config/received-payments`, across every merchant): server-paged, newest first, with the
 * service's own filters. A row opens the record's page.
 */
export function ServiceRegister({
  initial,
  initialError,
  initialQuery,
  initialCounts,
  organisationId,
  paybills,
}: {
  initial: PageData | null;
  /** Exact counts for the cards; null when the service couldn't give them. */
  initialCounts: LookupSummary | null;
  initialError: ServiceError | null;
  initialQuery: LookupQuery;
  /** Payment requests only: the organisation `/charge` is read as. */
  organisationId?: string;
  /** Received payments only: the paybills to narrow by; null when they couldn't be loaded. */
  paybills?: PaybillOption[] | null;
}) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [data, setData] = useState(initial);
  const [error, setError] = useState<ServiceError | string | null>(initialError);
  const [counts, setCounts] = useState(initialCounts);
  const [countsFailed, setCountsFailed] = useState(!initialCounts);
  const [pending, startTransition] = useTransition();
  const [draft, setDraft] = useState({ search: "", shortcode: "", msisdn: "" });
  const latest = useRef(0);
  const source = query.source;
  const scope =
    source === "receipts" ? "every merchant" : `organisation ${organisationId ?? "not set"}`;

  const load = useCallback((next: LookupQuery) => {
    setQuery(next);
    const ticket = ++latest.current;
    startTransition(async () => {
      const [reply, tally] = await Promise.all([
        loadLookupPageAction(next),
        loadListCountsAction(next),
      ]);
      if (ticket !== latest.current) return;
      if (reply.success) {
        setData(reply.data);
        setError(null);
      } else setError(reply.error ?? reply.message);
      setCounts(tally.success ? tally.data : null);
      setCountsFailed(!tally.success);
    });
  }, []);
  const update = (change: Partial<LookupQuery>) => load({ ...query, page: 1, ...change });

  // Text filters apply when typing pauses.
  useEffect(() => {
    if (
      draft.search === query.search &&
      draft.shortcode === query.shortcode &&
      draft.msisdn === query.msisdn
    )
      return;
    const timer = setTimeout(() => load({ ...query, ...draft, page: 1 }), 450);
    return () => clearTimeout(timer);
  }, [draft, query, load]);

  const columns = useMemo(() => columnsFor(source), [source]);
  const sorted = useClientSort(data?.rows ?? [], columns);
  const filtered = Boolean(
    query.status ||
    query.paymentMode ||
    query.search ||
    query.shortcode ||
    query.collectionAccountId ||
    query.msisdn ||
    query.fromDay
  );

  return (
    <div className="flex flex-col gap-4">
      <ListMetrics source={source} counts={counts} error={countsFailed} />
      <ListToolbar
        search={{
          value: draft.search,
          onChange: (value) => setDraft({ ...draft, search: value }),
          label: "Search by public ID or reference",
          placeholder:
            source === "requests"
              ? "Public ID, reference code or merchant ref"
              : "Public ID or provider transaction ID",
        }}
        filters={
          <>
            <FilterSelect
              label="Status"
              value={query.status}
              onChange={(value) => update({ status: value })}
            >
              <option value="">Any status</option>
              {STATUSES[source].map((status) => (
                <option key={status} value={status}>
                  {statusLook(STATUS_LOOKS[source], status).label}
                </option>
              ))}
            </FilterSelect>
            {source === "requests" && (
              <FilterSelect
                label="Payment mode"
                value={query.paymentMode}
                onChange={(value) => update({ paymentMode: value })}
              >
                <option value="">Any mode</option>
                {PAYMENT_MODES.map((mode) => (
                  <option key={mode} value={mode}>
                    {PAYMENT_MODE_LABELS[mode]}
                  </option>
                ))}
              </FilterSelect>
            )}
            {source === "receipts" ? (
              <FilterSelect
                label="Paybill"
                value={query.collectionAccountId}
                onChange={(value) => update({ collectionAccountId: value })}
              >
                <option value="">
                  {paybills === null ? "Paybills unavailable" : "Any paybill"}
                </option>
                {(paybills ?? []).map((paybill) => (
                  <option key={paybill.id} value={String(paybill.id)}>
                    {paybill.name} · {paybill.shortcode}
                    {paybill.providerName ? ` · ${paybill.providerName}` : ""}
                  </option>
                ))}
              </FilterSelect>
            ) : (
              <input
                aria-label="Paybill number"
                inputMode="numeric"
                placeholder="Paybill"
                value={draft.shortcode}
                onChange={(event) => setDraft({ ...draft, shortcode: event.target.value })}
                className={cn(toolbarSelectClass, "w-32 min-w-0")}
              />
            )}
            <input
              aria-label="Payer phone number"
              inputMode="tel"
              placeholder="Payer phone"
              value={draft.msisdn}
              onChange={(event) => setDraft({ ...draft, msisdn: event.target.value })}
              className={cn(toolbarSelectClass, "w-40 min-w-0")}
            />
            <DateRangePicker
              compact
              clearable
              value={{ from: query.fromDay, to: query.toDay }}
              onChange={(range) => update({ fromDay: range.from, toDay: range.to })}
              hint="UTC days, as collection-service filters them"
              busy={pending}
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

      {/* The table on a plain white card: no title band, the page's header already names it. */}
      <section
        aria-label={SOURCE_LABELS[source]}
        aria-describedby="register-note"
        className="overflow-hidden rounded-xl surface-paper"
      >
        <p id="register-note" className="sr-only">
          {data?.search
            ? `Searching by ${SEARCH_LABELS[data.search].toLowerCase()}, ${scope}`
            : `Newest first, live from collection-service, ${scope}. Sorting applies to this page.`}
        </p>
        <DataTable
          columns={columns}
          rows={sorted.rows}
          {...sorted.sorting}
          getRowId={(item) => item.row.publicId}
          label={SOURCE_LABELS[source]}
          loading={!data && pending}
          error={!data && error ? "The list could not be loaded." : undefined}
          onRetry={() => load(query)}
          filtered={filtered}
          onRowOpen={(item) => router.push(RECORD_HREF[item.source](item.row.publicId))}
          rowActions={(item) => (
            <RowActions
              label={item.row.publicId}
              actions={[
                {
                  label: item.source === "requests" ? "Open request" : "Open payment",
                  icon: ExternalLink,
                  onSelect: () => router.push(RECORD_HREF[item.source](item.row.publicId)),
                },
                ...(item.source === "receipts" && item.row.paymentRequestPublicId
                  ? [
                      {
                        label: "Open its payment request",
                        icon: SmartphoneNfc,
                        onSelect: () =>
                          router.push(RECORD_HREF.requests(item.row.paymentRequestPublicId!)),
                      },
                    ]
                  : []),
                {
                  label: "Copy public ID",
                  icon: Copy,
                  onSelect: () => void navigator.clipboard?.writeText(item.row.publicId),
                },
              ]}
            />
          )}
          rowOpenLabel={(item) => `Open ${item.row.publicId}`}
          framed={false}
          look="modern"
        />
        {data && data.search !== "publicId" && (
          <div className="border-t border-psp-divider px-5 py-3">
            <Pagination
              page={query.page}
              pageSize={
                (PAGE_SIZES as readonly number[]).includes(query.pageSize)
                  ? (query.pageSize as PageSize)
                  : 10
              }
              totalItems={data.total}
              onPageChange={(page) => load({ ...query, page })}
              onPageSizeChange={(size) => update({ pageSize: size })}
            />
          </div>
        )}
      </section>
    </div>
  );
}
