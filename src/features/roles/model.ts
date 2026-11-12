/** View models for Roles & permissions (contract → Roles), shared by server and client. */
import type { Area, Audience } from "./rules";

export interface RoleView {
  id: number;
  code: string;
  name: string;
  description: string | null;
  audience: Audience;
  /** A platform role from the spec; editable, never deletable. */
  isSystem: boolean;
  permissions: string[];
  memberCount: number;
  updatedAt: string;
}

export interface PermissionView {
  code: string;
  name: string;
  description: string | null;
  audience: Audience;
  area: Area;
}
