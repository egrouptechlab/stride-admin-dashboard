"use server";
/**
 * Writes to payout-service's provider tariffs (`/config/provider-tariffs`). Every action needs
 * `backoffice.payout.fee_manage`. Payout reads a tariff's zoneless dates in Nairobi time (its TimeConfig
 * zone), so the East Africa Time typed in the form goes as it is, with seconds added. Input is
 * strict: a field the form doesn't have (an actor, a status) is refused.
 */
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { configApi, type WriteResult } from "@/features/collections/config/api";
import { localDateTime } from "@/features/collections/config/schemas";
import { actionResult, invalidInput, type ActionResult } from "@/lib/api/action-result";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { sessionCan } from "@/lib/auth/session-server";
import { eatToNairobiServiceTime as payoutTime } from "@/lib/time";
import { PAYOUT_TYPES } from "./service/model";
import { TARIFF_OVERLAP_MESSAGE } from "./provider-tariffs";

const PAGE = "/payouts/provider-tariffs";
const REFUSAL = "You can't change payout fees";

const id = z.number().int().positive();
const chosen = (what: string) => z.number(`Choose a ${what}`).int().positive(`Choose a ${what}`);
const optionalEnd = z
  .union([z.literal(""), localDateTime])
  .optional()
  .default("");

/** The end, when there is one, falls after the start. */
const endsAfterStart = (value: { effectiveFrom: string; effectiveTo: string }) =>
  !value.effectiveTo || value.effectiveTo > value.effectiveFrom;
const END_RULE = { message: "The end must be after the start", path: ["effectiveTo"] };

const createInput = z
  .strictObject({
    paymentProviderId: chosen("provider"),
    payoutType: z.enum(PAYOUT_TYPES, "Choose a payout type"),
    chargeTypeId: chosen("charge type"),
    feePlanId: chosen("fee plan"),
    effectiveFrom: localDateTime,
    effectiveTo: optionalEnd,
  })
  .refine(endsAfterStart, END_RULE);

const updateInput = z
  .strictObject({
    id,
    chargeTypeId: chosen("charge type"),
    feePlanId: chosen("fee plan"),
    effectiveFrom: localDateTime,
    effectiveTo: optionalEnd,
  })
  .refine(endsAfterStart, END_RULE);

const deactivateInput = z.strictObject({ id });

/** The reply for what payout-service answered: an overlap in plain words, with its code. */
function reply(result: WriteResult, success: string): ActionResult {
  if (result.ok) {
    revalidatePath(PAGE);
    return actionResult(200, success, result.id ?? undefined);
  }
  const status = result.status ?? 500;
  const suffix = result.code ? ` (${result.code})` : "";
  const message =
    status === 409
      ? `${TARIFF_OVERLAP_MESSAGE}${suffix}`
      : status === 401
        ? "The portal couldn't sign in to Payouts. Check its dashboard key."
        : Object.keys(result.fieldErrors).length
          ? "Check the highlighted fields"
          : result.message;
  return actionResult(status, message, undefined, result.fieldErrors);
}

async function guarded<S extends z.ZodType>(
  schema: S,
  input: unknown,
  run: (value: z.output<S>, api: Awaited<ReturnType<typeof configApi>>) => Promise<ActionResult>
): Promise<ActionResult> {
  if (!(await sessionCan(PERMISSIONS.payoutFeeManage))) return actionResult(403, REFUSAL);
  const parsed = schema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, "Check the highlighted fields");
  try {
    return await run(parsed.data, await configApi("payout"));
  } catch (error) {
    // redirect(), notFound() and request-time bailouts are Next's to handle, not a failed save.
    unstable_rethrow(error);
    return actionResult(500, "Could not save this change. Try again.");
  }
}

export async function createProviderTariffAction(input: unknown): Promise<ActionResult> {
  return guarded(createInput, input, ({ effectiveFrom, effectiveTo, ...rest }, api) =>
    api
      .createProviderTariff({
        ...rest,
        effectiveFrom: payoutTime(effectiveFrom),
        ...(effectiveTo ? { effectiveTo: payoutTime(effectiveTo) } : {}),
      })
      .then((result) => reply(result, "Provider tariff saved"))
  );
}

export async function updateProviderTariffAction(input: unknown): Promise<ActionResult> {
  return guarded(updateInput, input, ({ id, chargeTypeId, feePlanId, ...dates }, api) =>
    api
      .updateProviderTariff(id, {
        chargeTypeId,
        feePlanId,
        effectiveFrom: payoutTime(dates.effectiveFrom),
        effectiveTo: dates.effectiveTo ? payoutTime(dates.effectiveTo) : null,
      })
      .then((result) => reply(result, "Provider tariff saved"))
  );
}

export async function deactivateProviderTariffAction(input: unknown): Promise<ActionResult> {
  return guarded(deactivateInput, input, ({ id }, api) =>
    api.deactivateProviderTariff(id).then((result) => reply(result, "Provider tariff deactivated"))
  );
}
