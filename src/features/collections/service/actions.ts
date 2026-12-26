"use server";
/** Collections lists: read-only views of collection-service's lookup endpoints. */
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { lookupApi, messagesApi, webhooksApi } from "./api";
import {
  type ChargeReportPage,
  type LookupPage,
  type LookupSummary,
  type MessagePage,
  type ServiceError,
  toMessageParams,
  toWebhookParams,
  type WebhookDetail,
  type WebhookPage,
  type WebhookRow,
} from "./model";
import { loadOverview } from "./overview";
import {
  customRangeProblem,
  OVERVIEW_PRESETS,
  type Overview,
  type OverviewPreset,
  type OverviewSelection,
} from "./overview-model";
import { loadChargeReport, loadCounts, loadLookupPage } from "./report";
import {
  chargeReportQuerySchema,
  lookupQuerySchema,
  messageQuerySchema,
  webhookQuerySchema,
} from "./schemas";

type Reply<T> =
  { success: true; data: T } | { success: false; message: string; error?: ServiceError };

async function allowed() {
  const session = await requireSession();
  return hasPermission(session.grants, PERMISSIONS.collectionView);
}

/** One page of the Payment requests or Received payments list. */
export async function loadLookupPageAction(input: unknown): Promise<Reply<LookupPage>> {
  if (!(await allowed())) return { success: false, message: "You can't view collection lookups" };
  const parsed = lookupQuerySchema.safeParse(input);
  if (!parsed.success)
    return { success: false, message: parsed.error.issues[0]?.message ?? "Check the filters" };
  const page = await loadLookupPage(await lookupApi(), parsed.data);
  return page.ok
    ? { success: true, data: page.data }
    : { success: false, message: page.error.message, error: page.error };
}

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** The Collections overview for a preset (today, 3, 7, 30 or 90 days) or a custom range of days. */
export async function loadOverviewAction(input: unknown): Promise<Reply<Overview>> {
  if (!(await allowed())) return { success: false, message: "You can't view collections" };
  const given = (input ?? {}) as { preset?: unknown; fromDay?: unknown; toDay?: unknown };
  if (!OVERVIEW_PRESETS.includes(given.preset as OverviewPreset))
    return { success: false, message: "Choose a period" };
  let selection: OverviewSelection;
  if (given.preset === "custom") {
    if (
      typeof given.fromDay !== "string" ||
      typeof given.toDay !== "string" ||
      !DAY_PATTERN.test(given.fromDay) ||
      !DAY_PATTERN.test(given.toDay)
    )
      return { success: false, message: "Choose a start and an end day" };
    const range = { fromDay: given.fromDay, toDay: given.toDay };
    const problem = customRangeProblem(range);
    if (problem) return { success: false, message: problem };
    selection = { preset: "custom", ...range };
  } else selection = { preset: given.preset as Exclude<OverviewPreset, "custom"> };
  try {
    return { success: true, data: await loadOverview(await lookupApi(), selection) };
  } catch {
    return { success: false, message: "Could not load the overview. Try again." };
  }
}

/** Exact counts per outcome for a list's filters (its status filter aside), for the cards. */
export async function loadListCountsAction(input: unknown): Promise<Reply<LookupSummary>> {
  if (!(await allowed())) return { success: false, message: "You can't view collection lookups" };
  const parsed = lookupQuerySchema.safeParse(input);
  if (!parsed.success)
    return { success: false, message: parsed.error.issues[0]?.message ?? "Check the filters" };
  const counts = await loadCounts(await lookupApi(), parsed.data);
  return counts.ok
    ? { success: true, data: counts.data }
    : { success: false, message: counts.error.message, error: counts.error };
}

/** One page of the service-charge report, with its per-currency totals. */
export async function loadChargeReportAction(input: unknown): Promise<Reply<ChargeReportPage>> {
  if (!(await allowed())) return { success: false, message: "You can't view collection reports" };
  const parsed = chargeReportQuerySchema.safeParse(input);
  if (!parsed.success)
    return { success: false, message: parsed.error.issues[0]?.message ?? "Check the filters" };
  const page = await loadChargeReport(await lookupApi(), parsed.data);
  return page.ok
    ? { success: true, data: page.data }
    : { success: false, message: page.error.message, error: page.error };
}

/** One page of raw paybill messages (COL-03). */
export async function loadMessagesPageAction(input: unknown): Promise<Reply<MessagePage>> {
  if (!(await allowed())) return { success: false, message: "You can't view paybill messages" };
  const parsed = messageQuerySchema.safeParse(input);
  if (!parsed.success)
    return { success: false, message: parsed.error.issues[0]?.message ?? "Check the filters" };
  const page = await (await messagesApi()).messages(toMessageParams(parsed.data));
  return page.ok
    ? { success: true, data: page.data }
    : { success: false, message: page.error.message, error: page.error };
}

/** One page of merchant webhook deliveries (COL-05). */
export async function loadWebhooksPageAction(input: unknown): Promise<Reply<WebhookPage>> {
  if (!(await allowed())) return { success: false, message: "You can't view webhooks" };
  const parsed = webhookQuerySchema.safeParse(input);
  if (!parsed.success)
    return { success: false, message: parsed.error.issues[0]?.message ?? "Check the filters" };
  const page = await (await webhooksApi()).webhooks(toWebhookParams(parsed.data));
  return page.ok
    ? { success: true, data: page.data }
    : { success: false, message: page.error.message, error: page.error };
}

/** One webhook: its row, payload and every delivery attempt. */
export async function loadWebhookAction(id: number): Promise<Reply<WebhookDetail>> {
  if (!(await allowed())) return { success: false, message: "You can't view webhooks" };
  const detail = await (await webhooksApi()).webhook(id);
  return detail.ok
    ? { success: true, data: detail.data }
    : { success: false, message: detail.error.message, error: detail.error };
}

/** Requeues a FAILED or DEAD webhook; fails with a 409 if it's no longer in that state. */
export async function resendWebhookAction(id: number): Promise<Reply<WebhookRow>> {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.webhookResend))
    return { success: false, message: "You can't resend webhooks" };
  const result = await (await webhooksApi()).resendWebhook(id);
  return result.ok
    ? { success: true, data: result.data }
    : { success: false, message: result.error.message, error: result.error };
}
