/**
 * View models and labels for collection and payout setup, merchant users and API keys (spec ONB-07
 * to ONB-10), shared by server and client. Amounts stay whole-unit strings (rule 5).
 */
import type { StatusLooks } from "@/lib/status";

/** The fields copied from identity: shown read-only ("Managed in identity"). */
export interface IdentityCopy {
  tradingName: string;
  countryCode: string;
  identityStatus: string;
}

export interface FeeWindowView {
  id: number;
  destinationType: string | null;
  feePlanId: number;
  feePlanCode: string | null;
  feePlanName: string | null;
  feePaidByCustomer: boolean;
  effectiveFrom: string;
  /** Exclusive; null runs on with no end. */
  effectiveTo: string | null;
  updatedAt: string;
}

export interface ServiceView {
  id: number;
  serviceCode: string;
  currency: string;
  isDefault: boolean;
  notifyCustomer: boolean;
  allowsReversal: boolean;
  allowsPartialPayment: boolean;
  allowsOverpayment: boolean;
  minAmount: string;
  maxAmount: string;
  status: string;
  statusDescription: string | null;
  updatedAt: string;
  feePlans: FeeWindowView[];
}

export interface PaybillLinkView {
  id: number;
  collectionAccountId: number;
  shortcode: string;
  name: string;
  provider: string;
  acceptMerchantPrefix: boolean;
  acceptGeneratedRef: boolean;
  status: string;
  updatedAt: string;
}

export interface PlanOption {
  id: number;
  code: string;
  name: string;
  currency: string;
}

export interface PaybillOption {
  id: number;
  shortcode: string;
  name: string;
  provider: string;
  currency: string;
}

export type CollectionSetup =
  | { synced: false }
  | (IdentityCopy & {
      synced: true;
      merchantCode: string | null;
      industryMcc: string | null;
      webhookUrl: string | null;
      updatedAt: string;
      services: ServiceView[];
      paybills: PaybillLinkView[];
      live: boolean;
      options: { currencies: string[]; paybills: PaybillOption[]; feePlans: PlanOption[] };
    });

export interface SettlementAccountView {
  /** The beneficiary's public id. */
  id: string;
  destinationType: string;
  countryCode: string;
  displayName: string;
  bankCode: string | null;
  bankName: string | null;
  mobileProvider: string | null;
  /** Only the mask ever reaches the portal (spec X-04). */
  destinationMasked: string;
  verifiedName: string | null;
  verificationStatus: string;
  verifiedAt: string | null;
  isSettlementAccount: boolean;
  status: string;
  updatedAt: string;
  lastEnquiry: {
    result: string;
    returnedName: string | null;
    matchScore: number | null;
    requestedAt: string;
  } | null;
}

export type PayoutSetup =
  | { synced: false }
  | (IdentityCopy & {
      synced: true;
      /** The payout currency, from the service: limits and fee plans are in it. */
      currency: string;
      payoutsEnabled: boolean;
      /** Staff- and platform-made payouts skip the staff approval queue (PAY-02). */
      autoApproveStaffPayouts: boolean;
      approvalRequired: boolean;
      approvalThreshold: string | null;
      perPayoutLimit: string;
      dailyLimit: string;
      webhookUrl: string | null;
      retryPolicyId: number;
      updatedAt: string;
      feePlans: FeeWindowView[];
      settlementAccounts: SettlementAccountView[];
      live: boolean;
      options: {
        retryPolicies: { id: number; code: string; maxAttempts: number }[];
        feePlans: PlanOption[];
        destinationTypes: string[];
        banks: { code: string; name: string; countryCode: string }[];
        mobileProviders: { code: string; name: string; countryCode: string }[];
      };
    });

export interface RoleOption {
  code: string;
  name: string;
  description: string | null;
}

export interface MerchantUserView {
  id: number;
  userAccountId: number;
  /** The sign-in name; null where the source doesn't send it. */
  username: string | null;
  name: string;
  email: string | null;
  phone: string | null;
  jobTitle: string | null;
  status: string;
  statusDescription: string | null;
  accountStatus: string;
  accountStatusDescription: string | null;
  locked: boolean;
  passwordChangeRequired: boolean;
  owner: boolean;
  roles: string[];
  /** What the user's merchant roles let them do. */
  permissions: string[];
  createdBy: { id: number; name: string; at: string } | null;
  createdAt: string;
  updatedAt: string;
}

/** A merchant's users or API keys, with how many it has in all (the list may hold fewer). */
export interface AccessList<T> {
  items: T[];
  roles: RoleOption[];
  total: number;
}

export interface ApiClientView {
  id: number;
  name: string;
  environment: string;
  clientKey: string;
  allowedIps: string[];
  tokenTtlSeconds: number;
  roles: string[];
  status: string;
  statusDescription: string | null;
  /** While set, the secret replaced at the last rotation still works. */
  previousSecretExpiresAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export const ACTIVE_LOOKS: StatusLooks = {
  ACTIVE: { label: "Active", tone: "success" },
  DISABLED: { label: "Disabled", tone: "neutral" },
};

export const VERIFICATION_LOOKS: StatusLooks = {
  UNVERIFIED: { label: "Not verified", tone: "warning" },
  VERIFIED: { label: "Verified", tone: "success" },
  NAME_MISMATCH: { label: "Name mismatch", tone: "danger" },
  FAILED: { label: "Not found", tone: "danger" },
};

export const USER_LOOKS: StatusLooks = {
  INVITED: { label: "Invited", tone: "info" },
  ACTIVE: { label: "Active", tone: "success" },
  SUSPENDED: { label: "Suspended", tone: "danger" },
};

export const CLIENT_LOOKS: StatusLooks = {
  ACTIVE: { label: "Active", tone: "success" },
  SUSPENDED: { label: "Suspended", tone: "warning" },
  REVOKED: { label: "Revoked", tone: "danger" },
};

export const ENVIRONMENT_LOOKS: StatusLooks = {
  LIVE: { label: "Live", tone: "info" },
  SANDBOX: { label: "Sandbox", tone: "neutral" },
};

export const DESTINATION_NAMES: Record<string, string> = {
  MOBILE_MONEY: "Mobile money",
  BANK_ACCOUNT: "Bank account",
  PESALINK_PHONE: "PesaLink to phone",
  TILL: "Till",
  PAYBILL: "Paybill",
};

export const ROLE_NAMES: Record<string, string> = {
  MERCHANT_ADMIN: "Admin",
  MERCHANT_MAKER: "Maker",
  MERCHANT_CHECKER: "Checker",
  MERCHANT_VIEWER: "Viewer",
};

/** The last day a window covers, from its exclusive end. */
export const lastInstantOf = (effectiveTo: string) =>
  new Date(Date.parse(effectiveTo) - 1).toISOString();
