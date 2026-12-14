import type { SortState } from "@/components/data-table/sorting";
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

/**
 * Table column → the API field it sorts by (contract → Staff). The User column sorts by username:
 * identity sorts only on indexed columns, and there is no index on the person's name.
 */
export const STAFF_SORT_FIELDS = {
  name: "username",
  status: "status",
  created: "created_at",
  updated: "updated_at",
} as const;

export interface StaffListQuery {
  page?: number;
  pageSize?: number;
  sort?: SortState;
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
