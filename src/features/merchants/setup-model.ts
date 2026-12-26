/**
 * View models and labels for merchant users and API keys (spec ONB-09, ONB-10), shared by server
 * and client. Collection and payout setup (ONB-07, ONB-08) live in collection-service and
 * payout-service now: see `collections/config` and its `MerchantDetail` component.
 */
import type { StatusLooks } from "@/lib/status";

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
  /** The merchant portal sign-in channel: null until granted, then "ACTIVE" or "BLOCKED". */
  portalAccessStatus: string | null;
  portalAccessStatusDescription: string | null;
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

export const USER_LOOKS: StatusLooks = {
  INVITED: { label: "Invited", tone: "info" },
  ACTIVE: { label: "Active", tone: "success" },
  SUSPENDED: { label: "Suspended", tone: "danger" },
};

export const PORTAL_ACCESS_LOOKS: StatusLooks = {
  NOT_GRANTED: { label: "Not granted", tone: "neutral" },
  ACTIVE: { label: "Allowed", tone: "success" },
  BLOCKED: { label: "Blocked", tone: "danger" },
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

export const ROLE_NAMES: Record<string, string> = {
  MERCHANT_ADMIN: "Admin",
  MERCHANT_MAKER: "Maker",
  MERCHANT_CHECKER: "Checker",
  MERCHANT_VIEWER: "Viewer",
};
