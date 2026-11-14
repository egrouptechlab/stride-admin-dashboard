import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { handleMockRequest } from "./handlers";
import { DEMO_STAFF } from "./seed";
import { getMockStore, issueMockToken, resetMockStore } from "./store";
import type { ApiRequest } from "../api/transport";

// `/payouts/beneficiaries` (contract → Beneficiaries, PAY-06).

const tokenFor = (username: string) =>
  issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1);
const OPERATOR = "mercy.wambui";
const ACME = 1;
const PWANI = 5; // collection only: no payout feature

type Reply = Awaited<ReturnType<typeof handleMockRequest>> & {
  errorCode?: string;
  errors?: { field: string; message: string }[];
};
type Row = Record<string, unknown> & {
  public_id: string;
  display_name: string;
  destination_type: string;
  destination_masked: string;
  verification_status: string;
  status: string;
  updated_at: string;
  is_settlement_account: boolean;
  last_enquiry: Record<string, unknown> | null;
};
type Page = { items: Row[]; totalItems: number; totals: Record<string, number> };

function call(
  as: string,
  method: ApiRequest["method"],
  path: string,
  routeTemplate: ApiRequest["routeTemplate"],
  extra: { body?: unknown; query?: Record<string, string | number>; key?: string } = {}
) {
  return handleMockRequest({
    method,
    path,
    routeTemplate,
    correlationId: "beneficiaries-test",
    token: tokenFor(as),
    body: extra.body,
    query: extra.query,
    idempotencyKey: method === "GET" ? undefined : (extra.key ?? crypto.randomUUID()),
  }) as Promise<Reply>;
}
const list = async (query: Record<string, string | number> = {}, as = OPERATOR) =>
  (
    await call(as, "GET", "/payouts/beneficiaries", "/payouts/beneficiaries", {
      query: { pageSize: 100, ...query },
    })
  ).data as Page;
const named = async (name: string) =>
  (await list()).items.find((row) => row.display_name === name)!;
const detail = async (publicId: string) =>
  (
    await call(
      OPERATOR,
      "GET",
      `/payouts/beneficiaries/${publicId}`,
      "/payouts/beneficiaries/:publicId"
    )
  ).data as Row & {
    enquiries: Record<string, unknown>[];
    payouts: { count: number; last_at: string | null };
  };
const add = (body: Record<string, unknown>, as = OPERATOR, key?: string) =>
  call(as, "POST", "/payouts/beneficiaries", "/payouts/beneficiaries", {
    key,
    body: { merchant_id: ACME, country_code: "KE", ...body },
  });
const act = (
  publicId: string,
  action: "name-enquiry" | "status",
  body: Record<string, unknown>,
  as = OPERATOR
) =>
  call(
    as,
    "POST",
    `/payouts/beneficiaries/${publicId}/${action}`,
    `/payouts/beneficiaries/:publicId/${action}` as ApiRequest["routeTemplate"],
    { body }
  );

beforeEach(() => resetMockStore());

describe("GET /payouts/beneficiaries", () => {
  it("serves active banks, mobile providers and merchants with the payout feature", async () => {
    const data = (await call(OPERATOR, "GET", "/payouts/options", "/payouts/options")).data as {
      banks: { code: string; country_code: string }[];
      mobile_providers: { code: string; country_code: string }[];
      beneficiary_merchants: { id: number; country_code: string }[];
    };
    expect(data.banks).toContainEqual({ code: "01", name: "KCB Bank", country_code: "KE" });
    expect(data.mobile_providers).toContainEqual({
      code: "SAFKE",
      name: "Safaricom M-Pesa",
      country_code: "KE",
    });
    expect(data.beneficiary_merchants.map((merchant) => merchant.id)).toEqual([1, 2, 4]);
  });

  it("needs psp.payout.view; read-only viewers see it", async () => {
    expect(
      (await call("john.doe", "GET", "/payouts/beneficiaries", "/payouts/beneficiaries")).resultCode
    ).toBe(403);
    expect(
      (await call("samuel.kariuki", "GET", "/payouts/beneficiaries", "/payouts/beneficiaries"))
        .resultCode
    ).toBe(200);
  });

  it("lists newest first with totals per verification status and the disabled count", async () => {
    const page = await list();
    expect(page.totalItems).toBe(9);
    const created = page.items.map((row) => String(row.created_at));
    expect(created).toEqual([...created].sort().reverse());
    expect(page.totals).toMatchObject({
      VERIFIED: 4,
      UNVERIFIED: 3,
      NAME_MISMATCH: 1,
      FAILED: 1,
      disabled: 1,
    });
  });

  it("filters by merchant, type, verification, status and searches display or verified name", async () => {
    expect((await list({ merchant_id: 2 })).items.every((row) => row.merchant_id === 2)).toBe(true);
    expect(
      (await list({ destination_type: "PAYBILL" })).items.map((row) => row.display_name)
    ).toEqual(["Kenya Power"]);
    expect(
      (await list({ verification_status: "NAME_MISMATCH" })).items.map((row) => row.display_name)
    ).toEqual(["Samuel Kiptoo"]);
    expect((await list({ status: "DISABLED" })).items.map((row) => row.display_name)).toEqual([
      "Horizon Imports FZE",
    ]);
    expect(
      (await list({ search: "baraka hardware ltd" })).items.map((row) => row.display_name)
    ).toEqual(["Baraka Hardware Ltd"]);
    expect((await named("Samuel Kiptoo")).verified_name).toBeNull();
    expect((await named("Samuel Kiptoo")).last_enquiry).toMatchObject({
      returned_name: "A N OTHER",
    });
    expect(
      (
        await call(OPERATOR, "GET", "/payouts/beneficiaries", "/payouts/beneficiaries", {
          query: { sort: "destination:asc" },
        })
      ).resultCode
    ).toBe(422);
  });

  it("shows numbers masked only, with the bank or provider and the last enquiry", async () => {
    for (const row of (await list()).items) {
      expect(row).not.toHaveProperty("destination");
      expect(String(row.destination_masked).replace(/\D/g, "").length).toBeLessThanOrEqual(11);
      if (["MOBILE_MONEY", "BANK_ACCOUNT", "PESALINK_PHONE"].includes(row.destination_type))
        expect(String(row.destination_masked).replace(/\D/g, "").length).toBeLessThanOrEqual(4);
    }
    const otieno = await named("Otieno Wekesa");
    expect(otieno).toMatchObject({
      institution: { code: "SAFKE", name: "Safaricom M-Pesa" },
      verification_status: "VERIFIED",
      last_enquiry: expect.objectContaining({ result: "MATCH", match_score: 98 }),
      created_by: { type: "ORGANISATION_APP", name: "Baraka payroll" },
    });
    expect((await named("Baraka Hardware Ltd")).institution).toEqual({
      code: "01",
      name: "KCB Bank",
    });
    expect((await named("Kenya Power")).institution).toBeNull();
  });

  it("details a beneficiary with its enquiry history, newest first, and its payouts", async () => {
    const kiptoo = await detail((await named("Samuel Kiptoo")).public_id);
    expect(kiptoo.enquiries.map((row) => row.result)).toEqual(["PARTIAL_MATCH", "ERROR"]);
    const acme = await detail((await named("Acme Traders Ltd")).public_id);
    expect(acme.payouts.count).toBe(1);
    expect(acme.payouts.last_at).toBeTruthy();
    expect(
      (
        await call(
          OPERATOR,
          "GET",
          "/payouts/beneficiaries/nope",
          "/payouts/beneficiaries/:publicId"
        )
      ).resultCode
    ).toBe(404);
  });
});

describe("POST /payouts/beneficiaries", () => {
  it("needs psp.beneficiary.manage", async () => {
    expect(
      (
        await add(
          { destination_type: "TILL", display_name: "Cafe", business_shortcode: "5512345" },
          "samuel.kariuki"
        )
      ).resultCode
    ).toBe(403);
  });

  it("checks the fields each type needs, naming the field", async () => {
    const fields = (reply: Reply) => (reply.errors ?? []).map((error) => error.field).sort();
    expect(
      fields(await add({ destination_type: "MOBILE_MONEY", display_name: "Wanjiku" }))
    ).toEqual(["mobile_provider", "phone_number"]);
    expect(
      fields(
        await add({
          destination_type: "BANK_ACCOUNT",
          display_name: "Kilimo",
          bank_code: "99",
          account_number: "12",
        })
      )
    ).toEqual(["account_number", "bank_code"]);
    expect(
      fields(
        await add({
          destination_type: "PAYBILL",
          display_name: "KPLC",
          business_shortcode: "888880",
        })
      )
    ).toEqual(["business_account_ref"]);
    expect(
      fields(
        await add({
          destination_type: "MOBILE_MONEY",
          display_name: "W",
          phone_number: "0711223344",
          mobile_provider: "SAFKE",
        })
      )
    ).toEqual(["display_name"]);
  });

  it("saves an unverified beneficiary, masked, made by the caller; the same destination twice is refused", async () => {
    const reply = await add({
      destination_type: "MOBILE_MONEY",
      display_name: "Wanjiku Kamau",
      phone_number: "0711 223 344",
      mobile_provider: "SAFKE",
    });
    expect(reply.resultCode).toBe(201);
    expect(reply.data).toMatchObject({
      destination_type: "MOBILE_MONEY",
      destination_masked: "••••••3344",
      verification_status: "UNVERIFIED",
      status: "ACTIVE",
      is_settlement_account: false,
      created_by: { type: "PLATFORM_STAFF", name: "Mercy Wambui" },
      institution: { code: "SAFKE", name: "Safaricom M-Pesa" },
    });
    expect(JSON.stringify(reply.data)).not.toContain("254711223344");
    const again = await add({
      destination_type: "MOBILE_MONEY",
      display_name: "Kamau W",
      phone_number: "+254711223344",
      mobile_provider: "SAFKE",
    });
    expect(again).toMatchObject({ resultCode: 422, errorCode: "DUPLICATE" });
    expect(again.data).toMatchObject({
      existing: { public_id: (reply.data as Row).public_id, display_name: "Wanjiku Kamau" },
    });
    expect(getMockStore().audit_log.at(-1)).toMatchObject({ action: "BENEFICIARY_ADDED" });
  });

  it("refuses a merchant without the payout feature, and replays a retried add", async () => {
    expect(
      await add({
        merchant_id: PWANI,
        destination_type: "TILL",
        display_name: "Cafe",
        business_shortcode: "5512345",
      })
    ).toMatchObject({ resultCode: 422, errorCode: "PAYOUTS_DISABLED" });
    const key = crypto.randomUUID();
    const body = {
      destination_type: "PAYBILL",
      display_name: "Nairobi Water",
      business_shortcode: "444400",
      business_account_ref: "ACME-77",
    };
    const first = await add(body, OPERATOR, key);
    expect(await add(body, OPERATOR, key)).toEqual(first);
    expect(
      getMockStore().beneficiary.filter((row) => row.display_name === "Nairobi Water")
    ).toHaveLength(1);
  });
});

describe("POST /payouts/beneficiaries/:publicId/name-enquiry", () => {
  it("needs psp.beneficiary.manage and a type the provider can look up", async () => {
    const peter = await named("Peter Njoroge");
    expect(
      (
        await act(
          peter.public_id,
          "name-enquiry",
          { updated_at: peter.updated_at },
          "samuel.kariuki"
        )
      ).resultCode
    ).toBe(403);
    const kplc = await named("Kenya Power");
    expect(
      await act(kplc.public_id, "name-enquiry", { updated_at: kplc.updated_at })
    ).toMatchObject({ resultCode: 422, errorCode: "NOT_SUPPORTED" });
    expect(
      await act(peter.public_id, "name-enquiry", { updated_at: "2026-01-01T00:00:00Z" })
    ).toMatchObject({ resultCode: 409, errorCode: "STALE_VERSION" });
  });

  it("verifies on a match and records the enquiry as the provider answered", async () => {
    const peter = await named("Peter Njoroge");
    const reply = await act(peter.public_id, "name-enquiry", { updated_at: peter.updated_at });
    expect(reply.resultCode).toBe(200);
    expect(reply.data).toMatchObject({
      verification_status: "VERIFIED",
      verified_name: "PETER NJOROGE",
    });
    const after = await detail(peter.public_id);
    expect(after.enquiries[0]).toMatchObject({
      result: "MATCH",
      returned_name: "PETER NJOROGE",
      match_score: 96,
      provider: "PESALINK",
    });
    expect(getMockStore().audit_log.at(-1)).toMatchObject({ action: "NAME_ENQUIRY_RUN" });
  });
});

describe("POST /payouts/beneficiaries/:publicId/status", () => {
  it("needs psp.beneficiary.manage, a reason both ways, and never disables the active settlement account", async () => {
    const kplc = await named("Kenya Power");
    expect(
      (
        await act(
          kplc.public_id,
          "status",
          { status: "DISABLED", reason: "Closed", updated_at: kplc.updated_at },
          "samuel.kariuki"
        )
      ).resultCode
    ).toBe(403);
    expect(
      (
        await act(kplc.public_id, "status", {
          status: "DISABLED",
          reason: " ",
          updated_at: kplc.updated_at,
        })
      ).errors?.[0]
    ).toMatchObject({ field: "reason" });
    const acme = await named("Acme Traders Ltd");
    expect(acme.is_settlement_account).toBe(true);
    expect(
      await act(acme.public_id, "status", {
        status: "DISABLED",
        reason: "Closing",
        updated_at: acme.updated_at,
      })
    ).toMatchObject({ resultCode: 422, errorCode: "SETTLEMENT_ACCOUNT" });
  });

  it("disables with the reason shown, and re-enables keeping the verification", async () => {
    const otieno = await named("Otieno Wekesa");
    const off = await act(otieno.public_id, "status", {
      status: "DISABLED",
      reason: "Left the company",
      updated_at: otieno.updated_at,
    });
    expect(off.resultCode).toBe(200);
    expect(off.data).toMatchObject({
      status: "DISABLED",
      status_description: "Left the company",
      verification_status: "VERIFIED",
    });
    expect(getMockStore().audit_log.at(-1)).toMatchObject({ action: "BENEFICIARY_DISABLED" });
    const on = await act(otieno.public_id, "status", {
      status: "ACTIVE",
      reason: "Back on payroll",
      updated_at: (off.data as Row).updated_at,
    });
    expect(on.data).toMatchObject({
      status: "ACTIVE",
      status_description: null,
      verification_status: "VERIFIED",
    });
    expect(
      await act(otieno.public_id, "status", {
        status: "ACTIVE",
        reason: "Again",
        updated_at: (on.data as Row).updated_at,
      })
    ).toMatchObject({ resultCode: 422, errorCode: "NO_CHANGE" });
  });
});
