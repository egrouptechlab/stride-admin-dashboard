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
}

export interface StaffListQuery {
  page?: number;
  pageSize?: number;
  search?: string;
  status?: string;
  roleCode?: string;
}

export const STAFF_STATUS_LOOKS: StatusLooks = {
  ACTIVE: { label: "Active", tone: "success" },
  PENDING: { label: "Invited", tone: "info" },
  SUSPENDED: { label: "Suspended", tone: "danger" },
};

export const CHANNEL_LOOKS: StatusLooks = {
  ACTIVE: { label: "Allowed", tone: "success" },
  BLOCKED: { label: "Blocked", tone: "danger" },
};
