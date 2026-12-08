import type { MoneyCount as SeriesMoney, SeriesUnit } from "@/lib/dashboard-series";
import type { StatusLooks } from "@/lib/status";

// What the Payouts screens share: labels and looks for payout-service's enums, the record link, and
// the portal API's dashboard (PAY-11). Money is whole-unit strings.

export interface ProviderRef {
  id: number;
  code: string;
  name: string;
}

export const HOLD_LOOKS: StatusLooks = {
  ACTIVE: { label: "Held", tone: "warning" },
  CAPTURED: { label: "Captured", tone: "success" },
  RELEASED: { label: "Released", tone: "neutral" },
};

export const DESTINATION_TYPE_LABELS = {
  MOBILE_MONEY: "Mobile money",
  BANK_ACCOUNT: "Bank account",
  PESALINK_PHONE: "PesaLink phone",
  TILL: "Till",
  PAYBILL: "Paybill",
} as const;

export const RAIL_LABELS = {
  MOBILE_MONEY: "Mobile money",
  PESALINK: "PesaLink",
  BANK_EFT: "Bank EFT",
  RTGS: "RTGS",
  B2B: "B2B",
} as const;

export const labelOf = (labels: Readonly<Record<string, string>>, value: string) =>
  labels[value] ?? value;

/** The payout's own page. */
export const payoutHref = (publicId: string) => `/payouts/list/${publicId}`;

export const VERIFICATION_LOOKS: StatusLooks = {
  VERIFIED: { label: "Verified", tone: "success" },
  UNVERIFIED: { label: "Not verified", tone: "warning" },
  NAME_MISMATCH: { label: "Name mismatch", tone: "danger" },
  FAILED: { label: "Check failed", tone: "danger" },
};

export interface MoneyCount {
  count: number;
  amount: string;
}

export interface PayoutsDashboard extends PayoutsFigures {
  /** Set when payout-service answered; otherwise the portal API's (in mock mode, a sample). */
  source?: "payout-service";
  /** Payouts created in the period, by status now; rail is the live or last attempt's. */
  payouts: {
    total: number;
    byStatus: Record<string, number>;
    /** The portal API's rails; payout-service has none (the overview counts destination types). */
    byRail?: { rail: string; count: number }[];
  };
  providerSuccess: {
    provider: ProviderRef;
    success: number;
    failed: number;
    returned: number;
    unknown: number;
    /** SUCCESS against SUCCESS + FAILED + RETURNED; null when none has ended. */
    successRateBps: number | null;
  }[];
  failureCodes: { failureCode: string; count: number }[];
  /** The five merchants paying out most in each currency. */
  topMerchants: (SeriesMoney & { merchantId: number; merchantName: string })[];
  series: {
    unit: SeriesUnit;
    buckets: {
      /** The bucket's first instant (UTC). */
      start: string;
      paid: SeriesMoney[];
      /** Success for payouts created in the bucket; null when none ended there. */
      successRateBps: number | null;
    }[];
  };
  /** The period of equal length just before this one, for the comparison and dashed line. */
  previous: PayoutsFigures & {
    from: string;
    to: string;
    series: { buckets: { start: string; paid: SeriesMoney[] }[] };
  };
}

/** The figures compared with the previous period (contract → Analytics fields). */
export interface PayoutsFigures {
  /** SUCCESS payouts per currency: what recipients got, and the fees merchants paid. */
  paidOut: (SeriesMoney & { feeAmount: string })[];
  successRate: SuccessRate;
  /** Submitted → completed for SUCCESS payouts, nearest-rank percentiles. */
  completionSeconds: { count: number; p50: number | null; p95: number | null };
}

export interface SuccessRate {
  success: number;
  /** SUCCESS + FAILED + RETURNED; CANCELLED never reached a provider. */
  ended: number;
  rateBps: number | null;
}
