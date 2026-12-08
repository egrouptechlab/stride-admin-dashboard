import type { MockStore, PayoutAccountRow, PayoutAttemptRow } from "@/types/db";

// What the mock's dashboards and Finance routes still read about payouts: a funding account's
// balance view and a payout's live or last attempt.

const STALE_AFTER_MS = 60 * 60 * 1000;

function amountInMinorUnits(value: string) {
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(value);
  if (!match) throw new Error("Invalid decimal amount in payout float data");
  const [, sign, whole, fraction = ""] = match;
  const amount = BigInt(whole) * BigInt("100") + BigInt(fraction.padEnd(2, "0"));
  return sign === "-" ? -amount : amount;
}

function latestBalance(store: MockStore, accountId: number) {
  return store.payout_account_balance
    .filter((balance) => balance.payout_account_id === accountId)
    .sort((a, b) => b.reported_at.localeCompare(a.reported_at) || b.id - a.id)[0];
}

/** A funding account as PAY-07 lists it, with its threshold and stale flags. */
export function accountView(store: MockStore, account: PayoutAccountRow) {
  const provider = store.payout_provider.find((item) => item.id === account.payment_provider_id);
  if (!provider) throw new Error(`Missing payout provider for funding account ${account.id}`);
  const balance = latestBalance(store, account.id);
  const reportedAt = balance ? Date.parse(balance.reported_at) : null;
  if (reportedAt !== null && !Number.isFinite(reportedAt))
    throw new Error(`Invalid report time for funding account ${account.id}`);
  const pending = store.pendingPayoutBalanceQueries.get(account.id);
  return {
    id: account.id,
    name: account.name,
    provider: { id: provider.id, code: provider.provider_code, name: provider.name },
    account_type: account.account_type,
    identifier_masked: `••••••${account.identifier.slice(-4)}`,
    currency: account.currency,
    low_balance_threshold: account.low_balance_threshold,
    version: String(store.payoutAccountVersions.get(account.id) ?? 1),
    available_balance: balance?.available_balance ?? null,
    source: balance?.source ?? null,
    reported_at: balance?.reported_at ?? null,
    below_threshold: balance
      ? amountInMinorUnits(balance.available_balance) <
        amountInMinorUnits(account.low_balance_threshold)
      : null,
    stale: reportedAt === null || Date.now() - reportedAt >= STALE_AFTER_MS,
    pending_balance_query: pending
      ? {
          request_id: pending.request_id,
          status: "PENDING",
          requested_at: pending.requested_at,
        }
      : null,
  };
}

/** The live or last attempt: its rail and provider are the payout's (contract → Payouts row). */
export const lastAttempt = (store: MockStore, payoutId: number): PayoutAttemptRow | undefined =>
  store.payout_attempt
    .filter((attempt) => attempt.payout_id === payoutId)
    .sort((a, b) => a.attempt_no - b.attempt_no)
    .at(-1);
