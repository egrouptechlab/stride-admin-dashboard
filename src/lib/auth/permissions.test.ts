import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { getEffectiveGrants, merchantOrganisationId } from "./permissions";
import { getMockStore, resetMockStore } from "../mock-api/store";
import { DEMO_STAFF } from "../mock-api/seed";
import { ROLES } from "./catalog";

beforeEach(() => resetMockStore());

const idOf = (username: string) => DEMO_STAFF.findIndex((staff) => staff.username === username) + 1;
const codes = (username: string) =>
  getEffectiveGrants(idOf(username))
    .map((grant) => grant.permissionCode)
    .sort();

describe("merchantOrganisationId", () => {
  it("is the one organisation a merchant's user holds roles at", () => {
    expect(merchantOrganisationId(idOf("jane.wairimu"))).toBe(1);
  });

  it("is undefined for a staff account, which carries no organisation", () => {
    expect(merchantOrganisationId(idOf("brian.otieno"))).toBeUndefined();
  });

  it("is undefined when roles span more than one organisation", () => {
    const store = getMockStore();
    const viewer = store.role.find((row) => row.code === "MERCHANT_VIEWER")!;
    const jane = idOf("jane.wairimu");
    store.role_assignment.push({
      id: 997,
      role_id: viewer.id,
      user_account_id: jane,
      organisation_id: 2,
      is_deleted: false,
      created_at: "2026-11-11T00:00:00Z",
      updated_at: "2026-11-11T00:00:00Z",
    });
    expect(merchantOrganisationId(jane)).toBeUndefined();
  });
});

describe("effective grants", () => {
  it("are the permissions of the account's active roles, from the spec's matrix", () => {
    expect(codes("brian.otieno")).toEqual(
      [...ROLES.find((role) => role.code === "PSP_CBO")!.permissions].sort()
    );
    expect(codes("joseph.mwangi")).toContain("psp.payout.approve");
    expect(codes("mercy.wambui")).not.toContain("psp.payout.approve");
  });

  it("give webhook resends, one or bulk, to the COO and not to Finance (decided 2026-11-13)", () => {
    expect(codes("faith.njeri")).toEqual(
      expect.arrayContaining(["psp.webhook.resend", "psp.webhook.bulk_resend"])
    );
    expect(codes("peter.omondi")).not.toContain("psp.webhook.resend");
    expect(codes("peter.omondi")).not.toContain("psp.webhook.bulk_resend");
  });

  it("join several roles without duplicates", () => {
    const nancy = codes("nancy.atieno");
    expect(nancy).toEqual([...new Set(nancy)]);
    expect(nancy).toEqual(expect.arrayContaining(["psp.payout.view", "psp.ledger.view"]));
  });

  it("give the CEO every view code and the audit log, and no write code", () => {
    expect(codes("samuel.kariuki")).toEqual([
      "psp.audit.view",
      "psp.collection.view",
      "psp.ledger.view",
      "psp.merchant.view",
      "psp.payout.view",
      "psp.report.view",
    ]);
  });

  it("are empty for a suspended, pending or deleted account", () => {
    expect(codes("tom.ochieng")).toEqual([]);
    expect(codes("alex.kimani")).toEqual([]);
    getMockStore().user_account[idOf("brian.otieno") - 1].is_deleted = true;
    expect(codes("brian.otieno")).toEqual([]);
  });

  it("are empty while the back office channel is blocked, so live sessions stop at once", () => {
    expect(codes("rose.nyambura")).toEqual([]);
  });

  it("give a merchant's user merchant codes only, never a staff one", () => {
    const jane = codes("jane.wairimu");
    expect(jane).toContain("merchant.payout.create");
    expect(jane.every((code) => code.startsWith("merchant."))).toBe(true);
  });

  it("grant nothing when a merchant's user holds roles at more than one organisation", () => {
    const store = getMockStore();
    const viewer = store.role.find((row) => row.code === "MERCHANT_VIEWER")!;
    const jane = idOf("jane.wairimu");
    expect(codes("jane.wairimu")).not.toEqual([]);
    store.role_assignment.push({
      id: 998,
      role_id: viewer.id,
      user_account_id: jane,
      organisation_id: 2,
      is_deleted: false,
      created_at: "2026-11-11T00:00:00Z",
      updated_at: "2026-11-11T00:00:00Z",
    });
    expect(codes("jane.wairimu")).toEqual([]);
  });

  it("ignore a role of the other audience, even if one were assigned", () => {
    const store = getMockStore();
    const maker = store.role.find((row) => row.code === "MERCHANT_MAKER")!;
    store.role_assignment.push({
      id: 999,
      role_id: maker.id,
      user_account_id: idOf("brian.otieno"),
      is_deleted: false,
      created_at: "2026-11-11T00:00:00Z",
      updated_at: "2026-11-11T00:00:00Z",
    });
    expect(codes("brian.otieno").some((code) => code.startsWith("merchant."))).toBe(false);
  });

  it("ignore a removed role assignment and a removed permission link", () => {
    const store = getMockStore();
    const assignment = store.role_assignment.find(
      (row) => row.user_account_id === idOf("mercy.wambui")
    )!;
    assignment.is_deleted = true;
    expect(codes("mercy.wambui")).toEqual([]);

    const approver = store.role.find((row) => row.code === "PSP_FINANCE")!;
    const approve = store.permission.find((row) => row.code === "psp.payout.approve")!;
    store.role_permission.find(
      (row) => row.role_id === approver.id && row.permission_id === approve.id
    )!.is_deleted = true;
    expect(codes("joseph.mwangi")).not.toContain("psp.payout.approve");
  });
});
