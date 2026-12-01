/** Words written in capitals wherever they appear in a service's field names. */
const ACRONYMS: Record<string, string> = {
  id: "ID",
  ids: "IDs",
  url: "URL",
  msisdn: "MSISDN",
  mcc: "MCC",
  sms: "SMS",
  api: "API",
  utc: "UTC",
  eat: "EAT",
  b2c: "B2C",
  c2b: "C2B",
  b2b: "B2B",
  stk: "STK",
  kyb: "KYB",
  otp: "OTP",
};

/**
 * A service's field name as a label people read: `merchantTransactionId` → "Merchant transaction
 * ID", `result_code` → "Result code". Only the words change; the raw name stays the source.
 */
export function fieldLabel(name: string): string {
  const words = name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((word) => ACRONYMS[word.toLowerCase()] ?? word.toLowerCase());
  if (!words.length) return name;
  const [first, ...rest] = words;
  return [
    first === first.toUpperCase() ? first : first[0].toUpperCase() + first.slice(1),
    ...rest,
  ].join(" ");
}
