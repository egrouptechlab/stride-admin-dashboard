import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { getEffectiveGrants, hasPermission, hasModulePermission } from "./permissions";
import { getMockStore, resetMockStore } from "../mock-api/store";

beforeEach(() => resetMockStore());
describe("effective grants", () => {
  it("honours pillar scope and platform-wide grants", () => {
    const grants = [{ permissionCode: "PARTICIPANT_WRITE", pillarId: 2 }];
    expect(hasPermission(grants, "PARTICIPANT_WRITE", { pillarId: 2 })).toBe(true);
    expect(hasPermission(grants, "PARTICIPANT_WRITE", { pillarId: 3 })).toBe(false);
    expect(hasPermission(grants, "PARTICIPANT_WRITE")).toBe(false);
    expect(
      hasPermission(
        [{ permissionCode: "PARTICIPANT_WRITE", pillarId: null }],
        "PARTICIPANT_WRITE",
        {
          pillarId: 3,
        }
      )
    ).toBe(true);
  });
  it("opens a module for a scoped grant without broadening record access", () => {
    const grants = [{ permissionCode: "PARTICIPANT_READ", pillarId: 2 }];
    expect(hasModulePermission(grants, "PARTICIPANT_READ")).toBe(true);
    expect(hasPermission(grants, "PARTICIPANT_READ", { pillarId: 1 })).toBe(false);
  });
  it("walks active user_role, role, role_permission and permission rows, not names", () => {
    const store = getMockStore();
    expect(getEffectiveGrants(1).length).toBeGreaterThan(0);
    store.role[0].name = "Unrecognised role label";
    expect(getEffectiveGrants(1).length).toBeGreaterThan(0);
    store.role[0].is_deleted = true;
    expect(getEffectiveGrants(1)).toEqual([]);
  });
  it("excludes disabled accounts and revoked links", () => {
    getMockStore().user[0].status = "INACTIVE";
    expect(getEffectiveGrants(1)).toEqual([]);
    resetMockStore();
    getMockStore()
      .user_role.filter((row) => row.user_id === 1)
      .forEach((row) => {
        row.is_deleted = true;
      });
    expect(getEffectiveGrants(1)).toEqual([]);
  });
});
