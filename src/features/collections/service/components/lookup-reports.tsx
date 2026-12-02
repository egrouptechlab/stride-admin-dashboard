"use client";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  Braces,
  Check,
  CircleCheck,
  CircleX,
  Clock,
  Copy,
  Database,
  ExternalLink,
  Percent,
} from "lucide-react";
import { BreakdownList } from "@/components/dashboard/breakdown-list";
import { ChartCard } from "@/components/dashboard/chart-card";
import { PeriodStatement } from "@/components/dashboard/period-statement";
import { Empty, PeriodBar, RefreshButton } from "@/components/dashboard/dashboard-parts";
import { StackedCountChart } from "@/components/dashboard/stacked-count-chart";
import { DataTable } from "@/components/data-table/data-table";
import { FilterSelect, ListToolbar, ToolbarInput } from "@/components/data-table/list-toolbar";
import { Pagination, PAGE_SIZES, type PageSize } from "@/components/data-table/pagination";
import { RowActions } from "@/components/data-table/row-actions";
import { useClientSort } from "@/components/data-table/use-client-sort";
import { DateRangePicker } from "@/components/portal/date-range-picker";
import { AlertBanner } from "@/components/ui/alert-banner";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { RecordDrawer } from "@/components/ui/record-drawer";
import { SegmentedFilter } from "@/components/ui/segmented-filter";
import { StatusBadge } from "@/components/ui/status-badge";
import { statusLook } from "@/lib/status";
import { formatDateTime } from "@/lib/time";
import { loadLookupRecordAction, loadLookupReportAction } from "../actions";
import {
  formatAmount,
  formatCount,
  formatRate,
  MAX_RANGE_DAYS,
  OUTCOME_LABELS,
  OUTCOME_NOTES,
  PAYMENT_MODE_LABELS,
  PAYMENT_MODES,
  rowMessage,
  rowTime,
  SEARCH_LABELS,
  SOURCE_LABELS,
  STATUS_LOOKS,
  STATUSES,
  summariseHealth,
  type EndpointHealth,
  type EndpointHealthSummary,
  type LookupEndpoint,
  type LookupQuery,
  type LookupRecordResponse,
  type LookupReport,
  type LookupRow,
  type LookupSource,
  type LookupSourceInfo,
} from "../model";
import {
  columnsFor,
  HealthStrip,
  RecordFields,
  ServiceErrorNotice,
  showTime,
  statusBadge,
} from "./parts";
import { RECORD_HREF } from "./service-register";

const AUTO_REFRESH_MS = 30_000;

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="outline"
      size="sm"
      className="absolute top-2 right-2 bg-white"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          setCopied(false);
        }
      }}
    >
      {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
      <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
    </Button>
  );
}

function RawResponse({ response }: { response: LookupRecordResponse | string | null }) {
  if (response === null)
    return (
      <div role="status" className="h-40 animate-pulse rounded-xl bg-muted">
        <span className="sr-only">Loading the record</span>
      </div>
    );
  if (typeof response === "string") return <AlertBanner tone="danger">{response}</AlertBanner>;
  const ok = response.status !== null && response.status < 300;
  return (
    <div className="flex flex-col gap-3">
      <p className="flex flex-wrap items-center gap-2 text-note text-psp-body">
        <code className="font-mono font-semibold text-psp-ink">{response.endpoint}</code>
        <StatusBadge tone={ok ? "success" : "danger"} dot>
          {response.status === null ? "No answer" : `HTTP ${response.status}`}
        </StatusBadge>
        <span className="figures">{response.durationMs} ms</span>· {formatDateTime(response.at)}
      </p>
      {response.message && <AlertBanner tone="danger">{response.message}</AlertBanner>}
      <div className="relative">
        {response.body && <CopyButton text={response.body} />}
        <pre
          tabIndex={0}
          aria-label="Response body"
          className="max-h-[60vh] overflow-auto rounded-xl border border-psp-line bg-psp-canvas p-4 pr-24 font-mono text-caption text-psp-ink focus-visible:outline-2 focus-visible:outline-ring"
        >
          {response.body ?? "(empty body)"}
        </pre>
      </div>
      <p className="text-caption text-psp-muted">
        The response as collection-service sent it, indented. Amounts appear as exact strings, never
        rounded.
      </p>
    </div>
  );
}

export function LookupReports({
  initial,
  initialError,
  initialQuery,
  info,
}: {
  initial: LookupReport | null;
  initialError: string | null;
  initialQuery: LookupQuery;
  info: LookupSourceInfo;
}) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [report, setReport] = useState(initial);
  const [failure, setFailure] = useState(initialError);
  const [health, setHealth] = useState<Partial<Record<LookupEndpoint, EndpointHealthSummary>>>(
    () => (initial ? summariseHealth(initial.health) : {})
  );
  const [pending, startTransition] = useTransition();
  const [auto, setAuto] = useState(false);
  const [draft, setDraft] = useState({
    search: initialQuery.search,
    shortcode: initialQuery.shortcode,
    msisdn: initialQuery.msisdn,
  });
  const [opened, setOpened] = useState<LookupRow | null>(null);
  const [record, setRecord] = useState<LookupRecordResponse | string | null>(null);
  const latest = useRef(0);
  const openTicket = useRef(0);

  const recordHealth = useCallback((entries: readonly EndpointHealth[]) => {
    setHealth((current) => ({ ...current, ...summariseHealth(entries) }));
  }, []);

  const load = useCallback(
    (next: LookupQuery) => {
      setQuery(next);
      const ticket = ++latest.current;
      startTransition(async () => {
        const reply = await loadLookupReportAction(next);
        if (ticket !== latest.current) return;
        if (reply.success) {
          setReport(reply.data);
          setFailure(null);
          recordHealth(reply.data.health);
        } else setFailure(reply.message);
      });
    },
    [recordHealth]
  );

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

  useEffect(() => {
    if (!auto) return;
    const timer = setInterval(() => {
      if (!document.hidden) load(query);
    }, AUTO_REFRESH_MS);
    return () => clearInterval(timer);
  }, [auto, query, load]);

  const openRow = (item: LookupRow) => {
    setOpened(item);
    setRecord(null);
    // Opening another record before this one answers drops this one's late reply.
    const ticket = ++openTicket.current;
    loadLookupRecordAction({ source: item.source, publicId: item.row.publicId }).then((reply) => {
      if (ticket !== openTicket.current) return;
      if (!reply.success) return setRecord(reply.message);
      setRecord(reply.data);
      recordHealth([
        {
          endpoint: reply.data.endpoint,
          status: reply.data.status,
          ok: reply.data.status !== null && reply.data.status < 300,
          durationMs: reply.data.durationMs,
          at: reply.data.at,
        },
      ]);
    });
  };

  const source = query.source;
  const columns = useMemo(() => columnsFor(source), [source]);
  const rows = report?.recent.ok && report.query.source === source ? report.recent.data.rows : [];
  const sorted = useClientSort(rows, columns);
  const labels = OUTCOME_LABELS[source];
  const notes = OUTCOME_NOTES[source];
  const current = report && report.query.source === source ? report : null;
  const filtered = Boolean(
    query.status || query.search || query.shortcode || query.msisdn || query.paymentMode
  );

  return (
    <div data-surface="dashboard" className="flex flex-col gap-5">
      {/* Which lookup, where the data comes from, refresh: the overview's control bar. */}
      <PeriodBar
        groupLabel="Lookup"
        icon={Database}
        label={SOURCE_LABELS[source]}
        against=""
        caption={`Live from collection-service at ${
          info.baseUrl || "(COLLECTION_SERVICE_BASE_URL not set)"
        } · ${source === "requests" ? `organisation ${info.organisationId}` : "every merchant"} · ${
          current ? `updated ${formatDateTime(current.generatedAt)}` : "not loaded yet"
        }`}
        controls={
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedFilter
              look="capsule"
              label="Lookup"
              value={source}
              onChange={(value) =>
                update({ source: value as LookupSource, status: "", paymentMode: "", search: "" })
              }
              options={(["requests", "receipts"] as const).map((value) => ({
                value,
                label: SOURCE_LABELS[value],
              }))}
            />
            <DateRangePicker
              compact
              value={{ from: query.fromDay, to: query.toDay }}
              onChange={(range) => update({ fromDay: range.from, toDay: range.to })}
              hint="Days run midnight to midnight UTC (03:00 to 03:00 EAT): collection-service filters by UTC day"
              maxDays={MAX_RANGE_DAYS}
              busy={pending}
            />
            <label className="flex h-9 items-center gap-2 rounded-full border border-psp-paper-line bg-white px-3 text-note font-semibold text-psp-ink-soft shadow-[0_1px_2px_rgb(26_29_46/0.05)]">
              <input
                type="checkbox"
                checked={auto}
                onChange={(event) => setAuto(event.target.checked)}
                className="size-4 accent-psp-signal"
              />
              Auto-refresh 30 s
            </label>
            <RefreshButton onClick={() => load(query)} busy={pending} />
          </div>
        }
      />
      <p aria-live="polite" className="sr-only">
        {current ? `Updated ${formatDateTime(current.generatedAt)}` : "Not loaded yet"}
      </p>

      <HealthStrip health={health} />

      {failure && (
        <AlertBanner
          tone="danger"
          action={
            <Button variant="outline" size="sm" onClick={() => load(query)}>
              Try again
            </Button>
          }
        >
          {failure}
        </AlertBanner>
      )}

      {/* Tiles */}
      {current && !current.summary.ok ? (
        <ServiceErrorNotice error={current.summary.error} onRetry={() => load(query)} />
      ) : (
        (() => {
          const summary = current?.summary.ok ? current.summary.data : null;
          const failed = summary?.counts.failed ?? 0;
          const latestAt = current?.timeline.ok ? current.timeline.data.latestAt : null;
          return (
            <PeriodStatement
              label={`${SOURCE_LABELS[source]} in the range`}
              figures={[
                {
                  id: "total",
                  icon: Database,
                  hue: "blue",
                  label: `${SOURCE_LABELS[source]} in range`,
                  value: summary ? formatCount(summary.total) : "—",
                  note: `${formatCount(summary?.counts.open ?? 0)} ${labels.open.toLowerCase()} · ${formatCount(summary?.counts.other ?? 0)} other`,
                },
                {
                  id: "success",
                  icon: CircleCheck,
                  hue: "teal",
                  label: labels.success,
                  value: summary ? formatCount(summary.counts.success) : "—",
                  note: notes.success,
                },
                {
                  id: "failed",
                  icon: CircleX,
                  hue: "red",
                  label: labels.failed,
                  value: summary ? formatCount(failed) : "—",
                  note: notes.failed,
                  warn: failed > 0,
                },
                {
                  id: "rate",
                  icon: Percent,
                  hue: "violet",
                  label: "Failure rate",
                  value: formatRate(summary?.failureRateBps ?? null),
                  note: summary
                    ? `${formatCount(failed)} of ${formatCount(summary.ended)} that ended`
                    : "Failed of those that ended",
                },
                {
                  id: "latest",
                  icon: Clock,
                  hue: "orange",
                  label: "Most recent record",
                  value: latestAt
                    ? formatDateTime(latestAt).replace(/^(\d+ \w+) \d{4},/, "$1,")
                    : "—",
                  note: latestAt ? formatDateTime(latestAt) : "None in range",
                },
              ]}
            />
          );
        })()
      )}
      <p className="-mt-2 text-note text-psp-muted">
        The tiles and the breakdown count every status in the date range above, exactly as the
        service counts them; the filters below narrow the chart over time and the table.
      </p>

      {/* Narrows the chart over time and the table, not the tiles or the breakdown. */}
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
            <ToolbarInput
              label="Paybill"
              inputMode="numeric"
              value={draft.shortcode}
              onChange={(value) => setDraft({ ...draft, shortcode: value })}
              className="w-44"
            />
            <ToolbarInput
              label="Payer phone"
              inputMode="tel"
              value={draft.msisdn}
              onChange={(value) => setDraft({ ...draft, msisdn: value })}
              className="w-56"
            />
          </>
        }
      />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <ChartCard
          title="Over time"
          note={
            current?.timeline.ok
              ? `${current.timeline.data.unit === "hour" ? "Per hour" : "Per day"}, in UTC: a day starts at 03:00 EAT · ${
                  current.timeline.data.sampled >= current.timeline.data.total
                    ? `all ${formatCount(current.timeline.data.total)} records`
                    : `the latest ${formatCount(current.timeline.data.sampled)} of ${formatCount(current.timeline.data.total)} records; earlier buckets are incomplete`
                }`
              : "Per day or hour, split by outcome"
          }
        >
          {!current ? (
            <Empty>Not loaded yet.</Empty>
          ) : current.timeline.ok ? (
            <StackedCountChart
              buckets={current.timeline.data.buckets.map((bucket) => ({ ...bucket }))}
              series={[
                { key: "success", label: labels.success, hue: "teal" },
                { key: "failed", label: labels.failed, hue: "red" },
                { key: "open", label: labels.open, hue: "amber" },
                { key: "other", label: labels.other, hue: "grey" },
              ]}
              empty={`No ${SOURCE_LABELS[source].toLowerCase()} in this range.`}
            />
          ) : (
            <ServiceErrorNotice error={current.timeline.error} onRetry={() => load(query)} />
          )}
        </ChartCard>

        <ChartCard title="Breakdown" note="Exact counts from the service">
          {!current ? (
            <Empty>Not loaded yet.</Empty>
          ) : !current.summary.ok ? (
            <Empty tone="error">Couldn&apos;t load the counts</Empty>
          ) : (
            <div className="flex flex-col gap-6">
              <div className="flex flex-col gap-3">
                <h4 className="text-body font-semibold text-psp-ink-soft">By status</h4>
                <BreakdownList
                  empty="Nothing in this range."
                  rows={current.summary.data.byStatus
                    .filter((item) => item.count > 0)
                    .sort((a, b) => b.count - a.count)
                    .map((item) => {
                      const total = current.summary.ok ? current.summary.data.total : 0;
                      return {
                        key: item.status,
                        label: statusLook(STATUS_LOOKS[source], item.status).label,
                        value: formatCount(item.count),
                        share: total ? (item.count / total) * 100 : 0,
                        detail: <code className="font-mono text-caption">{item.status}</code>,
                        tone:
                          statusLook(STATUS_LOOKS[source], item.status).tone === "danger"
                            ? ("danger" as const)
                            : undefined,
                      };
                    })}
                />
              </div>
              {current.summary.data.byMode && (
                <div className="flex flex-col gap-3">
                  <h4 className="text-body font-semibold text-psp-ink-soft">By payment mode</h4>
                  <BreakdownList
                    empty="Nothing in this range."
                    rows={current.summary.data.byMode.map((item) => {
                      const total = current.summary.ok ? current.summary.data.total : 0;
                      return {
                        key: item.mode,
                        label: PAYMENT_MODE_LABELS[item.mode] ?? item.mode,
                        value: formatCount(item.count),
                        share: total ? (item.count / total) * 100 : 0,
                      };
                    })}
                  />
                </div>
              )}
            </div>
          )}
        </ChartCard>
      </div>

      <ChartCard
        title="What's breaking"
        note={`The latest ${source === "requests" ? "failed payment requests" : "refunded or reversed receipts"} in the range, with the service's message`}
      >
        {!current ? (
          <Empty>Not loaded yet.</Empty>
        ) : !current.failures.ok ? (
          <ServiceErrorNotice error={current.failures.error} onRetry={() => load(query)} />
        ) : current.failures.data.length === 0 ? (
          <Empty>Nothing failed in this range.</Empty>
        ) : (
          <ul className="flex flex-col divide-y divide-psp-divider">
            {current.failures.data.map((item) => (
              <li
                key={item.row.publicId}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5"
              >
                {statusBadge(item.source, item.row.status)}
                <span className="min-w-0 flex-1 font-semibold text-psp-ink">
                  {rowMessage(item) ?? "No message from the service"}
                </span>
                <span className="figures text-note text-psp-body">
                  {formatAmount(item.row.amount)}
                </span>
                <span className="text-note text-psp-muted">{showTime(rowTime(item))}</span>
                <Button variant="ghost" size="sm" onClick={() => openRow(item)}>
                  <Activity aria-hidden="true" />
                  Open
                </Button>
              </li>
            ))}
          </ul>
        )}
      </ChartCard>

      <Panel
        title={`Recent ${SOURCE_LABELS[source].toLowerCase()}`}
        note={
          current?.recent.ok && current.recent.data.search
            ? `Searching by ${SEARCH_LABELS[current.recent.data.search].toLowerCase()} · sorting applies to this page`
            : "Newest first, as the service returns them · sorting applies to this page · click a row for its raw response"
        }
        flush
      >
        {current && !current.recent.ok ? (
          <div className="p-5">
            <ServiceErrorNotice error={current.recent.error} onRetry={() => load(query)} />
          </div>
        ) : (
          <>
            <DataTable
              columns={columns}
              rows={sorted.rows}
              {...sorted.sorting}
              getRowId={(item) => item.row.publicId}
              label={SOURCE_LABELS[source]}
              loading={!current && pending}
              filtered={filtered}
              onRowOpen={openRow}
              rowActions={(item) => (
                <RowActions
                  label={item.row.publicId}
                  actions={[
                    { label: "View raw response", icon: Braces, onSelect: () => openRow(item) },
                    {
                      label: item.source === "requests" ? "Open request page" : "Open payment page",
                      icon: ExternalLink,
                      onSelect: () => router.push(RECORD_HREF[item.source](item.row.publicId)),
                    },
                  ]}
                />
              )}
              rowOpenLabel={(item) => `Open ${item.row.publicId}`}
              framed={false}
              look="modern"
            />
            {current?.recent.ok && current.recent.data.search !== "publicId" && (
              <div className="border-t border-psp-line px-5 py-3">
                <Pagination
                  page={query.page}
                  pageSize={
                    (PAGE_SIZES as readonly number[]).includes(query.pageSize)
                      ? (query.pageSize as PageSize)
                      : 10
                  }
                  totalItems={current.recent.data.total}
                  hint="Sorting a column orders this page only"
                  onPageChange={(page) => load({ ...query, page })}
                  onPageSizeChange={(size) => update({ pageSize: size })}
                />
              </div>
            )}
          </>
        )}
      </Panel>

      {opened && (
        <RecordDrawer
          open
          onClose={() => setOpened(null)}
          initials={opened.source === "requests" ? "PR" : "RP"}
          kind={
            opened.source === "requests"
              ? `Payment request · organisation ${info.organisationId}`
              : "Received payment"
          }
          title={opened.row.publicId}
          subtitle={showTime(rowTime(opened))}
          status={statusBadge(opened.source, opened.row.status)}
          size="wide"
          tabs={[
            {
              id: "raw",
              label: "Raw response",
              content: <RawResponse response={record} />,
            },
            { id: "fields", label: "Fields", content: <RecordFields item={opened} /> },
          ]}
        />
      )}
    </div>
  );
}
