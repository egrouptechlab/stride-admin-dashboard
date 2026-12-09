/*
 * collection-service's dashboard configuration (`/config/**`): merchants and their services,
 * service charges, paybill links and webhook endpoints; charge types; paybills and providers.
 * Field names follow the service's DTOs. Shared by server and client: no server imports here.
 */
import type { StatusLooks } from "@/lib/status";
import { formatAmount, formatPercent, type FeePlanTier } from "../service/model";

/** Status values the service acts on. It stores any text, so the forms offer only these two. */
export const ON_OFF_STATUSES = ["ACTIVE", "INACTIVE"] as const;
export type OnOffStatus = (typeof ON_OFF_STATUSES)[number];

export const ON_OFF_LOOKS: StatusLooks = {
  ACTIVE: { label: "Active", tone: "success" },
  INACTIVE: { label: "Inactive", tone: "neutral" },
  SUSPENDED: { label: "Suspended", tone: "warning" },
};

/** identity's organisation status, copied onto the merchant; other values show neutrally. */
export const IDENTITY_STATUS_LOOKS: StatusLooks = {
  ACTIVE: { label: "Active", tone: "success" },
  SUSPENDED: { label: "Suspended", tone: "warning" },
};
/** The values the list can filter on: the ones collection-service holds today. */
export const IDENTITY_STATUSES = ["ACTIVE", "SUSPENDED"] as const;

// The service's enums (ChargeCategory, CalculationBase, FeeType, PaidBy).
export const CHARGE_CATEGORIES = ["REVENUE", "PASS_THROUGH", "PAYABLE"] as const;
/** Payout adds the fee its provider (e.g. Safaricom) charges; collection-service has no such category. */
export const PAYOUT_CHARGE_CATEGORIES = [...CHARGE_CATEGORIES, "PROVIDER"] as const;
export const CHARGE_CATEGORY_LABELS: Record<string, string> = {
  REVENUE: "Revenue",
  PASS_THROUGH: "Pass-through",
  PAYABLE: "Payable to a partner",
  PROVIDER: "Provider fee",
};
export const CALCULATION_BASES = ["AMOUNT", "CHARGE"] as const;
export const CALCULATION_BASE_LABELS: Record<string, string> = {
  AMOUNT: "The payment amount",
  CHARGE: "Another charge",
};
export const FEE_TYPES = ["FLAT_BANDS", "PERCENT"] as const;
export const PAID_BY = ["MERCHANT", "CUSTOMER"] as const;
export const PAID_BY_LABELS: Record<string, string> = {
  MERCHANT: "Merchant",
  CUSTOMER: "Customer",
};

/** Paybill account types the service has seen; others may exist and still show. */
export const ACCOUNT_TYPES = ["PAYBILL", "TILL"] as const;

/** The webhook event group the service sends collections under. */
export const DEFAULT_EVENT_GROUP = "COLLECTIONS";
/** payout-service names its endpoints' group PAYOUTS by convention. */
export const DEFAULT_PAYOUT_EVENT_GROUP = "PAYOUTS";

export const MERCHANT_CODE_PATTERN = /^[A-Z][A-Z0-9]{2,7}$/;
export const MCC_PATTERN = /^\d{4}$/;
export const MERCHANT_PAGE_SIZE = 10;
/** The list's page-size choices: the shared pager's sizes (a client module, so restated here). */
export const MERCHANT_PAGE_SIZES = [10, 15, 25, 30, 50, 100] as const;

export interface ConfigMerchant {
  id: number;
  organisationId: number;
  tradingName: string;
  email: string | null;
  countryId: number | null;
  countryName: string | null;
  identityStatus: string;
  merchantCode: string | null;
  industryMcc: string | null;
  /** payout-service only: the merchant Finance's system payouts are sent as (at most one). */
  system: boolean;
  deleted: boolean;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface MerchantPage {
  records: ConfigMerchant[];
  pageNumber: number;
  pageSize: number;
  totalRecords: number;
  totalPages: number;
}

/** The merchant list's filters, as the URL carries them. */
export interface MerchantQuery {
  search: string;
  merchantCode: string;
  identityStatus: string;
  /** 1-based, as the URL shows it; the service counts from 0. */
  page: number;
  /** Rows per page; `MERCHANT_PAGE_SIZE` when absent. */
  size?: number;
}

export interface MerchantService {
  id: number;
  merchantId: number;
  serviceCode: string;
  notifyCustomer: boolean;
  /** Whole units as exact strings. */
  minAmount: string;
  maxAmount: string;
  /** payout-service only: the day's cap, and the amount from which a payout needs approval. */
  dailyLimit?: string | null;
  approvalThreshold?: string | null;
  status: string;
  statusDescription: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

/** A charge on a service: which charge type, priced by which fee plan, paid by whom, from when. */
export interface ServiceCharge {
  id: number;
  merchantServiceId: number;
  chargeTypeId: number;
  feePlanId: number;
  paidBy: string;
  payeeRef: string | null;
  effectiveFrom: string | null;
  effectiveTo: string | null;
  /** When collection-service created and last changed the row (UTC); null if not sent. */
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface PaybillLink {
  id: number;
  merchantId: number;
  collectionAccountId: number;
  shortcode: string | null;
  accountName: string | null;
  accountType: string | null;
  accountStatus: string | null;
  providerCode: string | null;
  providerName: string | null;
  currencyCode: string | null;
  status: string;
  statusDescription: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface WebhookEndpoint {
  id: number;
  merchantId: number;
  eventGroup: string;
  url: string;
  status: string;
  /** When collection-service created and last changed the row (UTC); null if not sent. */
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface Paybill {
  id: number;
  paymentProviderId: number;
  providerCode: string | null;
  providerName: string | null;
  accountType: string;
  shortcode: string;
  name: string;
  currencyId: number | null;
  currencyCode: string | null;
  status: string;
  statusDescription: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface PaymentProvider {
  id: number;
  code: string;
  name: string;
  providerType: string | null;
  countryId: number | null;
  countryName: string | null;
  status: string;
  statusDescription: string | null;
  /** When collection-service created and last changed the row (UTC); null if not sent. */
  createdAt?: string | null;
  updatedAt?: string | null;
}

/** "PAYBILL 400200 · Safaricom" for a paybill or a link to one. */
export function paybillLabel(item: {
  shortcode: string | null;
  providerName: string | null;
  accountType?: string | null;
}): string {
  return (
    [item.accountType, item.shortcode].filter(Boolean).join(" ") +
    (item.providerName ? ` · ${item.providerName}` : "")
  );
}

// ── Which service ─────────────────────────────────────────────────────────────────────────
// collection-service and payout-service share the dashboard's `/config/**` routes and shapes, so
// the same configuration screens serve both: Collections under /collections, Payouts under
// /payouts. Each screen takes its service from ConfigServiceProvider.

export const CONFIG_SERVICES = ["collection", "payout"] as const;
export type ConfigService = (typeof CONFIG_SERVICES)[number];

/** Where each service's screens live. */
export const CONFIG_BASE: Record<ConfigService, string> = {
  collection: "/collections",
  payout: "/payouts",
};

/** The service's name in sentences, e.g. "payout-service didn't answer". */
export const SERVICE_LABEL: Record<ConfigService, string> = {
  collection: "collection-service",
  payout: "payout-service",
};

export const feePlanHref = (id: number, service: ConfigService = "collection") =>
  `${CONFIG_BASE[service]}/fee-plans/${id}`;

/** The merchant list's URL for a set of filters; empty filters and page 1 are left out. */
export function merchantListHref(
  query: Partial<MerchantQuery>,
  service: ConfigService = "collection"
): string {
  const params = new URLSearchParams();
  if (query.search) params.set("search", query.search);
  if (query.merchantCode) params.set("merchantCode", query.merchantCode);
  if (query.identityStatus) params.set("identityStatus", query.identityStatus);
  if (query.page && query.page > 1) params.set("page", String(query.page));
  if (query.size && query.size !== MERCHANT_PAGE_SIZE) params.set("size", String(query.size));
  const text = params.toString();
  return `${CONFIG_BASE[service]}/merchants${text ? `?${text}` : ""}`;
}

export const merchantHref = (id: number, service: ConfigService = "collection") =>
  `${CONFIG_BASE[service]}/merchants/${id}`;

// ── Pricing words ─────────────────────────────────────────────────────────────────────────
// Labels for a plan's bands as the service holds them. The portal never works out a fee: the
// service picks the band and calculates it.

const isPositive = (value: string | null): value is string => value !== null && Number(value) > 0;

/** "KES 1 – 1,000", "KES 1,001 and above", or "Any amount". */
export function bandRange(tier: FeePlanTier, currencyCode: string | null): string {
  const money = (value: string) =>
    `${currencyCode ? `${currencyCode} ` : ""}${formatAmount(value)}`;
  if (tier.minAmount === null && tier.maxAmount === null) return "Any amount";
  if (tier.maxAmount === null) return `${money(tier.minAmount ?? "0")} and above`;
  if (tier.minAmount === null) return `Up to ${money(tier.maxAmount)}`;
  if (tier.minAmount === tier.maxAmount) return `Exactly ${money(tier.minAmount)}`;
  return `${money(tier.minAmount)} – ${formatAmount(tier.maxAmount)}`;
}

/** "KES 30", "1.5% (min KES 5, max KES 200)", "KES 10 + 1%", or "No fee". */
export function bandPrice(tier: FeePlanTier, currencyCode: string | null): string {
  const money = (value: string) =>
    `${currencyCode ? `${currencyCode} ` : ""}${formatAmount(value)}`;
  const parts = [
    ...(isPositive(tier.fixedFee) ? [money(tier.fixedFee)] : []),
    ...(isPositive(tier.feePercent) ? [formatPercent(tier.feePercent)] : []),
  ];
  if (parts.length === 0) return "No fee";
  if (!isPositive(tier.feePercent)) return parts.join(" + ");
  const caps = [
    ...(isPositive(tier.minFee) ? [`min ${money(tier.minFee)}`] : []),
    ...(tier.maxFee !== null ? [`max ${money(tier.maxFee)}`] : []),
  ];
  return `${parts.join(" + ")}${caps.length ? ` (${caps.join(", ")})` : ""}`;
}

/** A plan's bands, lowest amounts first. */
export const sortBands = (tiers: readonly FeePlanTier[]) =>
  [...tiers].sort((a, b) => Number(a.minAmount ?? 0) - Number(b.minAmount ?? 0));

export const feeBandsHref = (feePlanCode?: string, service: ConfigService = "collection") =>
  `${CONFIG_BASE[service]}/fee-bands${feePlanCode ? `?plan=${encodeURIComponent(feePlanCode)}` : ""}`;
