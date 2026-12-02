import "server-only";
import { configApi } from "../config/api";
import type { LookupApi, ServiceRead, ServiceResult } from "./api";
import {
  detectSearch,
  FAILURE_STATUSES,
  MAX_SERVICE_PAGE_SIZE,
  PAYMENT_MODES,
  readServiceTime,
  rowTime,
  STATUSES,
  summarise,
  timeBuckets,
  toServiceParams,
  CHARGE_PAYERS,
  toChargeReportParams,
  type ChargeReportPage,
  type ChargeReportQuery,
  type EndpointHealth,
  type LookupQuery,
  type LookupReport,
  type LookupRow,
  type LookupSummary,
  type LookupTimeline,
  type MerchantOption,
  type PaybillOption,
  type Section,
} from "./model";

/** The paybills a list can be narrowed to (`GET /config/collection-accounts`); null if unavailable. */
export async function loadPaybillOptions(): Promise<PaybillOption[] | null> {
  const paybills = await (await configApi()).paybills();
  return paybills.ok
    ? paybills.data.map(({ id, shortcode, name, providerName }) => ({
        id,
        shortcode,
        name,
        providerName,
      }))
    : null;
}

/** The chart reads at most this many rows (newest first) for its buckets. */
const SAMPLE_PAGES = 10;

/**
 * One refresh of the page. Every panel is its own section: a failing call breaks only the panel
 * that needed it, and every call made lands in `health`.
 *
 * - Tiles and breakdowns: exact counts from the service (`totalRecords` of a one-row page per
 *   status and per payment mode), for the range and the paybill, mode and phone filters.
 * - Chart: the newest rows for the same filters plus the status filter, up to 1,000, bucketed.
 * - Table: the requested page, with the status filter and the search.
 * - Errors: the newest failed records.
 */
export async function loadLookupReport(
  api: LookupApi,
  query: LookupQuery,
  now: Date = new Date()
): Promise<LookupReport> {
  const health: EndpointHealth[] = [];
  const track = <T>(result: ServiceResult<T>) => {
    health.push(result.health);
    return result;
  };
  const base = { ...query, status: "" };

  const [summary, timeline, recent, failures] = await Promise.all([
    loadSummary(),
    loadTimeline(),
    loadRecent(),
    loadFailures(),
  ]);
  return { query, generatedAt: now.toISOString(), summary, timeline, recent, failures, health };

  function loadSummary() {
    return loadCounts(api, query, track);
  }

  async function loadTimeline(): Promise<Section<LookupTimeline>> {
    const sample = await loadRows(api, query, track);
    if (!sample.ok) return sample;
    const points = sample.data.rows.map((item) => ({
      at: readServiceTime(rowTime(item)),
      status: item.row.status,
    }));
    const latestAt = points.reduce<string | null>(
      (latest, point) => (point.at && (!latest || point.at > latest) ? point.at : latest),
      null
    );
    return {
      ok: true,
      data: {
        ...timeBuckets(query.source, query, points),
        sampled: sample.data.rows.length,
        total: sample.data.total,
        latestAt,
      },
    };
  }

  function loadRecent(): Promise<LookupReport["recent"]> {
    return loadLookupPage(api, query, track);
  }

  async function loadFailures(): Promise<Section<LookupRow[]>> {
    const results = await Promise.all(
      FAILURE_STATUSES[query.source].map((status) =>
        api
          .list(query.source, toServiceParams({ ...base, status }, { page: 0, size: 10 }))
          .then(track)
      )
    );
    const failed = results.find((result) => !result.ok);
    if (failed && !failed.ok) return { ok: false, error: failed.error };
    const rows = results.flatMap((result) => (result.ok ? result.data.records : []));
    const time = (item: LookupRow) => readServiceTime(rowTime(item)) ?? "";
    return { ok: true, data: rows.sort((a, b) => time(b).localeCompare(time(a))).slice(0, 10) };
  }
}

type Track = <T>(result: ServiceResult<T>) => ServiceResult<T>;
const untracked: Track = (result) => result;

/**
 * Exact counts for the filters (status filter ignored): the service's `totalRecords` of a one-row
 * page for the whole range, per status and, for payment requests, per payment mode.
 */
export async function loadCounts(
  api: LookupApi,
  query: LookupQuery,
  track: Track = untracked
): Promise<Section<LookupSummary>> {
  const base = { ...query, status: "" };
  const count = (extra: Record<string, string>) =>
    api
      .count(query.source, { ...toServiceParams(base, { page: 0, size: 1 }), ...extra })
      .then(track);
  const statuses = STATUSES[query.source];
  const modes = query.source === "requests" ? PAYMENT_MODES : [];
  const [total, ...rest] = await Promise.all([
    count({}),
    ...statuses.map((status) => count({ status })),
    ...modes.map((mode) => count({ paymentMode: mode })),
  ]);
  const failed = [total, ...rest].find((result) => !result.ok);
  if (failed && !failed.ok) return { ok: false, error: failed.error };
  const value = (result: ServiceResult<number>) => (result.ok ? result.data : 0);
  const statusCounts = Object.fromEntries(
    statuses.map((status, index) => [status, value(rest[index])])
  );
  const byMode = modes.length
    ? modes.map((mode, index) => ({ mode, count: value(rest[statuses.length + index]) }))
    : null;
  return { ok: true, data: summarise(query.source, value(total), statusCounts, byMode) };
}

/** The newest rows for the filters, up to `SAMPLE_PAGES` full pages, and the service's total. */
export async function loadRows(
  api: LookupApi,
  query: LookupQuery,
  track: Track = untracked
): Promise<Section<{ rows: LookupRow[]; total: number }>> {
  const params = (page: number) => toServiceParams(query, { page, size: MAX_SERVICE_PAGE_SIZE });
  const first = track(await api.list(query.source, params(0)));
  if (!first.ok) return { ok: false, error: first.error };
  const pages = Math.min(first.data.totalPages, SAMPLE_PAGES);
  const more = await Promise.all(
    Array.from({ length: Math.max(pages - 1, 0) }, (_, index) =>
      api.list(query.source, params(index + 1)).then(track)
    )
  );
  const failed = more.find((result) => !result.ok);
  if (failed && !failed.ok) return { ok: false, error: failed.error };
  return {
    ok: true,
    data: {
      rows: [first, ...more].flatMap((result) => (result.ok ? result.data.records : [])),
      total: first.data.totalRecords,
    },
  };
}

/**
 * One page of a list for its filters: the table on the report, and the Payment requests and
 * Received payments lists. A public ID in the search opens that record instead.
 */
export async function loadLookupPage(
  api: LookupApi,
  query: LookupQuery,
  track: <T>(result: ServiceResult<T>) => ServiceResult<T> = (result) => result
): Promise<LookupReport["recent"]> {
  const search = detectSearch(query.source, query.search);
  if (search?.kind === "publicId") {
    const result = track(await api.record(query.source, search.value));
    if (result.ok)
      return { ok: true, data: { rows: [result.data.row], total: 1, search: search.kind } };
    // Not found is an answer, not a broken endpoint: the table says so.
    if (result.error.status === 404)
      return { ok: true, data: { rows: [], total: 0, search: search.kind } };
    return { ok: false, error: result.error };
  }
  const result = track(
    await api.list(
      query.source,
      toServiceParams(query, { search, page: query.page - 1, size: query.pageSize })
    )
  );
  if (!result.ok) return { ok: false, error: result.error };
  return {
    ok: true,
    data: {
      rows: result.data.records,
      total: result.data.totalRecords,
      search: search?.kind ?? null,
    },
  };
}

/** The merchants the charge report can be narrowed to (first 100 by the service's order); null if unavailable. */
export async function loadMerchantOptions(): Promise<MerchantOption[] | null> {
  const merchants = await (
    await configApi()
  ).merchants({ search: "", merchantCode: "", identityStatus: "", page: 1 }, MAX_SERVICE_PAGE_SIZE);
  return merchants.ok
    ? merchants.data.records.map((merchant) => ({
        id: merchant.id,
        label: merchant.merchantCode
          ? `${merchant.tradingName} · ${merchant.merchantCode}`
          : merchant.tradingName,
      }))
    : null;
}

/**
 * One page of the charge report plus each payer's totals. The service totals whatever the filters
 * match, so each payer's totals come from its own one-row read with "Paid by" set to that payer;
 * a payer the filter leaves out is not read.
 */
export async function loadChargeReport(
  api: LookupApi,
  query: ChargeReportQuery
): Promise<ServiceRead<ChargeReportPage>> {
  const payers = CHARGE_PAYERS.filter((payer) => !query.paidBy || query.paidBy === payer);
  const [page, ...splits] = await Promise.all([
    api.chargeReport(toChargeReportParams(query)),
    ...payers.map((paidBy) =>
      query.paidBy === paidBy
        ? null
        : api.chargeReport(toChargeReportParams({ ...query, paidBy, page: 1, pageSize: 1 }))
    ),
  ]);
  if (!page.ok) return page;
  const byPayer: ChargeReportPage["byPayer"] = {};
  payers.forEach((payer, index) => {
    const split = splits[index];
    // With "Paid by" set, the page's own totals are that payer's.
    byPayer[payer] = split === null ? page.data.totals : split.ok ? split.data.totals : null;
  });
  return { ok: true, data: { ...page.data, byPayer } };
}
