"use server";
/**
 * Beneficiary reads and writes (PAY-06). The page and every write check permissions on the server;
 * the BFF checks again and remains authoritative for destination existence and settlement rules.
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { apiActionResult, invalidInput } from "@/lib/api/action-result";
import { withSessionApi } from "@/lib/api/session-api";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { beneficiaryProblems, DESTINATION_TYPES } from "./beneficiaries";
import { createPayoutsApi, mapBeneficiaryResponse } from "./api";
import type {
  BeneficiaryCreateBody,
  BeneficiaryDetail,
  BeneficiaryPage,
  BeneficiaryQuery,
  BeneficiarySummary,
} from "./model";

export interface BeneficiaryActionResult<T = unknown> {
  resultCode: number;
  success: boolean;
  message: string;
  data: T | null;
  fieldErrors?: Record<string, string>;
}

const noAccess = (message: string): BeneficiaryActionResult<never> => ({
  resultCode: 403,
  success: false,
  message,
  data: null,
});

async function permitted(permission: string) {
  const session = await requireSession();
  return hasPermission(session.grants, permission);
}

const listQuery = z
  .object({
    page: z.number().int().min(1).optional(),
    pageSize: z.number().int().min(1).max(100).optional(),
    sort: z
      .object({
        by: z.enum(["displayName", "createdAt", "updatedAt"]),
        order: z.enum(["asc", "desc"]),
      })
      .optional(),
    search: z.string().max(120).optional(),
    merchantId: z.number().int().positive().optional(),
    destinationType: z.enum(["", ...DESTINATION_TYPES]).optional(),
    verificationStatus: z
      .enum(["", "UNVERIFIED", "VERIFIED", "NAME_MISMATCH", "FAILED"])
      .optional(),
    status: z.enum(["", "ACTIVE", "DISABLED"]).optional(),
  })
  .strict();

export async function loadBeneficiariesPageAction(query: BeneficiaryQuery): Promise<{
  success: boolean;
  message: string;
  data: BeneficiaryPage | null;
}> {
  if (!(await permitted(PERMISSIONS.payoutView)))
    return { success: false, message: "You can't view payouts", data: null };
  const parsed = listQuery.safeParse(query);
  if (!parsed.success) return { success: false, message: "Check the filters", data: null };
  try {
    const data = await (await withSessionApi(createPayoutsApi)).beneficiaries(parsed.data);
    return { success: true, message: "OK", data };
  } catch {
    return {
      success: false,
      message: "Could not load beneficiaries. Try again.",
      data: null,
    };
  }
}

export async function loadBeneficiaryAction(publicId: string): Promise<{
  success: boolean;
  message: string;
  data: BeneficiaryDetail | null;
}> {
  if (!(await permitted(PERMISSIONS.payoutView)))
    return { success: false, message: "You can't view payouts", data: null };
  if (!/^[0-9a-f-]{8,40}$/i.test(publicId))
    return { success: true, message: "Not found", data: null };
  try {
    const data = await (await withSessionApi(createPayoutsApi)).beneficiary(publicId);
    return { success: true, message: data ? "OK" : "Not found", data };
  } catch {
    return {
      success: false,
      message: "Could not load the beneficiary. Try again.",
      data: null,
    };
  }
}

const addInput = z
  .object({
    merchantId: z.number().int().positive(),
    countryCode: z.string().regex(/^[A-Z]{2}$/),
    destinationType: z.enum(DESTINATION_TYPES),
    displayName: z.string().max(120),
    phoneNumber: z.string().max(40),
    mobileProvider: z.string().max(30),
    bankCode: z.string().max(11),
    accountNumber: z.string().max(40),
    businessShortcode: z.string().max(20),
    businessAccountRef: z.string().max(40),
    idempotencyKey: z.string().min(8),
  })
  .strict()
  .superRefine((value, context) => {
    const problems = beneficiaryProblems(value);
    for (const [field, message] of Object.entries(problems))
      context.addIssue({ code: "custom", path: [field], message });
  });

const beneficiaryFields = {
  country_code: "countryCode",
  destination_type: "destinationType",
  display_name: "displayName",
  phone_number: "phoneNumber",
  mobile_provider: "mobileProvider",
  bank_code: "bankCode",
  account_number: "accountNumber",
  business_shortcode: "businessShortcode",
  business_account_ref: "businessAccountRef",
};

function actionReply<T>(
  reply: {
    resultCode: number;
    message: string;
    success: boolean;
    data?: unknown;
    errorCode?: string | null;
    errors?: { field: string; message?: string | null }[] | null;
  },
  data: T | null,
  fields: Record<string, string> = {}
): BeneficiaryActionResult<T> {
  const result = apiActionResult(reply, fields);
  return {
    resultCode: result.resultCode,
    success: result.success,
    message: reply.errorCode === "DUPLICATE" ? `${result.message} (DUPLICATE)` : result.message,
    data,
    ...(result.fieldErrors ? { fieldErrors: result.fieldErrors } : {}),
  };
}

function duplicateData(reply: { errorCode?: string | null; data?: unknown }) {
  if (reply.errorCode !== "DUPLICATE" || !reply.data || typeof reply.data !== "object") return null;
  const parsed = z
    .object({
      existing: z.object({ public_id: z.string(), display_name: z.string() }),
    })
    .safeParse(reply.data);
  if (!parsed.success) return null;
  return {
    existing: {
      publicId: parsed.data.existing.public_id,
      displayName: parsed.data.existing.display_name,
    },
  };
}

export async function addBeneficiaryAction(
  input: unknown
): Promise<BeneficiaryActionResult<BeneficiarySummary | ReturnType<typeof duplicateData>>> {
  if (!(await permitted(PERMISSIONS.beneficiaryManage)))
    return noAccess("Only a payout operator can manage beneficiaries");
  const parsed = addInput.safeParse(input);
  if (!parsed.success) {
    const result = invalidInput(parsed.error, "Check the beneficiary details");
    return { ...result, data: null };
  }
  const value = parsed.data;
  const body: BeneficiaryCreateBody = {
    merchant_id: value.merchantId,
    country_code: value.countryCode,
    destination_type: value.destinationType,
    display_name: value.displayName.trim(),
  };
  if (value.destinationType === "MOBILE_MONEY" || value.destinationType === "PESALINK_PHONE")
    body.phone_number = value.phoneNumber.trim();
  if (value.destinationType === "MOBILE_MONEY") body.mobile_provider = value.mobileProvider.trim();
  if (value.destinationType === "BANK_ACCOUNT") {
    body.bank_code = value.bankCode.trim();
    body.account_number = value.accountNumber.trim();
  }
  if (value.destinationType === "TILL" || value.destinationType === "PAYBILL")
    body.business_shortcode = value.businessShortcode.trim();
  if (value.destinationType === "PAYBILL")
    body.business_account_ref = value.businessAccountRef.trim();
  try {
    const reply = await (
      await withSessionApi(createPayoutsApi)
    ).addBeneficiary(body, value.idempotencyKey);
    const data = reply.success ? mapBeneficiaryResponse(reply.data) : duplicateData(reply);
    if (reply.success) revalidateBeneficiaries();
    return actionReply(reply, data, beneficiaryFields);
  } catch {
    return {
      resultCode: 500,
      success: false,
      message: "Could not add the beneficiary. Try again.",
      data: null,
    };
  }
}

const nameEnquiryInput = z
  .object({
    publicId: z.string().regex(/^[0-9a-f-]{8,40}$/i),
    updatedAt: z.string().min(1),
    idempotencyKey: z.string().min(8),
  })
  .strict();

export async function nameEnquiryAction(
  input: unknown
): Promise<BeneficiaryActionResult<BeneficiarySummary>> {
  if (!(await permitted(PERMISSIONS.beneficiaryManage)))
    return noAccess("Only a payout operator can manage beneficiaries");
  const parsed = nameEnquiryInput.safeParse(input);
  if (!parsed.success) return { ...invalidInput(parsed.error, "Check the enquiry"), data: null };
  const { publicId, updatedAt, idempotencyKey } = parsed.data;
  try {
    const reply = await (
      await withSessionApi(createPayoutsApi)
    ).runBeneficiaryNameEnquiry(publicId, { updated_at: updatedAt }, idempotencyKey);
    const data = reply.success ? mapBeneficiaryResponse(reply.data) : null;
    if (reply.success) revalidateBeneficiaries();
    return actionReply(reply, data);
  } catch {
    return {
      resultCode: 500,
      success: false,
      message: "Could not run the name enquiry. Try again.",
      data: null,
    };
  }
}

const statusInput = z
  .object({
    publicId: z.string().regex(/^[0-9a-f-]{8,40}$/i),
    status: z.enum(["ACTIVE", "DISABLED"]),
    reason: z.string().trim().min(3).max(255),
    updatedAt: z.string().min(1),
    idempotencyKey: z.string().min(8),
  })
  .strict();

export async function setBeneficiaryStatusAction(
  input: unknown
): Promise<BeneficiaryActionResult<BeneficiarySummary>> {
  if (!(await permitted(PERMISSIONS.beneficiaryManage)))
    return noAccess("Only a payout operator can manage beneficiaries");
  const parsed = statusInput.safeParse(input);
  if (!parsed.success)
    return { ...invalidInput(parsed.error, "Check the status change"), data: null };
  const { publicId, status, reason, updatedAt, idempotencyKey } = parsed.data;
  try {
    const reply = await (
      await withSessionApi(createPayoutsApi)
    ).setBeneficiaryStatus(publicId, { status, reason, updated_at: updatedAt }, idempotencyKey);
    const data = reply.success ? mapBeneficiaryResponse(reply.data) : null;
    if (reply.success) revalidateBeneficiaries();
    return actionReply(reply, data);
  } catch {
    return {
      resultCode: 500,
      success: false,
      message: "Could not change the beneficiary status. Try again.",
      data: null,
    };
  }
}

function revalidateBeneficiaries() {
  revalidatePath("/payouts/beneficiaries", "page");
  revalidatePath("/payouts/beneficiaries/[publicId]", "page");
}
