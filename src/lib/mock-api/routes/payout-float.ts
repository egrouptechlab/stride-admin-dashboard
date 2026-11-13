import { randomUUID } from "node:crypto";
import { PERMISSIONS as P } from "../../auth/catalog";
import { hasPermission } from "../../auth/grants";
import { type MockContext } from "../context";
import { envelope, idempotent, invalid, nowIso, refused, writeAudit } from "../core";
import { type ApiEnvelope } from "@/types/api";
import type { MockStore, PayoutAccountRow } from "@/types/db";

const STALE_AFTER_MS = 60 * 60 * 1000;
const MAX_THRESHOLD = BigInt("9999999999999");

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

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function handlePayoutFloat(ctx: MockContext): ApiEnvelope<unknown> | undefined {
  const { parts, request, store, grants, userId } = ctx;
  if (parts[0] !== "payouts" || parts[1] !== "funding-accounts") return undefined;

  const list = parts.length === 2;
  const history = parts.length === 4 && parts[3] === "balances";
  const query = parts.length === 4 && parts[3] === "balance-query";
  const threshold = parts.length === 4 && parts[3] === "threshold";
  if (!list && !history && !query && !threshold) return undefined;

  if (list || history) {
    if (!hasPermission(grants, P.payoutView)) return envelope(403);
    if (request.method !== "GET") return envelope(422);
    if (list) {
      const accounts = [...store.payout_account].sort((a, b) => a.id - b.id);
      return envelope(200, {
        items: accounts.map((account) => accountView(store, account)),
        stale_after_seconds: STALE_AFTER_MS / 1000,
      });
    }

    const id = Number(parts[2]);
    if (!Number.isSafeInteger(id) || id < 1) return envelope(404);
    const account = store.payout_account.find((row) => row.id === id);
    if (!account) return envelope(404);
    const items = store.payout_account_balance
      .filter((row) => row.payout_account_id === id)
      .sort((a, b) => b.reported_at.localeCompare(a.reported_at) || b.id - a.id)
      .map(({ available_balance, source, reported_at }) => ({
        available_balance,
        source,
        reported_at,
      }));
    return envelope(200, { items });
  }

  const id = Number(parts[2]);
  if (!Number.isSafeInteger(id) || id < 1) return envelope(404);
  const account = store.payout_account.find((row) => row.id === id);
  if (!account) return envelope(404);

  if (query) {
    if (request.method !== "POST") return envelope(422);
    if (!hasPermission(grants, P.payoutStatusQuery)) return envelope(403);
    if (!isRecord(request.body) || Object.keys(request.body).length) return envelope(422);

    return idempotent(
      store,
      userId,
      request.idempotencyKey,
      { path: request.path, body: request.body },
      () => {
        if (store.pendingPayoutBalanceQueries.has(id))
          return refused(
            409,
            "QUERY_PENDING",
            "A balance query is already waiting on the provider"
          );
        const requestedAt = nowIso();
        const pending = {
          request_id: randomUUID(),
          requested_at: requestedAt,
          requested_by: userId,
        };
        store.pendingPayoutBalanceQueries.set(id, pending);
        writeAudit(store, {
          user_account_id: userId,
          action: "PAYOUT_BALANCE_QUERY_REQUESTED",
          entity_type: "payout_account",
          entity_id: account.id,
          new_values: { status: "PENDING" },
        });
        return envelope(
          200,
          { request_id: pending.request_id, status: "PENDING", requested_at: requestedAt },
          "Balance query queued; waiting for provider report"
        );
      }
    );
  }

  if (request.method !== "PATCH") return envelope(422);
  if (!hasPermission(grants, P.routeManage)) return envelope(403);
  if (!isRecord(request.body)) return envelope(422);
  const body = request.body;
  if (Object.keys(body).some((key) => !["low_balance_threshold", "version"].includes(key)))
    return envelope(422);
  const thresholdValue = body.low_balance_threshold;
  const version = body.version;
  if (
    typeof thresholdValue !== "string" ||
    !/^\d+$/.test(thresholdValue) ||
    thresholdValue.length > 13 ||
    BigInt(thresholdValue) > MAX_THRESHOLD
  )
    return invalid([
      {
        field: "low_balance_threshold",
        message: "Enter a non-negative whole amount within the supported range",
      },
    ]);
  if (typeof version !== "string" || !version)
    return invalid([{ field: "version", message: "Refresh the account and try again" }]);
  const normalizedThreshold = BigInt(thresholdValue).toString();

  return idempotent(store, userId, request.idempotencyKey, { path: request.path, body }, () => {
    const currentVersion = store.payoutAccountVersions.get(id) ?? 1;
    if (version !== String(currentVersion))
      return envelope(
        409,
        { current: accountView(store, account) },
        "Changed by someone else. Review the latest threshold.",
        { errorCode: "STALE_VERSION" }
      );

    const oldThreshold = account.low_balance_threshold;
    account.low_balance_threshold = normalizedThreshold;
    store.payoutAccountVersions.set(id, currentVersion + 1);
    writeAudit(store, {
      user_account_id: userId,
      action: "PAYOUT_FLOAT_THRESHOLD_CHANGED",
      entity_type: "payout_account",
      entity_id: account.id,
      old_values: { low_balance_threshold: oldThreshold },
      new_values: { low_balance_threshold: normalizedThreshold },
    });
    return envelope(200, accountView(store, account), "Low-balance threshold updated");
  });
}
