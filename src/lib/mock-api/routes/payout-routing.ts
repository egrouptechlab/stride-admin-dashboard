import { z } from "zod";
import { PERMISSIONS as P } from "../../auth/catalog";
import { hasPermission } from "../../auth/grants";
import { type MockContext } from "../context";
import { envelope, idempotent, invalid, refused, writeAudit } from "../core";
import type { ApiEnvelope } from "@/types/api";
import type { BankRow, PayoutAccountRow, PayoutProviderRow, PayoutRouteRow } from "@/types/db";

const DESTINATION_TYPES = [
  "MOBILE_MONEY",
  "BANK_ACCOUNT",
  "PESALINK_PHONE",
  "TILL",
  "PAYBILL",
] as const;
const RAILS = ["MOBILE_MONEY", "PESALINK", "BANK_EFT", "RTGS", "B2B"] as const;
const DESTINATION_RAILS: Record<(typeof DESTINATION_TYPES)[number], readonly string[]> = {
  MOBILE_MONEY: ["MOBILE_MONEY"],
  BANK_ACCOUNT: ["PESALINK", "BANK_EFT", "RTGS"],
  PESALINK_PHONE: ["PESALINK"],
  TILL: ["B2B"],
  PAYBILL: ["B2B"],
};
const MAX_AMOUNT = BigInt("9999999999999");

type RouteInput = {
  country_code: string;
  destination_type: (typeof DESTINATION_TYPES)[number];
  rail: (typeof RAILS)[number];
  destination_provider_id: number | null;
  payout_account_id: number;
  min_amount: string;
  max_amount: string;
  priority: number;
  active: boolean;
};

function providerSummary(provider: PayoutProviderRow) {
  return { id: provider.id, code: provider.provider_code, name: provider.name };
}

function providerView(ctx: MockContext, provider: PayoutProviderRow) {
  return {
    id: provider.id,
    code: provider.provider_code,
    name: provider.name,
    provider_type: provider.provider_type,
    country_code: provider.country_code,
    status: provider.status,
    version: String(ctx.store.payoutProviderVersions.get(provider.id) ?? 1),
  };
}

function accountView(ctx: MockContext, account: PayoutAccountRow) {
  const provider = ctx.store.payout_provider.find(
    (item) => item.id === account.payment_provider_id
  );
  if (!provider) throw new Error(`Missing payout provider for funding account ${account.id}`);
  return {
    id: account.id,
    name: account.name,
    provider: providerSummary(provider),
    account_type: account.account_type,
    identifier_masked: `••••••${account.identifier.slice(-4)}`,
    currency: account.currency,
    status: account.status,
    version: String(ctx.store.payoutAccountVersions.get(account.id) ?? 1),
  };
}

function routeAccountView(ctx: MockContext, account: PayoutAccountRow) {
  const view = accountView(ctx, account);
  return {
    id: view.id,
    name: view.name,
    provider: view.provider,
    account_type: view.account_type,
    identifier_masked: view.identifier_masked,
    currency: view.currency,
    status: view.status,
  };
}

function bankView(bank: BankRow) {
  return {
    id: bank.id,
    code: bank.bank_code,
    name: bank.name,
    country_code: bank.country_code,
    pesalink_enabled: bank.pesalink_enabled,
    eft_enabled: bank.eft_enabled,
    status: bank.status,
  };
}

function routeView(ctx: MockContext, route: PayoutRouteRow) {
  const destinationProvider =
    route.destination_provider_id === null
      ? null
      : ctx.store.payout_provider.find((item) => item.id === route.destination_provider_id);
  const account = ctx.store.payout_account.find((item) => item.id === route.payout_account_id);
  if (route.destination_provider_id !== null && !destinationProvider)
    throw new Error(`Missing destination provider for payout route ${route.id}`);
  if (!account) throw new Error(`Missing funding account for payout route ${route.id}`);
  return {
    id: route.id,
    country_code: route.country_code,
    destination_type: route.destination_type,
    rail: route.rail,
    destination_provider_id: route.destination_provider_id,
    destination_provider: destinationProvider ? providerSummary(destinationProvider) : null,
    payout_account_id: route.payout_account_id,
    payout_account: routeAccountView(ctx, account),
    min_amount: route.min_amount,
    max_amount: route.max_amount,
    priority: route.priority,
    active: route.active,
    version: String(ctx.store.payoutRouteVersions.get(route.id) ?? 1),
  };
}

function routeOptions(ctx: MockContext) {
  return {
    countries: [
      ...new Set([
        ...ctx.store.payout_provider.map((provider) => provider.country_code),
        ...ctx.store.bank.map((bank) => bank.country_code),
        ...ctx.store.payout_route.map((route) => route.country_code),
      ]),
    ].sort(),
    destination_types: DESTINATION_TYPES,
    rails: RAILS,
    providers: [...ctx.store.payout_provider]
      .sort((a, b) => a.id - b.id)
      .map((provider) => providerView(ctx, provider)),
    funding_accounts: [...ctx.store.payout_account]
      .sort((a, b) => a.id - b.id)
      .map((account) => accountView(ctx, account)),
    banks: [...ctx.store.bank].sort((a, b) => a.id - b.id).map(bankView),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function parseRouteInput(
  body: unknown,
  editing: boolean
):
  | { success: true; value: RouteInput & { version?: string } }
  | { success: false; errors: { field: string; message: string }[] } {
  if (!isRecord(body))
    return { success: false, errors: [{ field: "route", message: "Invalid route" }] };
  const allowed = [
    "country_code",
    "destination_type",
    "rail",
    "destination_provider_id",
    "payout_account_id",
    "min_amount",
    "max_amount",
    "priority",
    "active",
    ...(editing ? ["version"] : []),
  ];
  const errors: { field: string; message: string }[] = [];
  for (const key of Object.keys(body))
    if (!allowed.includes(key)) errors.push({ field: "route", message: "Unexpected field" });

  const countryCode = body.country_code;
  if (typeof countryCode !== "string" || !/^[A-Z]{2}$/.test(countryCode))
    errors.push({ field: "country_code", message: "Use a two-letter country code" });

  const destinationType = body.destination_type;
  if (!(
    typeof destinationType === "string" && DESTINATION_TYPES.includes(destinationType as never)
  ))
    errors.push({ field: "destination_type", message: "Choose a supported destination type" });

  const rail = body.rail;
  if (!(typeof rail === "string" && RAILS.includes(rail as never)))
    errors.push({ field: "rail", message: "Choose a supported rail" });
  else if (
    typeof destinationType === "string" &&
    DESTINATION_TYPES.includes(destinationType as never) &&
    !DESTINATION_RAILS[destinationType as (typeof DESTINATION_TYPES)[number]].includes(rail)
  )
    errors.push({ field: "rail", message: "This rail does not support the destination type" });

  const destinationProviderId = body.destination_provider_id;
  if (
    destinationProviderId !== null &&
    (typeof destinationProviderId !== "number" ||
      !Number.isSafeInteger(destinationProviderId) ||
      destinationProviderId < 1)
  )
    errors.push({
      field: "destination_provider_id",
      message: "Choose a valid provider or any provider",
    });

  const payoutAccountId = body.payout_account_id;
  if (
    typeof payoutAccountId !== "number" ||
    !Number.isSafeInteger(payoutAccountId) ||
    payoutAccountId < 1
  )
    errors.push({ field: "payout_account_id", message: "Choose a funding account" });

  const minAmount = body.min_amount;
  if (
    typeof minAmount !== "string" ||
    !/^\d+$/.test(minAmount) ||
    minAmount.length > 13 ||
    BigInt(/^\d+$/.test(typeof minAmount === "string" ? minAmount : "") ? minAmount : "0") <
      BigInt(1) ||
    BigInt(/^\d+$/.test(typeof minAmount === "string" ? minAmount : "") ? minAmount : "0") >
      MAX_AMOUNT
  )
    errors.push({ field: "min_amount", message: "Enter a whole amount of at least 1" });

  const maxAmount = body.max_amount;
  if (
    typeof maxAmount !== "string" ||
    !/^\d+$/.test(maxAmount) ||
    maxAmount.length > 13 ||
    BigInt(/^\d+$/.test(typeof maxAmount === "string" ? maxAmount : "") ? maxAmount : "0") >
      MAX_AMOUNT
  )
    errors.push({ field: "max_amount", message: "Enter a supported whole amount" });
  else if (
    typeof minAmount === "string" &&
    /^\d+$/.test(minAmount) &&
    BigInt(maxAmount) < BigInt(minAmount)
  )
    errors.push({ field: "max_amount", message: "Maximum must be at least the minimum" });

  const priority = body.priority;
  if (
    typeof priority !== "number" ||
    !Number.isInteger(priority) ||
    priority < 0 ||
    priority > 65535
  )
    errors.push({ field: "priority", message: "Enter a priority from 0 to 65535" });
  if (typeof body.active !== "boolean")
    errors.push({ field: "active", message: "Choose whether the route is active" });

  const version = body.version;
  if (editing && (typeof version !== "string" || !version))
    errors.push({ field: "version", message: "Refresh the route and try again" });

  if (errors.length) return { success: false, errors };
  return {
    success: true,
    value: {
      country_code: countryCode as string,
      destination_type: destinationType as RouteInput["destination_type"],
      rail: rail as RouteInput["rail"],
      destination_provider_id: destinationProviderId as number | null,
      payout_account_id: payoutAccountId as number,
      min_amount: minAmount as string,
      max_amount: maxAmount as string,
      priority: priority as number,
      active: body.active as boolean,
      ...(editing ? { version: version as string } : {}),
    },
  };
}

function amountValue(value: string) {
  return BigInt(value);
}

function statusInput(body: unknown) {
  const schema = z
    .object({
      status: z.enum(["ACTIVE", "DISABLED"]),
      reason: z.string().trim().min(3).max(255),
      version: z.string().min(1).max(200),
    })
    .strict();
  return schema.safeParse(body);
}

function statusUpdate(
  ctx: MockContext,
  kind: "account" | "provider",
  id: number,
  body: unknown
): ApiEnvelope<unknown> {
  const parsed = statusInput(body);
  if (!parsed.success)
    return invalid(
      parsed.error.issues.map((issue) => ({
        field: String(issue.path[0] ?? "status"),
        message:
          issue.path[0] === "reason" && issue.code === "too_small"
            ? "Use at least 3 characters"
            : issue.path[0] === "reason" && issue.code === "too_big"
              ? "Use at most 255 characters"
              : "Check this field",
      }))
    );

  const account =
    kind === "account" ? ctx.store.payout_account.find((row) => row.id === id) : undefined;
  const provider =
    kind === "provider" ? ctx.store.payout_provider.find((row) => row.id === id) : undefined;
  if (!account && !provider) return envelope(404);
  const key = ctx.request.idempotencyKey;
  if (!key) return invalid([{ field: "idempotency_key", message: "Idempotency-Key is required" }]);
  return idempotent(ctx.store, ctx.userId, key, { path: ctx.request.path, body }, () => {
    const versions =
      kind === "account" ? ctx.store.payoutAccountVersions : ctx.store.payoutProviderVersions;
    const currentVersion = versions.get(id) ?? 1;
    const currentStatus = account?.status ?? provider?.status;
    if (parsed.data.version !== String(currentVersion)) {
      return envelope(
        409,
        { current: account ? accountView(ctx, account) : providerView(ctx, provider!) },
        "Changed by someone else. Review the latest status.",
        { errorCode: "STALE_VERSION" }
      );
    }
    if (parsed.data.status === currentStatus)
      return refused(422, "NO_CHANGE", "This record is already in that status");

    versions.set(id, currentVersion + 1);
    if (account) account.status = parsed.data.status;
    if (provider) provider.status = parsed.data.status;
    const current = account ? accountView(ctx, account) : providerView(ctx, provider!);
    writeAudit(ctx.store, {
      user_account_id: ctx.userId,
      action:
        kind === "account"
          ? "PAYOUT_FUNDING_ACCOUNT_STATUS_CHANGED"
          : "PAYOUT_PROVIDER_STATUS_CHANGED",
      entity_type: kind === "account" ? "payout_account" : "payment_provider",
      entity_id: id,
      old_values: { status: currentStatus },
      new_values: { status: parsed.data.status, reason: parsed.data.reason },
    });
    return envelope(200, current, "Status updated");
  });
}

function resourcesActive(ctx: MockContext, route: PayoutRouteRow) {
  const account = ctx.store.payout_account.find((item) => item.id === route.payout_account_id);
  if (!account || account.status !== "ACTIVE") return false;
  const accountProvider = ctx.store.payout_provider.find(
    (item) => item.id === account.payment_provider_id
  );
  if (!accountProvider || accountProvider.status !== "ACTIVE") return false;
  if (route.destination_provider_id === null) return true;
  return ctx.store.payout_provider.some(
    (item) => item.id === route.destination_provider_id && item.status === "ACTIVE"
  );
}

function preview(ctx: MockContext, body: unknown): ApiEnvelope<unknown> {
  const schema = z
    .object({
      country_code: z.string().regex(/^[A-Z]{2}$/),
      destination_type: z.enum(DESTINATION_TYPES),
      destination_provider_id: z.number().int().positive().nullable(),
      amount: z.string().regex(/^\d+$/).max(13),
    })
    .strict();
  const parsed = schema.safeParse(body);
  if (!parsed.success)
    return invalid(
      parsed.error.issues.map((issue) => ({
        field: String(issue.path[0] ?? "request"),
        message: "Check this field",
      }))
    );
  if (amountValue(parsed.data.amount) < BigInt(1) || amountValue(parsed.data.amount) > MAX_AMOUNT)
    return invalid([{ field: "amount", message: "Enter a supported whole amount of at least 1" }]);
  if (
    parsed.data.destination_provider_id !== null &&
    !ctx.store.payout_provider.some(
      (provider) =>
        provider.id === parsed.data.destination_provider_id && provider.status === "ACTIVE"
    )
  )
    return envelope(200, { route: null, funding_account: null }, "No route matches");

  const amount = amountValue(parsed.data.amount);
  const match = ctx.store.payout_route
    .filter(
      (route) =>
        route.active &&
        route.country_code === parsed.data.country_code &&
        route.destination_type === parsed.data.destination_type &&
        (route.destination_provider_id === null ||
          route.destination_provider_id === parsed.data.destination_provider_id) &&
        amount >= amountValue(route.min_amount) &&
        amount <= amountValue(route.max_amount) &&
        resourcesActive(ctx, route)
    )
    .sort(
      (a, b) =>
        Number(b.destination_provider_id !== null) - Number(a.destination_provider_id !== null) ||
        a.priority - b.priority ||
        a.id - b.id
    )[0];
  if (!match) return envelope(200, { route: null, funding_account: null }, "No route matches");
  const account = ctx.store.payout_account.find((item) => item.id === match.payout_account_id);
  if (!account) throw new Error(`Missing funding account for payout route ${match.id}`);
  return envelope(
    200,
    { route: routeView(ctx, match), funding_account: routeAccountView(ctx, account) },
    "Route preview"
  );
}

function routeWrite(
  ctx: MockContext,
  raw: unknown,
  editing: boolean,
  id?: number
): ApiEnvelope<unknown> {
  const currentRoute = editing
    ? ctx.store.payout_route.find((route) => route.id === id)
    : undefined;
  if (editing && !currentRoute) return envelope(404);
  const parsed = parseRouteInput(raw, editing);
  if (!parsed.success) return invalid(parsed.errors);
  const value = parsed.value;
  const account = ctx.store.payout_account.find((item) => item.id === value.payout_account_id);
  if (!account)
    return invalid([{ field: "payout_account_id", message: "Choose a funding account" }]);
  const accountProvider = ctx.store.payout_provider.find(
    (item) => item.id === account.payment_provider_id
  );
  if (
    value.active &&
    (account.status !== "ACTIVE" || !accountProvider || accountProvider.status !== "ACTIVE")
  )
    return invalid([{ field: "payout_account_id", message: "Choose an active funding account" }]);
  if (value.destination_provider_id !== null) {
    const destinationProvider = ctx.store.payout_provider.find(
      (item) => item.id === value.destination_provider_id
    );
    if (!destinationProvider)
      return invalid([{ field: "destination_provider_id", message: "Choose a valid provider" }]);
    if (value.active && destinationProvider.status !== "ACTIVE")
      return invalid([{ field: "destination_provider_id", message: "Choose an active provider" }]);
  }

  const key = ctx.request.idempotencyKey;
  if (!key) return invalid([{ field: "idempotency_key", message: "Idempotency-Key is required" }]);
  return idempotent(ctx.store, ctx.userId, key, { path: ctx.request.path, body: raw }, () => {
    if (editing) {
      const current = currentRoute!;
      const currentVersion = ctx.store.payoutRouteVersions.get(current.id) ?? 1;
      const { version, ...routeValue } = value;
      if (version !== String(currentVersion))
        return envelope(
          409,
          { current: routeView(ctx, current) },
          "Changed by someone else. Review the latest route.",
          { errorCode: "STALE_VERSION" }
        );
      const old = {
        country_code: current.country_code,
        destination_type: current.destination_type,
        rail: current.rail,
        destination_provider_id: current.destination_provider_id,
        payout_account_id: current.payout_account_id,
        min_amount: current.min_amount,
        max_amount: current.max_amount,
        priority: current.priority,
        active: current.active,
      };
      Object.assign(current, routeValue);
      ctx.store.payoutRouteVersions.set(current.id, currentVersion + 1);
      writeAudit(ctx.store, {
        user_account_id: ctx.userId,
        action: "PAYOUT_ROUTE_UPDATED",
        entity_type: "payout_route",
        entity_id: current.id,
        old_values: old,
        new_values: routeValue,
      });
      return envelope(200, routeView(ctx, current), "Route updated");
    }

    const created: PayoutRouteRow = {
      id: Math.max(0, ...ctx.store.payout_route.map((route) => route.id)) + 1,
      ...value,
    };
    ctx.store.payout_route.push(created);
    ctx.store.payoutRouteVersions.set(created.id, 1);
    writeAudit(ctx.store, {
      user_account_id: ctx.userId,
      action: "PAYOUT_ROUTE_CREATED",
      entity_type: "payout_route",
      entity_id: created.id,
      new_values: value,
    });
    return envelope(201, routeView(ctx, created), "Route created");
  });
}

export function handlePayoutRouting(ctx: MockContext): ApiEnvelope<unknown> | undefined {
  const { parts, request, store, grants } = ctx;
  if (parts[0] !== "payouts") return undefined;
  const routeList = parts.length === 2 && parts[1] === "routes";
  const routeOptions = parts.length === 3 && parts[1] === "routes" && parts[2] === "options";
  const routePreview = parts.length === 3 && parts[1] === "routes" && parts[2] === "preview";
  const routeDetail = parts.length === 3 && parts[1] === "routes" && !routeOptions && !routePreview;
  const fundingStatus =
    parts.length === 4 && parts[1] === "funding-accounts" && parts[3] === "status";
  const providerStatus = parts.length === 4 && parts[1] === "providers" && parts[3] === "status";
  if (
    !routeList &&
    !routeOptions &&
    !routePreview &&
    !routeDetail &&
    !fundingStatus &&
    !providerStatus
  )
    return undefined;
  if (!hasPermission(grants, P.routeManage)) return envelope(403);

  if (routeList) {
    if (request.method === "GET")
      return envelope(200, {
        items: [...store.payout_route]
          .sort((a, b) => a.id - b.id)
          .map((route) => routeView(ctx, route)),
      });
    if (request.method === "POST") return routeWrite(ctx, request.body, false);
    return envelope(422);
  }
  if (routeOptions)
    return request.method === "GET" ? envelope(200, routeOptionsValue(ctx)) : envelope(422);
  if (routePreview) return request.method === "POST" ? preview(ctx, request.body) : envelope(422);
  if (routeDetail) {
    const id = Number(parts[2]);
    if (!Number.isSafeInteger(id) || id < 1) return envelope(404);
    if (request.method !== "PATCH") return envelope(422);
    return routeWrite(ctx, request.body, true, id);
  }
  const id = Number(parts[2]);
  if (!Number.isSafeInteger(id) || id < 1) return envelope(404);
  if (request.method !== "PATCH") return envelope(422);
  return statusUpdate(ctx, providerStatus ? "provider" : "account", id, request.body);
}

function routeOptionsValue(ctx: MockContext) {
  return routeOptions(ctx);
}
