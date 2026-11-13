/**
 * Beneficiary rules (spec PAY-06; contract → Beneficiaries), shared by the add form, its action and
 * the mock BFF: which fields a destination type needs (`ck_ben_fields`). Numbers are checked for
 * shape only; whether the account exists is the provider's answer, through a name enquiry.
 */
import { toE164Digits } from "@/lib/phone";

export const DESTINATION_TYPES = [
  "MOBILE_MONEY",
  "BANK_ACCOUNT",
  "PESALINK_PHONE",
  "TILL",
  "PAYBILL",
] as const;
export type DestinationType = (typeof DESTINATION_TYPES)[number];

/** The add form as typed. */
export interface BeneficiaryInput {
  destinationType: string;
  displayName: string;
  phoneNumber: string;
  mobileProvider: string;
  bankCode: string;
  accountNumber: string;
  businessShortcode: string;
  businessAccountRef: string;
}

/** Which fields a destination type needs, for the form to show and the checks to apply. */
export const FIELDS_BY_TYPE: Record<DestinationType, (keyof BeneficiaryInput)[]> = {
  MOBILE_MONEY: ["phoneNumber", "mobileProvider"],
  PESALINK_PHONE: ["phoneNumber"],
  BANK_ACCOUNT: ["bankCode", "accountNumber"],
  TILL: ["businessShortcode"],
  PAYBILL: ["businessShortcode", "businessAccountRef"],
};

/** Types a name enquiry can verify; tills and paybills have none. */
export const canNameEnquiry = (destinationType: string) =>
  ["MOBILE_MONEY", "BANK_ACCOUNT", "PESALINK_PHONE"].includes(destinationType);

/** Why the input can't be saved, keyed by field; empty when it can. */
export function beneficiaryProblems(
  input: BeneficiaryInput
): Partial<Record<keyof BeneficiaryInput, string>> {
  const problems: Partial<Record<keyof BeneficiaryInput, string>> = {};
  const type = input.destinationType as DestinationType;
  if (!(DESTINATION_TYPES as readonly string[]).includes(type)) {
    problems.destinationType = "Choose a destination type";
    return problems;
  }
  const name = input.displayName.trim();
  if (name.length < 2 || name.length > 120) problems.displayName = "2 to 120 characters";
  const needs = FIELDS_BY_TYPE[type];
  if (needs.includes("phoneNumber") && !toE164Digits(input.phoneNumber))
    problems.phoneNumber = "Enter a valid mobile number";
  if (needs.includes("mobileProvider") && !input.mobileProvider.trim())
    problems.mobileProvider = "Choose the mobile money provider";
  if (needs.includes("bankCode") && !input.bankCode.trim()) problems.bankCode = "Choose a bank";
  if (
    needs.includes("accountNumber") &&
    !/^\d{6,20}$/.test(input.accountNumber.replace(/\s+/g, ""))
  )
    problems.accountNumber = "6 to 20 digits";
  if (needs.includes("businessShortcode") && !/^\d{5,7}$/.test(input.businessShortcode.trim()))
    problems.businessShortcode = "5 to 7 digits";
  if (needs.includes("businessAccountRef")) {
    const ref = input.businessAccountRef.trim();
    if (ref.length < 1 || ref.length > 40) problems.businessAccountRef = "1 to 40 characters";
  }
  return problems;
}
