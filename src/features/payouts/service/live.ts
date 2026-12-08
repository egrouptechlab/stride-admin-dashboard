import "server-only";
import type { ServiceError } from "@/features/collections/service/model";
import { createPayoutsApi } from "../api";
import type { PayoutsDashboard } from "../model";
import { withSessionApi } from "@/lib/api/session-api";
import { payoutLookupApi } from "./api";
import {
  defaultPayoutQuery,
  DESTINATION_TYPES,
  PAYOUT_STATUSES,
  type MadeTotal,
  type PayoutRow,
} from "./model";

/** What the Payouts overview reads live from payout-service for a period; null where a read failed. */
export interface LivePayouts {
  /** Payouts submitted in the period, by status, and all of them. */
  byStatus: { status: string; count: number }[] | null;
  total: number | null;
  /** Payouts submitted in the period, by where they were paid (payout-service's destination type). */
  byDestination: { destinationType: string; count: number }[] | null;
  /** Payouts stuck with an UNKNOWN outcome, across merchants, whatever the period. */
  unknown: number | null;
  /**
   * Payouts paid in the period, by the day they completed: the count and payout-service's totals
   * per currency (null until it sends them).
   */
  paid: { count: number; totals: MadeTotal[] | null } | null;
  /** The first few payouts of the period, newest first on screen. */
  recent: PayoutRow[] | null;
  /** The first read that failed, to say why something shows a dash. */
  error: ServiceError | null;
}

export const RECENT_PAYOUTS = 6;

/**
 * The overview's live figures: a one-row count per status (as the Payouts list's cards read them),
 * the unknown-outcome worklist's size, the period's first payouts, and what was paid out (by
 * completion day, with the service's totals). The days go to the service as they are.
 */
export async function readLivePayouts(fromDay: string, toDay: string): Promise<LivePayouts> {
  const api = await payoutLookupApi();
  const query = { ...defaultPayoutQuery(), fromDay, toDay };
  const [total, counts, destinations, unknown, recent, made] = await Promise.all([
    api.count(query, ""),
    Promise.all(PAYOUT_STATUSES.map((status) => api.count(query, status))),
    Promise.all(
      DESTINATION_TYPES.map((destinationType) => api.count({ ...query, destinationType }, ""))
    ),
    api.unknown(1, 1),
    api.list({ ...query, size: RECENT_PAYOUTS }),
    api.made({ ...query, size: 1 }),
  ]);
  const failed = [total, ...counts, ...destinations, unknown, recent, made].find(
    (read) => !read.ok
  );
  return {
    byStatus: counts.every((read) => read.ok)
      ? PAYOUT_STATUSES.map((status, index) => {
          const read = counts[index];
          return { status, count: read.ok ? read.data : 0 };
        })
      : null,
    total: total.ok ? total.data : null,
    byDestination: destinations.every((read) => read.ok)
      ? DESTINATION_TYPES.map((destinationType, index) => {
          const read = destinations[index];
          return { destinationType, count: read.ok ? read.data : 0 };
        })
      : null,
    unknown: unknown.ok ? unknown.data.total : null,
    paid: made.ok ? { count: made.data.page.total, totals: made.data.totals } : null,
    recent: recent.ok
      ? [...recent.data.records].sort((a, b) =>
          (b.submittedAt ?? "").localeCompare(a.submittedAt ?? "")
        )
      : null,
    error: failed && !failed.ok ? failed.error : null,
  };
}

/**
 * The overview's figures for a period: payout-service's own dashboard, or, while a deployed
 * payout-service doesn't have it yet, the portal API's (in mock mode, a sample, labelled so).
 */
export async function readPayoutsDashboard(
  fromDay: string,
  toDay: string
): Promise<PayoutsDashboard | null> {
  const service = await (await payoutLookupApi()).dashboard(fromDay, toDay).catch(() => null);
  if (service?.ok) return service.data;
  return (await withSessionApi(createPayoutsApi)).dashboard(fromDay, toDay).catch(() => null);
}
