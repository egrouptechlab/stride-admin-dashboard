/** View models and labels for staff administration, shared by server and client code. */
import type { StatusLooks } from "@/lib/status";

export interface StaffRole {
  code: string;
  name: string;
}

export interface StaffView {
  id: number;
  username: string;
  firstName: string;
  middleName: string | null;
  lastName: string;
  name: string;
  email: string | null;
  /** As the BFF masked it; never the full number. */
  phoneMasked: string | null;
  status: string;
  statusDescription: string | null;
  roles: StaffRole[];
  /** `ACTIVE` unless a `BACK_OFFICE` row blocks it. */
  backOffice: string;
  backOfficeNote: string | null;
  /** Locked out after too many failed sign-ins; null where the source doesn't say. */
  locked: boolean | null;
  /** Must choose a new password at next sign-in; null where the source doesn't say. */
  passwordChangeRequired: boolean | null;
  /** What the account's roles let it do. */
  permissions: string[];
  /** Who created the account, and when. */
  createdBy: { id: number; name: string; at: string } | null;
  createdAt: string;
  /** The version an edit sends back (contract → Versions). */
  updatedAt: string;
}

export interface RoleOption {
  code: string;
  name: string;
  description: string | null;
  audience: string;
  permissions: string[];
  /** Built-in roles the editor must leave alone. */
  locked: boolean;
  /** The version an edit sends back (contract → Versions). */
  updatedAt: string;
}

export interface StaffPage {
  items: StaffView[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  /** Staff per account status over the whole list, for the stat tiles. */
  totals: Record<string, number>;
}

export interface StaffListQuery {
  page?: number;
  pageSize?: number;
  search?: string;
  status?: string;
  /** Created on, EAT days, inclusive. */
  fromDay?: string;
  toDay?: string;
}

export const STAFF_STATUS_LOOKS: StatusLooks = {
  ACTIVE: { label: "Active", tone: "success" },
  // The PSP BFF's invitation flow only; identity activates accounts straight away.
  PENDING: { label: "Invited", tone: "info" },
  SUSPENDED: { label: "Suspended", tone: "danger" },
};

export const CHANNEL_LOOKS: StatusLooks = {
  ACTIVE: { label: "Allowed", tone: "success" },
  BLOCKED: { label: "Blocked", tone: "danger" },
};
