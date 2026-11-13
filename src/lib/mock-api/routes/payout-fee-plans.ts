import { PERMISSIONS as P } from "../../auth/catalog";
import { hasPermission } from "../../auth/grants";
import { type MockContext } from "../context";
import {
  envelope,
  idempotent,
  invalid,
  isCurrentVersion,
  nowIso,
  pageOf,
  pageParams,
  refused,
  sortedBy,
  writeAudit,
} from "../core";
import { bandProblems, type BandInput } from "@/features/collections/fee-plans";
import { type ApiEnvelope } from "@/types/api";
import type { FeePlanRow, FeePlanTierRow, MockStore } from "@/types/db";

const LIST_KEYS = new Set(["sort", "page", "pageSize", "status", "currency", "search"]);
const SORTS = {
  code: (row: FeePlanRow) => row.code,
  created_at: (row: FeePlanRow) => row.created_at,
};
const CODE = /^[A-Z][A-Z0-9-]{2,39}$/;
const ROUNDING_MODES = new Set(["HALF_UP", "UP", "DOWN"]);
const FIELD_NAMES: Record<keyof BandInput, string> = {
  minAmount: "min_amount",
  maxAmount: "max_amount",
  fixedFee: "fixed_fee",
  percentBps: "percent_bps",
  minFee: "min_fee",
  maxFee: "max_fee",
};

export function handlePayoutFeePlans(ctx: MockContext): ApiEnvelope<unknown> | undefined {
  const { parts, request, store, query, grants, userId } = ctx;
  if (parts[0] !== "payouts" || parts[1] !== "fee-plans") return undefined;
  if (!hasPermission(grants, P.payoutFeeManage)) return envelope(403);
  const payoutPlans = store.fee_plan.filter((plan) => plan.service === "PAYOUT");

  if (parts.length === 2 && request.method === "GET") {
    const paging = pageParams(query);
    if (!paging || [...query.keys()].some((key) => !LIST_KEYS.has(key))) return envelope(422);
    const search = query.get("search")?.trim().toLowerCase();
    const rows = payoutPlans.filter(
      (plan) =>
        (query.get("status") === null || plan.status === query.get("status")) &&
        (query.get("currency") === null || plan.currency === query.get("currency")) &&
        (!search ||
          plan.code.toLowerCase().includes(search) ||
          plan.name.toLowerCase().includes(search))
    );
    const sorted = sortedBy(rows, query, SORTS, (a, b) => a.code.localeCompare(b.code));
    if (!sorted) return envelope(422, null, "The list can't be sorted by that");
    return envelope(200, {
      ...pageOf(
        sorted.map((plan) => planView(store, plan)),
        paging.page,
        paging.pageSize
      ),
      totals: payoutPlans.reduce<Record<string, number>>((counts, plan) => {
        counts[plan.status] = (counts[plan.status] ?? 0) + 1;
        return counts;
      }, {}),
    });
  }

  if (parts.length === 2 && request.method === "POST") {
    return idempotent(
      store,
      userId,
      request.idempotencyKey,
      { path: request.path, body: request.body },
      () => create(store, userId, (request.body ?? {}) as Record<string, unknown>)
    );
  }

  const plan = payoutPlans.find((row) => row.id === Number(parts[2]));
  if (!plan) return envelope(404);
  if (parts.length === 3 && request.method === "GET")
    return envelope(200, { ...planView(store, plan), usage: usageOf(store, plan) });

  if (parts[3] === "preview" && request.method === "POST") {
    const amount = (request.body as { amount?: unknown } | null)?.amount;
    if (typeof amount !== "string" || !/^[1-9]\d*$/.test(amount))
      return invalid([{ field: "amount", message: "Whole units, more than 0" }]);
    const value = BigInt(amount);
    const tier = tiersOf(store, plan.id).find(
      (row) =>
        value >= BigInt(row.min_amount) &&
        (row.max_amount === null || value <= BigInt(row.max_amount))
    );
    if (!tier) return refused(422, "NO_BAND", "No band of this plan covers that amount");
    const roundingMode = plan.rounding_mode ?? "HALF_UP";
    const numerator = value * BigInt(tier.percent_bps);
    const divisor = BigInt(10000);
    const percent =
      roundingMode === "UP"
        ? (numerator + divisor - BigInt(1)) / divisor
        : roundingMode === "DOWN"
          ? numerator / divisor
          : (numerator + BigInt(5000)) / divisor;
    let fee = BigInt(tier.fixed_fee) + percent;
    if (fee < BigInt(tier.min_fee)) fee = BigInt(tier.min_fee);
    if (tier.max_fee !== null && fee > BigInt(tier.max_fee)) fee = BigInt(tier.max_fee);
    return envelope(200, {
      amount,
      fee: String(fee),
      total_debit: String(value + fee),
      currency: plan.currency,
      rounding_mode: roundingMode,
      band: { min_amount: tier.min_amount, max_amount: tier.max_amount },
    });
  }

  if (parts[3] === "status" && request.method === "POST") {
    const body = (request.body ?? {}) as {
      status?: unknown;
      reason?: unknown;
      updated_at?: unknown;
    };
    return idempotent(store, userId, request.idempotencyKey, { path: request.path, body }, () => {
      if (body.status !== "ACTIVE" && body.status !== "DISABLED")
        return invalid([{ field: "status", message: "Choose ACTIVE or DISABLED" }]);
      const reason = typeof body.reason === "string" ? body.reason.trim() : "";
      if (reason.length < 3 || reason.length > 255)
        return invalid([{ field: "reason", message: "Use 3 to 255 characters" }]);
      if (!isCurrentVersion(body.updated_at, plan.updated_at))
        return envelope(409, null, "Changed by someone else", { errorCode: "STALE_VERSION" });
      if (plan.status === body.status) return refused(422, "NO_CHANGE", "Already in that status");
      if (body.status === "DISABLED") {
        const windows = usageOf(store, plan).filter((row) => row.current || row.scheduled);
        if (windows.length)
          return envelope(
            422,
            { windows },
            `${windows.length} merchant assignment${windows.length === 1 ? "" : "s"} use this plan now or later`,
            { errorCode: "PLAN_IN_USE" }
          );
      }
      const before = { status: plan.status };
      Object.assign(plan, {
        status: body.status,
        status_description: reason,
        updated_at: nowIso(),
      });
      writeAudit(store, {
        user_account_id: userId,
        action: "PAYOUT_FEE_PLAN_STATUS_CHANGED",
        entity_type: "fee_plan",
        entity_id: plan.id,
        old_values: before,
        new_values: { status: plan.status, status_description: reason },
      });
      return envelope(200, null, body.status === "ACTIVE" ? "Re-enabled" : "Disabled");
    });
  }
  return envelope(404);
}

function create(
  store: MockStore,
  userId: number,
  body: Record<string, unknown>
): ApiEnvelope<unknown> {
  const code = typeof body.code === "string" ? body.code.trim() : "";
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const currency = typeof body.currency === "string" ? body.currency : "";
  const roundingMode = typeof body.rounding_mode === "string" ? body.rounding_mode : "";
  const rawBands = Array.isArray(body.bands) ? (body.bands as Record<string, unknown>[]) : [];
  const text = (value: unknown) => (value === null || value === undefined ? "" : String(value));
  const bands: BandInput[] = rawBands.map((band) => ({
    minAmount: text(band.min_amount),
    maxAmount: text(band.max_amount),
    fixedFee: text(band.fixed_fee),
    percentBps: text(band.percent_bps),
    minFee: text(band.min_fee),
    maxFee: text(band.max_fee),
  }));
  const problems = [
    ...(CODE.test(code) ? [] : [{ field: "code", message: "3 to 40 capitals, digits or dashes" }]),
    ...(name.length >= 3 && name.length <= 120
      ? []
      : [{ field: "name", message: "Use 3 to 120 characters" }]),
    ...(/^[A-Z]{3}$/.test(currency) ? [] : [{ field: "currency", message: "Choose a currency" }]),
    ...(ROUNDING_MODES.has(roundingMode)
      ? []
      : [{ field: "rounding_mode", message: "Choose HALF_UP, UP or DOWN" }]),
    ...bandProblems(bands).map((problem) => ({
      field:
        problem.index < 0
          ? "bands"
          : `bands[${problem.index}].${FIELD_NAMES[problem.field as keyof BandInput]}`,
      message: problem.message,
    })),
  ];
  if (problems.length) return invalid(problems);
  if (store.fee_plan.some((plan) => plan.service === "PAYOUT" && plan.code === code))
    return invalid([{ field: "code", message: "Already in use" }], "DUPLICATE");
  const now = nowIso();
  const plan: FeePlanRow = {
    id: Math.max(0, ...store.fee_plan.map((row) => row.id)) + 1,
    service: "PAYOUT",
    code,
    name,
    currency,
    rounding_mode: roundingMode as FeePlanRow["rounding_mode"],
    status: "ACTIVE",
    status_description: null,
    created_at: now,
    updated_at: now,
  };
  store.fee_plan.push(plan);
  for (const band of bands)
    store.fee_plan_tier.push({
      id: Math.max(0, ...store.fee_plan_tier.map((row) => row.id)) + 1,
      fee_plan_id: plan.id,
      min_amount: band.minAmount.trim(),
      max_amount: band.maxAmount.trim() || null,
      fixed_fee: band.fixedFee.trim(),
      percent_bps: Number(band.percentBps),
      min_fee: band.minFee.trim(),
      max_fee: band.maxFee.trim() || null,
    });
  writeAudit(store, {
    user_account_id: userId,
    action: "PAYOUT_FEE_PLAN_CREATED",
    entity_type: "fee_plan",
    entity_id: plan.id,
    new_values: { code, name, currency, rounding_mode: roundingMode, bands: bands.length },
  });
  return envelope(201, planView(store, plan), "Payout fee plan created");
}

const tiersOf = (store: MockStore, planId: number) =>
  store.fee_plan_tier
    .filter((row) => row.fee_plan_id === planId)
    .sort((a, b) => (BigInt(a.min_amount) < BigInt(b.min_amount) ? -1 : 1));

const bandView = (row: FeePlanTierRow) => ({
  min_amount: row.min_amount,
  max_amount: row.max_amount,
  fixed_fee: row.fixed_fee,
  percent_bps: row.percent_bps,
  min_fee: row.min_fee,
  max_fee: row.max_fee,
});

function usageOf(store: MockStore, plan: FeePlanRow) {
  const now = Date.now();
  return store.fee_plan_window
    .filter(
      (window) =>
        window.service === "PAYOUT" && window.fee_plan_id === plan.id && !window.is_deleted
    )
    .map((window) => {
      const from = Date.parse(window.effective_from);
      const to = window.effective_to === null ? null : Date.parse(window.effective_to);
      return {
        merchant_id: window.organisation_id,
        merchant_name:
          store.organisation.find((org) => org.id === window.organisation_id)?.trading_name ?? "—",
        destination_type: window.destination_type,
        effective_from: window.effective_from,
        effective_to: window.effective_to,
        current: from <= now && (to === null || to > now),
        scheduled: from > now && (to === null || to > now),
      };
    });
}

function planView(store: MockStore, plan: FeePlanRow) {
  const usage = usageOf(store, plan);
  return {
    id: plan.id,
    code: plan.code,
    name: plan.name,
    currency: plan.currency,
    rounding_mode: plan.rounding_mode ?? "HALF_UP",
    status: plan.status,
    status_description: plan.status_description,
    bands: tiersOf(store, plan.id).map(bandView),
    current_usage: usage.filter((row) => row.current).length,
    scheduled_usage: usage.filter((row) => row.scheduled).length,
    created_at: plan.created_at,
    updated_at: plan.updated_at,
  };
}
