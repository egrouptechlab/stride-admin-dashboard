import "server-only";
import type { LookupApi, ServiceResult } from "./api";
import {
  defaultListQuery,
  type EndpointHealth,
  type LookupQuery,
  type LookupRow,
  type Section,
} from "./model";
import {
  buildActivity,
  overviewPeriods,
  type DayRange,
  type Overview,
  type OverviewSelection,
  type ReceiptPoint,
  type RequestPoint,
} from "./overview-model";
import { loadCounts, loadRows } from "./report";

const queryFor = (source: LookupQuery["source"], range: DayRange): LookupQuery => ({
  ...defaultListQuery(source),
  ...range,
});

const requestPoint = (item: LookupRow): RequestPoint =>
  item.source === "requests"
    ? { at: item.row.createdAt, status: item.row.status, reason: item.row.resultDescription }
    : { at: null, status: "", reason: null };

const receiptPoint = (item: LookupRow): ReceiptPoint =>
  item.source === "receipts"
    ? { at: item.row.receivedAt, amount: item.row.amount, charges: item.row.totalCharges }
    : { at: null, amount: null, charges: null };

/**
 * The overview for a preset or a custom range: exact counts for this period and the previous one, from both lookup
 * endpoints, and the money and patterns worked from their rows. Each section fails on its own.
 */
export async function loadOverview(
  api: LookupApi,
  selection: OverviewSelection,
  now: Date = new Date()
): Promise<Overview> {
  const { period, previous } = overviewPeriods(selection, now);
  const preset = selection.preset;
  const health: EndpointHealth[] = [];
  const track = <T>(result: ServiceResult<T>) => {
    health.push(result.health);
    return result;
  };

  const [
    requestsNow,
    requestsBefore,
    receiptsNow,
    receiptsBefore,
    requestRows,
    receiptRows,
    oldReceipts,
  ] = await Promise.all([
    loadCounts(api, queryFor("requests", period), track),
    loadCounts(api, queryFor("requests", previous), track),
    loadCounts(api, queryFor("receipts", period), track),
    loadCounts(api, queryFor("receipts", previous), track),
    loadRows(api, queryFor("requests", period), track),
    loadRows(api, queryFor("receipts", period), track),
    loadRows(api, queryFor("receipts", previous), track),
  ]);

  const both = <T>(a: Section<T>, b: Section<T>): Section<{ now: T; before: T }> =>
    !a.ok ? a : !b.ok ? b : { ok: true, data: { now: a.data, before: b.data } };

  const failed = [requestRows, receiptRows, oldReceipts].find((result) => !result.ok);
  const activity: Overview["activity"] =
    failed && !failed.ok
      ? { ok: false, error: failed.error }
      : {
          ok: true,
          data: buildActivity(period, previous, {
            requests: {
              rows: requestRows.ok ? requestRows.data.rows.map(requestPoint) : [],
              total: requestRows.ok ? requestRows.data.total : 0,
            },
            receipts: {
              rows: receiptRows.ok ? receiptRows.data.rows.map(receiptPoint) : [],
              total: receiptRows.ok ? receiptRows.data.total : 0,
            },
            previousReceipts: oldReceipts.ok ? oldReceipts.data.rows.map(receiptPoint) : [],
          }),
        };

  return {
    preset,
    period,
    previous,
    generatedAt: now.toISOString(),
    requests: both(requestsNow, requestsBefore),
    receipts: both(receiptsNow, receiptsBefore),
    activity,
    health,
  };
}
