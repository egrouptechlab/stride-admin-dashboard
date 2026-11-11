import { AsYouType, parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";

/** Phone numbers are Kenyan unless the user picks another country. */
export const DEFAULT_PHONE_COUNTRY: CountryCode = "KE";

/** The API stores phone numbers in at most 12 characters (`phone_number` is VARCHAR(12)). */
export const MAX_STORED_PHONE_LENGTH = 12;

/**
 * The form a phone number is stored in: Kenyan numbers in their local form ("0712345678",
 * as existing records hold them), other countries as country code and number without the
 * "+" ("256712345678"). Returns undefined for an invalid number or one that won't fit.
 */
export function toStoredPhone(
  value: string | undefined,
  country: CountryCode = DEFAULT_PHONE_COUNTRY
): string | undefined {
  const phone = value ? parsePhoneNumberFromString(value, country) : undefined;
  if (!phone?.isValid()) return undefined;
  const stored =
    phone.country === DEFAULT_PHONE_COUNTRY
      ? `0${phone.nationalNumber}`
      : `${phone.countryCallingCode}${phone.nationalNumber}`;
  return stored.length <= MAX_STORED_PHONE_LENGTH ? stored : undefined;
}

/** Reads a stored number back: a leading 0 is Kenyan, anything else starts with its country code. */
function parseStoredPhone(stored: string) {
  return stored.startsWith("0")
    ? parsePhoneNumberFromString(stored, DEFAULT_PHONE_COUNTRY)
    : parsePhoneNumberFromString(`+${stored}`);
}

/** Whether `stored` is a valid number in the stored form {@link toStoredPhone} produces. */
export function isStoredPhone(stored: string): boolean {
  return /^\d+$/.test(stored) && toStoredPhone(parseStoredPhone(stored)?.number) === stored;
}

/** Why a number can't be saved, for the form; undefined when it can. */
export function phoneProblem(
  value: string,
  country: CountryCode = DEFAULT_PHONE_COUNTRY
): string | undefined {
  const phone = parsePhoneNumberFromString(value, country);
  if (!phone?.isValid()) return "Enter a valid phone number";
  if (!toStoredPhone(value, country)) return "This number is too long to save";
  return undefined;
}

/**
 * A number as it's typed, formatted for display. Kenyan numbers read "0717 176 167": a pasted
 * "+254…" or a number typed without its leading 0 becomes the local form, capped at 10 digits.
 * Other countries follow their own national format.
 */
export function formatPhoneInput(text: string, country: CountryCode): string {
  if (country !== DEFAULT_PHONE_COUNTRY) return new AsYouType(country).input(text);
  let digits = text.replace(/\D/g, "");
  if (digits.startsWith("254")) digits = `0${digits.slice(3)}`;
  else if (digits && !digits.startsWith("0")) digits = `0${digits}`;
  digits = digits.slice(0, 10);
  return [digits.slice(0, 4), digits.slice(4, 7), digits.slice(7)].filter(Boolean).join(" ");
}

/**
 * A phone number as PSP identity stores it: E.164 digits without "+" ("254712345678"), Kenyan
 * unless it carries another country code. Undefined for a number that isn't valid.
 */
export function toE164Digits(value: string, country: CountryCode = DEFAULT_PHONE_COUNTRY) {
  const phone = parsePhoneNumberFromString(value.trim(), country);
  return phone?.isValid() ? `${phone.countryCallingCode}${phone.nationalNumber}` : undefined;
}
