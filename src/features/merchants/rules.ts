/**
 * Rules for collection and payout setup, merchant users and API keys (spec ONB-07 to ONB-10),
 * shared by the forms, the Server Actions and the mock BFF. The services enforce them again.
 */

const MERCHANT_CODE = /^[A-Z][A-Z0-9]{2,7}$/;
const MCC = /^\d{4}$/;
const SERVICE_CODE = /^[A-Z0-9_]{3,40}$/;

/** `^[A-Z][A-Z0-9]{2,7}$`: the prefix customers type before their reference (`ACME#INV45`). */
export const isMerchantCode = (value: string) => MERCHANT_CODE.test(value);
/** Merchant category code: four digits. */
export const isMcc = (value: string) => MCC.test(value);
export const isServiceCode = (value: string) => SERVICE_CODE.test(value);

/** Webhook URLs start with `https://` and name a host. */
export function isHttpsUrl(value: string): boolean {
  if (!value.startsWith("https://") || /\s/.test(value)) return false;
  try {
    return new URL(value).hostname.length > 0;
  } catch {
    return false;
  }
}

/** A fee plan window: `to` is exclusive; null runs on with no end. */
export interface PlanWindow {
  from: string;
  to: string | null;
}

/** Whether two windows share any instant (windows of one service or destination never may). */
export function windowsOverlap(a: PlanWindow, b: PlanWindow): boolean {
  const end = (window: PlanWindow) => (window.to ? Date.parse(window.to) : Infinity);
  return Date.parse(a.from) < end(b) && Date.parse(b.from) < end(a);
}

const IPV4_OCTET = "(25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)";
const IPV4 = new RegExp(`^${IPV4_OCTET}(\\.${IPV4_OCTET}){3}$`);

function isIpv6(value: string): boolean {
  if (!/^[0-9a-fA-F:]+$/.test(value) || value.includes(":::")) return false;
  const halves = value.split("::");
  if (halves.length > 2) return false;
  const groups = halves.flatMap((half) => (half ? half.split(":") : []));
  if (groups.some((group) => group.length < 1 || group.length > 4)) return false;
  return halves.length === 2 ? groups.length < 8 : groups.length === 8;
}

/** An IPv4 (`196.201.214.0/24`) or IPv6 (`2001:db8::/32`) range with its prefix length. */
export function isCidr(value: string): boolean {
  const [address, prefix, ...rest] = value.trim().split("/");
  if (rest.length || prefix === undefined || !/^\d{1,3}$/.test(prefix)) return false;
  const bits = Number(prefix);
  if (IPV4.test(address)) return bits <= 32;
  return isIpv6(address) && bits <= 128;
}

/** Token lifetimes an API client may have, in seconds (contract → Onboarding setup and access). */
export const TOKEN_TTL_MIN = 300;
export const TOKEN_TTL_MAX = 86_400;
/** After this many days without use, a key is worth revoking (shown as a hint). */
export const UNUSED_KEY_DAYS = 30;

/** Whole days since a key was last used, or since it was made when it never has been. */
export function unusedDays(lastUsedAt: string | null, createdAt: string, now = Date.now()): number {
  const since = Date.parse(lastUsedAt ?? createdAt);
  return Math.max(0, Math.floor((now - since) / 86_400_000));
}

/** Merchant roles (spec, merchant portal); staff roles never go to a merchant user. */
export const MERCHANT_ROLE_CODES = [
  "MERCHANT_ADMIN",
  "MERCHANT_MAKER",
  "MERCHANT_CHECKER",
  "MERCHANT_VIEWER",
] as const;
/** Roles an API client may hold: integration apps never approve or manage users and keys. */
export const API_CLIENT_ROLE_CODES = ["MERCHANT_VIEWER", "MERCHANT_MAKER"] as const;
