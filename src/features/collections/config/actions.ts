"use server";
/**
 * Writes to collection-service's dashboard configuration (`/config/**`). Every action checks its
 * permission first: merchant settings, services and webhooks need `psp.merchant.edit`; charge
 * types, fee plans, bands and service charges `psp.fee.manage`; paybills, links, countries and
 * currencies `psp.provider.manage`. Amounts are whole units, refused rather than rounded.
 */
import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { actionResult, invalidInput, type ActionResult } from "@/lib/api/action-result";
import { PERMISSIONS, type PermissionCode } from "@/lib/auth/catalog";
import { sessionCan } from "@/lib/auth/session-server";
import { parseWholeAmount } from "@/lib/money";
import { configApi, type WriteResult } from "./api";
import { merchantHref } from "./model";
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

/** The action's reply for what the service answered; its field errors land on the form's fields. */
function reply(result: WriteResult, success: string): ActionResult {
  if (result.ok) return actionResult(200, success, result.id ?? undefined);
  const code = result.status ?? 500;
  // The service's 401 means the portal's dashboard key is wrong, not that the user may not act.
  const message =
    code === 401
      ? "The portal couldn't sign in to collection-service. Check its dashboard key."
      : Object.keys(result.fieldErrors).length
        ? "Check the highlighted fields"
        : result.message;
  return actionResult(code, message, undefined, result.fieldErrors);
}

/** Permission, then the input; `run` only sees parsed input. */
async function guarded<S extends z.ZodType>(
  permission: PermissionCode,
  refusal: string,
  schema: S,
  input: unknown,
  run: (value: z.output<S>) => Promise<ActionResult>
): Promise<ActionResult> {
  if (!(await sessionCan(permission))) return actionResult(403, refusal);
  const parsed = schema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the highlighted fields");
  try {
    return await run(parsed.data);
  } catch {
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

/** `2026-12-01T09:30` in East Africa Time (UTC+3, no daylight saving) as the service's UTC time. */
function eatToServiceTime(local: string): string {
  const instant = new Date(Date.parse(`${local}:00+03:00`));
  return instant.toISOString().slice(0, 19);
}

// ── Merchants ────────────────────────────────────────────────────────────────────────────

/** Pages that show a plan or its bands: the plan, the plan list, the bands report and charges. */
function pricingChanged() {
  revalidatePath("/collections/fee-plans", "layout");
  revalidatePath("/collections/fee-bands");
  revalidatePath("/collections/service-charges");
}

export async function saveMerchantSettingsAction(input: unknown): Promise<ActionResult> {
  return guarded(
    P.merchantEdit,
    "You can't change merchant settings",
    merchantSettingsInput,
    input,
    async ({ merchantId, ...body }) => {
      const result = await (await configApi()).updateMerchantSettings(merchantId, body);
      if (result.ok) revalidatePath(merchantHref(merchantId));
      return reply(result, "Merchant settings saved");
    }
  );
}

export async function createServiceAction(input: unknown): Promise<ActionResult> {
  return guarded(
    P.merchantEdit,
    "You can't add services",
    serviceCreateInput,
    input,
    async ({ merchantId, minAmount, maxAmount, ...rest }) => {
      const limits = amounts({ minAmount, maxAmount });
      if (!limits.ok) return limits.result;
      const result = await (
        await configApi()
      ).createService(merchantId, {
        ...rest,
        minAmount: limits.values.minAmount!,
        maxAmount: limits.values.maxAmount!,
      });
      if (result.ok) revalidatePath(merchantHref(merchantId));
      return reply(result, `Service ${rest.serviceCode} added`);
    }
  );
}

export async function updateServiceAction(input: unknown): Promise<ActionResult> {
  return guarded(
    P.merchantEdit,
    "You can't change services",
    serviceUpdateInput,
    input,
    async ({ merchantId, serviceId, minAmount, maxAmount, ...rest }) => {
      const limits = amounts({ minAmount, maxAmount });
      if (!limits.ok) return limits.result;
      const result = await (
        await configApi()
      ).updateService(merchantId, serviceId, {
        ...rest,
        minAmount: limits.values.minAmount!,
        maxAmount: limits.values.maxAmount!,
      });
      if (result.ok) revalidatePath(merchantHref(merchantId));
      return reply(result, "Service saved");
    }
  );
}

export async function assignChargeAction(input: unknown): Promise<ActionResult> {
  return guarded(
    P.feeManage,
    "You can't assign service charges",
    chargeAssignInput,
    input,
    async ({ merchantId, serviceId, effectiveFrom, effectiveTo, ...rest }) => {
      const result = await (
        await configApi()
      ).assignCharge(serviceId, {
        ...rest,
        effectiveFrom: eatToServiceTime(effectiveFrom),
        effectiveTo: effectiveTo ? eatToServiceTime(effectiveTo) : null,
      });
      if (result.ok) {
        revalidatePath(merchantHref(merchantId));
        revalidatePath("/collections/service-charges");
      }
      return reply(result, "Charge assigned");
    }
  );
}

export async function linkPaybillAction(input: unknown): Promise<ActionResult> {
  return guarded(
    P.providerManage,
    "You can't link paybills",
    linkCreateInput,
    input,
    async ({ merchantId, collectionAccountId }) => {
      const result = await (await configApi()).linkPaybill(merchantId, collectionAccountId);
      if (result.ok) revalidatePath(merchantHref(merchantId));
      return reply(result, "Paybill linked");
    }
  );
}

export async function setLinkStatusAction(input: unknown): Promise<ActionResult> {
  return guarded(
    P.providerManage,
    "You can't change paybill links",
    linkStatusInput,
    input,
    async ({ merchantId, linkId, ...body }) => {
      const result = await (await configApi()).setLinkStatus(merchantId, linkId, body);
      if (result.ok) revalidatePath(merchantHref(merchantId));
      return reply(result, body.status === "ACTIVE" ? "Link switched on" : "Link switched off");
    }
  );
}

export async function createWebhookAction(input: unknown): Promise<ActionResult> {
  return guarded(
    P.merchantEdit,
    "You can't add webhook endpoints",
    webhookCreateInput,
    input,
    async ({ merchantId, ...body }) => {
      const result = await (await configApi()).createWebhook(merchantId, body);
      if (result.ok) revalidatePath(merchantHref(merchantId));
      return reply(result, "Webhook endpoint added");
    }
  );
}

export async function updateWebhookAction(input: unknown): Promise<ActionResult> {
  return guarded(
    P.merchantEdit,
    "You can't change webhook endpoints",
    webhookUpdateInput,
    input,
    async ({ merchantId, endpointId, ...body }) => {
      const result = await (await configApi()).updateWebhook(merchantId, endpointId, body);
      if (result.ok) revalidatePath(merchantHref(merchantId));
      return reply(result, "Webhook endpoint saved");
    }
  );
}

// ── Charge types, fee plans and bands ────────────────────────────────────────────────────

export async function createChargeTypeAction(input: unknown): Promise<ActionResult> {
  return guarded(
    P.feeManage,
    "You can't add charge types",
    chargeTypeCreateInput,
    input,
    async (body) => {
      const result = await (await configApi()).createChargeType(body);
      if (result.ok) revalidatePath("/collections/charge-types");
      return reply(result, `Charge type ${body.code} added`);
    }
  );
}

export async function updateChargeTypeAction(input: unknown): Promise<ActionResult> {
  return guarded(
    P.feeManage,
    "You can't change charge types",
    chargeTypeUpdateInput,
    input,
    async ({ id, ...body }) => {
      const result = await (await configApi()).updateChargeType(id, body);
      if (result.ok) revalidatePath("/collections/charge-types");
      return reply(result, "Charge type saved");
    }
  );
}

export async function createFeePlanAction(input: unknown): Promise<ActionResult> {
  return guarded(
    P.feeManage,
    "You can't create fee plans",
    feePlanCreateInput,
    input,
    async (body) => {
      const result = await (await configApi()).createFeePlan(body);
      if (result.ok) pricingChanged();
      return reply(result, `Fee plan ${body.code} created`);
    }
  );
}

export async function updateFeePlanAction(input: unknown): Promise<ActionResult> {
  return guarded(
    P.feeManage,
    "You can't change fee plans",
    feePlanUpdateInput,
    input,
    async ({ id, ...body }) => {
      const result = await (await configApi()).updateFeePlan(id, body);
      if (result.ok) pricingChanged();
      return reply(result, "Fee plan saved");
    }
  );
}

export async function saveTierAction(input: unknown): Promise<ActionResult> {
  return guarded(
    P.feeManage,
    "You can't change fee bands",
    tierInput,
    input,
    async ({ feePlanId, tierId, feeType, feePercent, ...typed }) => {
      const money = amounts(typed, ["maxAmount", "maxFee"]);
      if (!money.ok) return money.result;
      const result = await (
        await configApi()
      ).saveTier(feePlanId, tierId, { feeType, feePercent, ...money.values });
      if (result.ok) pricingChanged();
      return reply(result, tierId === undefined ? "Band added" : "Band saved");
    }
  );
}

export async function deleteTierAction(input: unknown): Promise<ActionResult> {
  return guarded(
    P.feeManage,
    "You can't remove fee bands",
    tierDeleteInput,
    input,
    async ({ feePlanId, tierId }) => {
      const result = await (await configApi()).deleteTier(feePlanId, tierId);
      if (result.ok) pricingChanged();
      return reply(result, "Band removed");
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
    async (body) => {
      const result = await (await configApi()).createPaybill(body);
      if (result.ok) revalidatePath("/collections/paybills");
      return reply(result, `Paybill ${body.shortcode} registered`);
    }
  );
}

export async function updatePaybillAction(input: unknown): Promise<ActionResult> {
  return guarded(
    P.providerManage,
    "You can't change paybills",
    paybillUpdateInput,
    input,
    async ({ id, ...body }) => {
      const result = await (await configApi()).updatePaybill(id, body);
      if (result.ok) revalidatePath("/collections/paybills");
      return reply(result, "Paybill saved");
    }
  );
}

export async function setCountryEnabledAction(input: unknown): Promise<ActionResult> {
  return guarded(
    P.providerManage,
    "You can't change countries",
    countryToggleInput,
    input,
    async ({ id, enabled }) => {
      const result = await (await configApi()).setCountryEnabled(id, enabled);
      if (result.ok) revalidatePath("/collections/configuration");
      return reply(result, enabled ? "Country enabled" : "Country disabled");
    }
  );
}

export async function setCurrencyDeletedAction(input: unknown): Promise<ActionResult> {
  return guarded(
    P.providerManage,
    "You can't change currencies",
    currencyToggleInput,
    input,
    async ({ id, deleted }) => {
      const result = await (await configApi()).setCurrencyDeleted(id, deleted);
      if (result.ok) revalidatePath("/collections/configuration");
      return reply(result, deleted ? "Currency taken out of use" : "Currency back in use");
    }
  );
}
