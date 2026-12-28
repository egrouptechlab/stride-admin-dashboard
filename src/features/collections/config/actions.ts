"use server";
/**
 * Writes to a service's dashboard configuration (`/config/**`): collection-service's, or
 * payout-service's when the input says `service: "payout"` (the screens send it from
 * ConfigServiceProvider). Every action checks its permission first: merchant settings, services
 * and webhooks need `backoffice.merchant.edit`; charge types, fee plans, bands and service charges
 * `backoffice.fee.manage` (`backoffice.payout.fee_manage` for payouts); paybills, links, countries and
 * currencies `backoffice.provider.manage`. Amounts are whole units, refused rather than rounded.
 */
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import type { z } from "zod";
import { actionResult, invalidInput, type ActionResult } from "@/lib/api/action-result";
import { PERMISSIONS, type PermissionCode } from "@/lib/auth/catalog";
import { sessionCan } from "@/lib/auth/session-server";
import { parseWholeAmount } from "@/lib/money";
import { eatToNairobiServiceTime, eatToServiceTime } from "@/lib/time";
import { configApi, type ConfigApi, type WriteResult } from "./api";
import { CONFIG_BASE, merchantHref, SERVICE_LABEL, type ConfigService } from "./model";
import {
  chargeAssignInput,
  chargeTypeCreateInput,
  chargeTypeUpdateInput,
  countryToggleInput,
  currencyToggleInput,
  feePlanCreateInput,
  feePlanUpdateInput,
  linkCreateInput,
  linkStatusInput,
  merchantSettingsInput,
  paybillCreateInput,
  paybillUpdateInput,
  serviceCreateInput,
  serviceUpdateInput,
  tierDeleteInput,
  tierInput,
  webhookCreateInput,
  webhookUpdateInput,
} from "./schemas";

const P = PERMISSIONS;

/** What an action works with once its permission and input have passed. */
interface Target {
  service: ConfigService;
  api: ConfigApi;
  /** The service's section, e.g. "/payouts". */
  base: string;
  merchantHref: (id: number) => string;
  reply: (result: WriteResult, success: string) => ActionResult;
}

/** The service an input names; collection-service when it names none. */
function serviceOf(input: unknown): ConfigService {
  return (input as { service?: unknown } | null)?.service === "payout" ? "payout" : "collection";
}

/** Fee permissions differ per service; the rest are shared. */
function permissionFor(permission: PermissionCode, service: ConfigService): PermissionCode {
  return service === "payout" && permission === P.feeManage ? P.payoutFeeManage : permission;
}

/** The action's reply for what the service answered; its field errors land on the form's fields. */
function reply(service: ConfigService, result: WriteResult, success: string): ActionResult {
  if (result.ok) return actionResult(200, success, result.id ?? undefined);
  const code = result.status ?? 500;
  // The service's 401 means the portal's dashboard key is wrong, not that the user may not act.
  const message =
    code === 401
      ? `The portal couldn't sign in to ${SERVICE_LABEL[service]}. Check its dashboard key.`
      : Object.keys(result.fieldErrors).length
        ? "Check the highlighted fields"
        : result.message;
  return actionResult(code, message, undefined, result.fieldErrors);
}

/**
 * Permission, then the input; `run` only sees parsed input and the service it goes to. `only`
 * names the services that have this setting (payout-service has no paybills, and its merchant
 * services are read-only).
 */
async function guarded<S extends z.ZodType>(
  permission: PermissionCode,
  refusal: string,
  schema: S,
  input: unknown,
  run: (value: z.output<S>, target: Target) => Promise<ActionResult>,
  only: readonly ConfigService[] = ["collection", "payout"]
): Promise<ActionResult> {
  const service = serviceOf(input);
  if (!only.includes(service))
    return actionResult(400, `${SERVICE_LABEL[service]} has no such setting`);
  if (!(await sessionCan(permissionFor(permission, service)))) return actionResult(403, refusal);
  const parsed = schema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the highlighted fields");
  try {
    return await run(parsed.data, {
      service,
      api: await configApi(service),
      base: CONFIG_BASE[service],
      merchantHref: (id) => merchantHref(id, service),
      reply: (result, success) => reply(service, result, success),
    });
  } catch (error) {
    // redirect(), notFound() and request-time bailouts are Next's to handle, not a failed save.
    unstable_rethrow(error);
    return actionResult(500, "Could not save this change. Try again.");
  }
}

/**
 * Typed amounts as whole-unit strings, or the fields that aren't whole amounts. `optional` fields
 * may be blank (no upper limit); the result holds `null` for them.
 */
function amounts<K extends string>(
  values: Record<K, string>,
  optional: readonly K[] = []
): { ok: true; values: Record<K, string | null> } | { ok: false; result: ActionResult } {
  const out = {} as Record<K, string | null>;
  const errors: Record<string, string> = {};
  for (const key of Object.keys(values) as K[]) {
    const typed = values[key].trim();
    if (!typed && optional.includes(key)) {
      out[key] = null;
      continue;
    }
    const whole = typed ? parseWholeAmount(typed) : null;
    if (whole === null) errors[key] = typed ? "Whole amounts only, e.g. 1,500" : "Required";
    else if (whole.length > 15) errors[key] = "Too large";
    else out[key] = whole;
  }
  return Object.keys(errors).length
    ? { ok: false, result: actionResult(422, "Check the highlighted fields", undefined, errors) }
    : { ok: true, values: out };
}

// ── Merchants ────────────────────────────────────────────────────────────────────────────

/** Pages that show a plan or its bands: the plan, the plan list, the bands report and charges. */
function pricingChanged(base: string) {
  revalidatePath(`${base}/fee-plans`, "layout");
  revalidatePath(`${base}/fee-bands`);
  revalidatePath(`${base}/service-charges`);
}

export async function saveMerchantSettingsAction(input: unknown): Promise<ActionResult> {
  return guarded(
    P.merchantEdit,
    "You can't change merchant settings",
    merchantSettingsInput,
    input,
    async ({ merchantId, system, ...body }, t) => {
      // Only payout-service has a system merchant.
      const result = await t.api.updateMerchantSettings(
        merchantId,
        t.service === "payout" && system !== undefined ? { ...body, system } : body
      );
      if (result.ok) revalidatePath(t.merchantHref(merchantId));
      return t.reply(result, "Merchant settings saved");
    }
  );
}

export async function createServiceAction(input: unknown): Promise<ActionResult> {
  return guarded(
    P.merchantEdit,
    "You can't add services",
    serviceCreateInput,
    input,
    async ({ merchantId, minAmount, maxAmount, ...rest }, t) => {
      const limits = amounts({ minAmount, maxAmount });
      if (!limits.ok) return limits.result;
      const result = await t.api.createService(merchantId, {
        ...rest,
        minAmount: limits.values.minAmount!,
        maxAmount: limits.values.maxAmount!,
      });
      if (result.ok) revalidatePath(t.merchantHref(merchantId));
      return t.reply(result, `Service ${rest.serviceCode} added`);
    },
    ["collection"]
  );
}

export async function updateServiceAction(input: unknown): Promise<ActionResult> {
  return guarded(
    P.merchantEdit,
    "You can't change services",
    serviceUpdateInput,
    input,
    async ({ merchantId, serviceId, minAmount, maxAmount, ...rest }, t) => {
      const limits = amounts({ minAmount, maxAmount });
      if (!limits.ok) return limits.result;
      const result = await t.api.updateService(merchantId, serviceId, {
        ...rest,
        minAmount: limits.values.minAmount!,
        maxAmount: limits.values.maxAmount!,
      });
      if (result.ok) revalidatePath(t.merchantHref(merchantId));
      return t.reply(result, "Service saved");
    },
    ["collection"]
  );
}

export async function assignChargeAction(input: unknown): Promise<ActionResult> {
  return guarded(
    P.feeManage,
    "You can't assign service charges",
    chargeAssignInput,
    input,
    async ({ merchantId, serviceId, effectiveFrom, effectiveTo, ...rest }, t) => {
      // collection-service keeps these in UTC (JVM zone and Clock are UTC); payout-service reads
      // its API LocalDateTime fields in Africa/Nairobi (TimeConfig), so EAT goes unconverted.
      const toService = t.service === "payout" ? eatToNairobiServiceTime : eatToServiceTime;
      const result = await t.api.assignCharge(serviceId, {
        ...rest,
        effectiveFrom: toService(effectiveFrom),
        effectiveTo: effectiveTo ? toService(effectiveTo) : null,
      });
      if (result.ok) {
        revalidatePath(t.merchantHref(merchantId));
        revalidatePath(`${t.base}/service-charges`);
      }
      return t.reply(result, "Charge assigned");
    }
  );
}

export async function linkPaybillAction(input: unknown): Promise<ActionResult> {
  return guarded(
    P.providerManage,
    "You can't link paybills",
    linkCreateInput,
    input,
    async ({ merchantId, collectionAccountId }, t) => {
      const result = await t.api.linkPaybill(merchantId, collectionAccountId);
      if (result.ok) revalidatePath(t.merchantHref(merchantId));
      return t.reply(result, "Paybill linked");
    },
    ["collection"]
  );
}

export async function setLinkStatusAction(input: unknown): Promise<ActionResult> {
  return guarded(
    P.providerManage,
    "You can't change paybill links",
    linkStatusInput,
    input,
    async ({ merchantId, linkId, ...body }, t) => {
      const result = await t.api.setLinkStatus(merchantId, linkId, body);
      if (result.ok) revalidatePath(t.merchantHref(merchantId));
      return t.reply(result, body.status === "ACTIVE" ? "Link switched on" : "Link switched off");
    },
    ["collection"]
  );
}

export async function createWebhookAction(input: unknown): Promise<ActionResult> {
  return guarded(
    P.merchantEdit,
    "You can't add webhook endpoints",
    webhookCreateInput,
    input,
    async ({ merchantId, ...body }, t) => {
      const result = await t.api.createWebhook(merchantId, body);
      if (result.ok) revalidatePath(t.merchantHref(merchantId));
      return t.reply(result, "Webhook endpoint added");
    }
  );
}

export async function updateWebhookAction(input: unknown): Promise<ActionResult> {
  return guarded(
    P.merchantEdit,
    "You can't change webhook endpoints",
    webhookUpdateInput,
    input,
    async ({ merchantId, endpointId, ...body }, t) => {
      const result = await t.api.updateWebhook(merchantId, endpointId, body);
      if (result.ok) revalidatePath(t.merchantHref(merchantId));
      return t.reply(result, "Webhook endpoint saved");
    }
  );
}

// ── Charge types, fee plans and bands ────────────────────────────────────────────────────

const providerCategoryRefusal = actionResult(422, "Check the highlighted fields", undefined, {
  category: "Provider fees are set on Payout only",
});

/** The provider fee category exists on payout-service only. */
function providerOnCollection(category: string, service: ConfigService): boolean {
  return category === "PROVIDER" && service !== "payout";
}

export async function createChargeTypeAction(input: unknown): Promise<ActionResult> {
  return guarded(
    P.feeManage,
    "You can't add charge types",
    chargeTypeCreateInput,
    input,
    async (body, t) => {
      if (providerOnCollection(body.category, t.service)) return providerCategoryRefusal;
      const result = await t.api.createChargeType(body);
      if (result.ok) revalidatePath(`${t.base}/charge-types`);
      return t.reply(result, `Charge type ${body.code} added`);
    }
  );
}

export async function updateChargeTypeAction(input: unknown): Promise<ActionResult> {
  return guarded(
    P.feeManage,
    "You can't change charge types",
    chargeTypeUpdateInput,
    input,
    async ({ id, ...body }, t) => {
      if (providerOnCollection(body.category, t.service)) return providerCategoryRefusal;
      const result = await t.api.updateChargeType(id, body);
      if (result.ok) revalidatePath(`${t.base}/charge-types`);
      return t.reply(result, "Charge type saved");
    }
  );
}

export async function createFeePlanAction(input: unknown): Promise<ActionResult> {
  return guarded(
    P.feeManage,
    "You can't create fee plans",
    feePlanCreateInput,
    input,
    async (body, t) => {
      const result = await t.api.createFeePlan(body);
      if (result.ok) pricingChanged(t.base);
      return t.reply(result, `Fee plan ${body.code} created`);
    }
  );
}

export async function updateFeePlanAction(input: unknown): Promise<ActionResult> {
  return guarded(
    P.feeManage,
    "You can't change fee plans",
    feePlanUpdateInput,
    input,
    async ({ id, ...body }, t) => {
      const result = await t.api.updateFeePlan(id, body);
      if (result.ok) pricingChanged(t.base);
      return t.reply(result, "Fee plan saved");
    }
  );
}

export async function saveTierAction(input: unknown): Promise<ActionResult> {
  return guarded(
    P.feeManage,
    "You can't change fee bands",
    tierInput,
    input,
    async ({ feePlanId, tierId, feeType, feePercent, ...typed }, t) => {
      const money = amounts(typed, ["maxAmount", "maxFee"]);
      if (!money.ok) return money.result;
      const result = await t.api.saveTier(feePlanId, tierId, {
        feeType,
        feePercent,
        ...money.values,
      });
      if (result.ok) pricingChanged(t.base);
      return t.reply(result, tierId === undefined ? "Band added" : "Band saved");
    }
  );
}

export async function deleteTierAction(input: unknown): Promise<ActionResult> {
  return guarded(
    P.feeManage,
    "You can't remove fee bands",
    tierDeleteInput,
    input,
    async ({ feePlanId, tierId }, t) => {
      const result = await t.api.deleteTier(feePlanId, tierId);
      if (result.ok) pricingChanged(t.base);
      return t.reply(result, "Band removed");
    }
  );
}

// ── Paybills, countries and currencies ───────────────────────────────────────────────────

export async function createPaybillAction(input: unknown): Promise<ActionResult> {
  return guarded(
    P.providerManage,
    "You can't register paybills",
    paybillCreateInput,
    input,
    async (body, t) => {
      const result = await t.api.createPaybill(body);
      if (result.ok) revalidatePath(`${t.base}/paybills`);
      return t.reply(result, `Paybill ${body.shortcode} registered`);
    },
    ["collection"]
  );
}

export async function updatePaybillAction(input: unknown): Promise<ActionResult> {
  return guarded(
    P.providerManage,
    "You can't change paybills",
    paybillUpdateInput,
    input,
    async ({ id, ...body }, t) => {
      const result = await t.api.updatePaybill(id, body);
      if (result.ok) revalidatePath(`${t.base}/paybills`);
      return t.reply(result, "Paybill saved");
    },
    ["collection"]
  );
}

export async function setCountryEnabledAction(input: unknown): Promise<ActionResult> {
  return guarded(
    P.providerManage,
    "You can't change countries",
    countryToggleInput,
    input,
    async ({ id, enabled }, t) => {
      const result = await t.api.setCountryEnabled(id, enabled);
      if (result.ok) revalidatePath(`${t.base}/configuration`);
      return t.reply(result, enabled ? "Country enabled" : "Country disabled");
    }
  );
}

export async function setCurrencyDeletedAction(input: unknown): Promise<ActionResult> {
  return guarded(
    P.providerManage,
    "You can't change currencies",
    currencyToggleInput,
    input,
    async ({ id, deleted }, t) => {
      const result = await t.api.setCurrencyDeleted(id, deleted);
      if (result.ok) revalidatePath(`${t.base}/configuration`);
      return t.reply(result, deleted ? "Currency taken out of use" : "Currency back in use");
    }
  );
}
