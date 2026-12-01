import "server-only";
import type { ServiceError } from "@/features/collections/service/model";
import { payoutLookupApi } from "./api";
import { defaultPayoutQuery, PAYOUT_STATUSES, type PayoutRow } from "./model";

/** What the Payouts overview reads live from payout-service for a period; null where a read failed. */
export interface LivePayouts {
  /** Payouts submitted in the period, by status, and all of them. */
  byStatus: { status: string; count: number }[] | null;
  total: number | null;
  /** Payouts stuck with an UNKNOWN outcome, across merchants, whatever the period. */
  unknown: number | null;
  /** The first few payouts of the period, newest first on screen. */
  recent: PayoutRow[] | null;
  /** The first read that failed, to say why something shows a dash. */
  error: ServiceError | null;
}

export const RECENT_PAYOUTS = 6;

/**
 * The overview's live figures: a one-row count per status (as the Payouts list's cards read them),
 * the unknown-outcome worklist's size, and the period's first payouts. The days go to the service
 * as they are; it filters by submission day.
 */
export async function readLivePayouts(fromDay: string, toDay: string): Promise<LivePayouts> {
  const api = await payoutLookupApi();
  const query = { ...defaultPayoutQuery(), fromDay, toDay };
  const [total, counts, unknown, recent] = await Promise.all([
    api.count(query, ""),
    Promise.all(PAYOUT_STATUSES.map((status) => api.count(query, status))),
    api.unknown(1, 1),
    api.list({ ...query, size: RECENT_PAYOUTS }),
  ]);
  const failed = [total, ...counts, unknown, recent].find((read) => !read.ok);
  return {
    byStatus: counts.every((read) => read.ok)
      ? PAYOUT_STATUSES.map((status, index) => {
          const read = counts[index];
          return { status, count: read.ok ? read.data : 0 };
        })
      : null,
    total: total.ok ? total.data : null,
    unknown: unknown.ok ? unknown.data.total : null,
    recent: recent.ok
      ? [...recent.data.records].sort((a, b) =>
          (b.submittedAt ?? "").localeCompare(a.submittedAt ?? "")
        )
      : null,
    error: failed && !failed.ok ? failed.error : null,
  };
}
