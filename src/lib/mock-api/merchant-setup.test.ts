import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import type { ApiRequest } from "../api/transport";
import { handleMockRequest } from "./handlers";
import { DEMO_STAFF } from "./seed";
import { issueMockToken, resetMockStore } from "./store";

// Collection and payout setup (spec ONB-07, ONB-08; contract → Onboarding setup and access).
// Seeded (seed-setup.ts): 1 Acme and 2 Baraka live on both, 3 Jua Kali collection without a
// paybill (configuring), 4 Mama Mboga payout only, 5 Pwani collection only, 6 Tausi captured.
const ACME = 1;
const BARAKA = 2;
const JUA_KALI = 3;
const MBOGA = 4;
const TAUSI = 6;

const idOf = (username: string) => DEMO_STAFF.findIndex((staff) => staff.username === username) + 1;
type Reply = Awaited<ReturnType<typeof handleMockRequest>> & {
  errorCode?: string;
  errors?: { field: string; message: string }[];
};
const call = (
  as: string,
  method: ApiRequest["method"],
  path: string,
  routeTemplate: ApiRequest["routeTemplate"],
  body?: unknown,
  key = crypto.randomUUID()
) =>
  handleMockRequest({
    method,
    path,
    routeTemplate,
    correlationId: "setup-test",
    token: issueMockToken(idOf(as)),
    body,
    idempotencyKey: method === "GET" ? undefined : key,
  }) as Promise<Reply>;
const fields = (reply: Reply) => (reply.errors ?? []).map((error) => error.field);

// Merchants, fee plans and enabling payouts are the CBO's (decided 2026-11-13); the COO reads them.
const OFFICER = "brian.otieno";
const APPROVER = "achieng.odera";
const CBO_FEES = "achieng.odera";
const CBO_PAYOUTS = "kevin.mutua";
const COO = "faith.njeri";

type Service = { id: number; service_code: string; is_default: boolean; updated_at: string };
type Collection = {
  synced: boolean;
  merchant_code: string | null;
  updated_at: string;
  live: boolean;
  services: (Service & { fee_plans: { id: number; updated_at: string }[] })[];
  paybills: { id: number; collection_account_id: number }[];
};
const collection = async (id: number, as = OFFICER) =>
  (await call(as, "GET", `/merchants/${id}/collection`, "/merchants/:id/collection"))
    .data as Collection;
const stage = async (id: number) =>
  ((await call(OFFICER, "GET", `/merchants/${id}`, "/merchants/:id")).data as { stage: string })
    .stage;

beforeEach(() => {
  resetMockStore();
});

describe("collection setup (ONB-07)", () => {
  it("waits for the collection service to have the merchant", async () => {
    expect((await collection(MBOGA)).synced).toBe(false);
    const reply = await call(
      OFFICER,
      "PATCH",
      `/merchants/${MBOGA}/collection`,
      "/merchants/:id/collection",
      {
        merchant_code: "MBOGA",
        industry_mcc: "5411",
        collection_webhook_url: null,
        updated_at: "x",
      }
    );
    expect(reply.errorCode).toBe("SERVICE_NOT_SYNCED");
  });

  it("takes a well-formed merchant code no other merchant has, a 4-digit MCC and an https webhook", async () => {
    const { updated_at } = await collection(JUA_KALI);
    const path = `/merchants/${JUA_KALI}/collection`;
    const bad = await call(OFFICER, "PATCH", path, "/merchants/:id/collection", {
      merchant_code: "ju",
      industry_mcc: "541",
      collection_webhook_url: "http://jua.example/hook",
      updated_at,
    });
    expect(bad.resultCode).toBe(422);
    expect(fields(bad).sort()).toEqual(
      ["collection_webhook_url", "industry_mcc", "merchant_code"].sort()
    );

    const taken = await call(OFFICER, "PATCH", path, "/merchants/:id/collection", {
      merchant_code: "ACME",
      industry_mcc: "4900",
      collection_webhook_url: null,
      updated_at,
    });
    expect(taken.errorCode).toBe("DUPLICATE");
    expect(fields(taken)).toEqual(["merchant_code"]);

    const ok = await call(OFFICER, "PATCH", path, "/merchants/:id/collection", {
      merchant_code: "JUASOLAR",
      industry_mcc: "4900",
      collection_webhook_url: "https://jua.example/hook",
      updated_at,
    });
    expect(ok.resultCode).toBe(200);
    expect((await collection(JUA_KALI)).merchant_code).toBe("JUASOLAR");
  });

  it("never edits the fields copied from identity, and refuses a stale edit", async () => {
    const { updated_at } = await collection(ACME);
    const path = `/merchants/${ACME}/collection`;
    const copied = await call(OFFICER, "PATCH", path, "/merchants/:id/collection", {
      trading_name: "Renamed",
      updated_at,
    });
    expect(copied.errorCode).toBe("UNKNOWN_FIELD");
    const stale = await call(OFFICER, "PATCH", path, "/merchants/:id/collection", {
      merchant_code: "ACME",
      industry_mcc: "5411",
      collection_webhook_url: null,
      updated_at: "2020-01-01T00:00:00.000Z",
    });
    expect(stale.resultCode).toBe(409);
  });

  it("keeps service codes unique per merchant, one active default and whole limits from 1 up", async () => {
    const path = `/merchants/${ACME}/collection/services`;
    const service = (extra: Record<string, unknown>) => ({
      service_code: "ACME_RENT",
      currency: "KES",
      is_default: false,
      notify_customer: true,
      allows_reversal: false,
      allows_partial_payment: false,
      allows_overpayment: false,
      min_amount: "10",
      max_amount: "50000",
      ...extra,
    });
    const route = "/merchants/:id/collection/services" as const;
    expect(
      (await call(OFFICER, "POST", path, route, service({ service_code: "ACME_SHOP" }))).errorCode
    ).toBe("DUPLICATE");
    expect(fields(await call(OFFICER, "POST", path, route, service({ is_default: true })))).toEqual(
      ["is_default"]
    );
    for (const limits of [
      { min_amount: "0", max_amount: "100" },
      { min_amount: "500", max_amount: "100" },
      { min_amount: "10.50", max_amount: "100" },
    ])
      expect((await call(OFFICER, "POST", path, route, service(limits))).resultCode).toBe(422);
    const created = await call(OFFICER, "POST", path, route, service({}));
    expect(created.resultCode).toBe(201);
    expect((await collection(ACME)).services.map((row) => row.service_code)).toContain("ACME_RENT");
  });

  it("links a paybill once, with at least one way to pay, and only an active paybill", async () => {
    const path = `/merchants/${JUA_KALI}/collection/paybills`;
    const route = "/merchants/:id/collection/paybills" as const;
    const link = (extra: Record<string, unknown>) => ({
      collection_account_id: 1,
      accept_merchant_prefix: true,
      accept_generated_ref: true,
      ...extra,
    });
    expect(
      fields(
        await call(
          OFFICER,
          "POST",
          path,
          route,
          link({ accept_merchant_prefix: false, accept_generated_ref: false })
        )
      )
    ).toEqual(["accept_merchant_prefix"]);
    expect(
      fields(await call(OFFICER, "POST", path, route, link({ collection_account_id: 3 })))
    ).toEqual(["collection_account_id"]);
    expect((await call(OFFICER, "POST", path, route, link({}))).resultCode).toBe(201);
    expect((await call(OFFICER, "POST", path, route, link({}))).errorCode).toBe("DUPLICATE");
  });

  it("goes live once the merchant has an active service and an active paybill link", async () => {
    expect(await stage(JUA_KALI)).toBe("CONFIGURING");
    expect((await collection(JUA_KALI)).live).toBe(false);
    await call(
      OFFICER,
      "POST",
      `/merchants/${JUA_KALI}/collection/paybills`,
      "/merchants/:id/collection/paybills",
      { collection_account_id: 1, accept_merchant_prefix: true, accept_generated_ref: false }
    );
    expect(await stage(JUA_KALI)).toBe("LIVE");
  });

  it("assigns fee plans only with psp.fee.manage, in the service's currency, without overlapping windows", async () => {
    const service = (await collection(ACME)).services[0];
    const path = `/merchants/${ACME}/collection/services/${service.id}/fee-plans`;
    const route = "/merchants/:id/collection/services/:serviceId/fee-plans" as const;
    const plan = (extra: Record<string, unknown>) => ({
      fee_plan_id: 2,
      fee_paid_by_customer: false,
      effective_from: "2027-01-01T00:00:00.000Z",
      effective_to: null,
      ...extra,
    });
    expect((await call(COO, "POST", path, route, plan({}))).resultCode).toBe(403);
    expect(fields(await call(CBO_FEES, "POST", path, route, plan({ fee_plan_id: 3 })))).toEqual([
      "fee_plan_id",
    ]);
    // The seeded window runs from March 2026 with no end.
    expect((await call(CBO_FEES, "POST", path, route, plan({}))).errorCode).toBe(
      "FEE_PLAN_OVERLAP"
    );
    expect(
      fields(
        await call(
          CBO_FEES,
          "POST",
          path,
          route,
          plan({ effective_to: "2026-12-01T00:00:00.000Z" })
        )
      )
    ).toEqual(["effective_to"]);

    const current = service.fee_plans[0];
    const ended = await call(
      CBO_FEES,
      "PATCH",
      `${path}/${current.id}`,
      "/merchants/:id/collection/services/:serviceId/fee-plans/:assignmentId",
      { effective_to: "2027-01-01T00:00:00.000Z", updated_at: current.updated_at }
    );
    expect(ended.resultCode).toBe(200);
    expect((await call(CBO_FEES, "POST", path, route, plan({}))).resultCode).toBe(201);
  });

  it("lets the COO open the merchant, but not change its collection settings", async () => {
    expect((await collection(ACME, COO)).synced).toBe(true);
    const { updated_at } = await collection(ACME);
    const reply = await call(
      COO,
      "PATCH",
      `/merchants/${ACME}/collection`,
      "/merchants/:id/collection",
      { merchant_code: "ACME", industry_mcc: "5411", collection_webhook_url: null, updated_at }
    );
    expect(reply.resultCode).toBe(403);
  });
});

type Payout = {
  synced: boolean;
  payouts_enabled: boolean;
  updated_at: string;
  live: boolean;
  fee_plans: { id: number; destination_type: string | null; updated_at: string }[];
  settlement_accounts: {
    id: string;
    destination_masked: string;
    verification_status: string;
    is_settlement_account: boolean;
    updated_at: string;
    country_code: string;
  }[];
};
const payout = async (id: number, as = OFFICER) =>
  (await call(as, "GET", `/merchants/${id}/payout`, "/merchants/:id/payout")).data as Payout;

describe("payout setup (ONB-08)", () => {
  const settings = (updated_at: string, extra: Record<string, unknown> = {}) => ({
    approval_required: true,
    approval_threshold: "50000",
    per_payout_limit: "150000",
    daily_limit: "1000000",
    payout_webhook_url: null,
    webhook_retry_policy_id: 1,
    updated_at,
    ...extra,
  });

  it("waits for the payout service to have the merchant", async () => {
    expect((await payout(JUA_KALI)).synced).toBe(false);
    expect((await payout(TAUSI)).synced).toBe(false);
  });

  it("takes whole limits with a per-payout limit above 0 and a daily limit at least as large", async () => {
    const { updated_at } = await payout(ACME);
    const path = `/merchants/${ACME}/payout`;
    const route = "/merchants/:id/payout" as const;
    for (const [extra, field] of [
      [{ per_payout_limit: "0" }, "per_payout_limit"],
      [{ per_payout_limit: "150000", daily_limit: "100000" }, "daily_limit"],
      [{ approval_threshold: "100.5" }, "approval_threshold"],
      [{ payout_webhook_url: "http://acme.example" }, "payout_webhook_url"],
      [{ webhook_retry_policy_id: 99 }, "webhook_retry_policy_id"],
    ] as const)
      expect(
        fields(await call(OFFICER, "PATCH", path, route, settings(updated_at, extra)))
      ).toEqual([field]);
    const ok = await call(
      OFFICER,
      "PATCH",
      path,
      route,
      settings(updated_at, { approval_threshold: null, daily_limit: "150000" })
    );
    expect(ok.resultCode).toBe(200);
  });

  it("assigns payout fee plans with psp.payout.fee_manage, without overlap for the same destination type", async () => {
    const path = `/merchants/${ACME}/payout/fee-plans`;
    const route = "/merchants/:id/payout/fee-plans" as const;
    const plan = (extra: Record<string, unknown>) => ({
      destination_type: null,
      fee_plan_id: 4,
      effective_from: "2027-01-01T00:00:00.000Z",
      effective_to: null,
      ...extra,
    });
    expect((await call(COO, "POST", path, route, plan({}))).resultCode).toBe(403);
    expect((await call(CBO_PAYOUTS, "POST", path, route, plan({}))).errorCode).toBe(
      "FEE_PLAN_OVERLAP"
    );
    expect(
      (
        await call(
          CBO_PAYOUTS,
          "POST",
          path,
          route,
          plan({ destination_type: "BANK_ACCOUNT", fee_plan_id: 5 })
        )
      ).resultCode
    ).toBe(201);
    expect(fields(await call(CBO_PAYOUTS, "POST", path, route, plan({ fee_plan_id: 6 })))).toEqual([
      "fee_plan_id",
    ]);
  });

  it("adds a settlement account masked, verifies it by name enquiry, and keeps one per country", async () => {
    const base = `/merchants/${ACME}/payout/settlement-accounts`;
    const added = await call(OFFICER, "POST", base, "/merchants/:id/payout/settlement-accounts", {
      destination_type: "BANK_ACCOUNT",
      country_code: "KE",
      display_name: "Acme Traders Ltd",
      bank_code: "68",
      account_number: "0123456789012",
    });
    expect(added.resultCode).toBe(201);
    expect(JSON.stringify(added)).not.toContain("0123456789012");
    const fresh = (await payout(ACME)).settlement_accounts.find(
      (row) => row.destination_masked === "••••••9012"
    )!;
    expect(fresh.destination_masked).toMatch(/9012$/);
    expect(fresh.verification_status).toBe("UNVERIFIED");

    const designate = (row: { id: string; updated_at: string }) =>
      call(
        OFFICER,
        "POST",
        `${base}/${row.id}/designate`,
        "/merchants/:id/payout/settlement-accounts/:beneficiaryId/designate",
        { updated_at: row.updated_at }
      );
    expect((await designate(fresh)).errorCode).toBe("NOT_VERIFIED");

    const enquiry = await call(
      OFFICER,
      "POST",
      `${base}/${fresh.id}/name-enquiry`,
      "/merchants/:id/payout/settlement-accounts/:beneficiaryId/name-enquiry"
    );
    expect(enquiry.resultCode).toBe(200);
    const verified = (await payout(ACME)).settlement_accounts.find((row) => row.id === fresh.id)!;
    expect(verified.verification_status).toBe("VERIFIED");
    expect((await designate(verified)).resultCode).toBe(200);
    const kenyan = (await payout(ACME)).settlement_accounts.filter(
      (row) => row.is_settlement_account && row.country_code === "KE"
    );
    expect(kenyan.map((row) => row.id)).toEqual([fresh.id]);
  });

  it("leaves an account whose name doesn't match unverified for settlement", async () => {
    const base = `/merchants/${ACME}/payout/settlement-accounts`;
    await call(OFFICER, "POST", base, "/merchants/:id/payout/settlement-accounts", {
      destination_type: "BANK_ACCOUNT",
      country_code: "KE",
      display_name: "Acme Traders Ltd",
      bank_code: "68",
      // The mock's bank finds no such account for numbers ending 0000.
      account_number: "0123456780000",
    });
    const row = (await payout(ACME)).settlement_accounts.find(
      (account) => account.destination_masked === "••••••0000"
    )!;
    await call(
      OFFICER,
      "POST",
      `${base}/${row.id}/name-enquiry`,
      "/merchants/:id/payout/settlement-accounts/:beneficiaryId/name-enquiry"
    );
    expect(
      (await payout(ACME)).settlement_accounts.find((account) => account.id === row.id)!
        .verification_status
    ).toBe("FAILED");
  });

  it("enables payouts only with psp.payout.enable and only while the merchant is active in identity", async () => {
    const path = `/merchants/${BARAKA}/payout/enabled`;
    const route = "/merchants/:id/payout/enabled" as const;
    const { updated_at } = await payout(BARAKA);
    expect(
      (await call(COO, "POST", path, route, { enabled: false, reason: "Paused", updated_at }))
        .resultCode
    ).toBe(403);
    expect(
      fields(await call(CBO_PAYOUTS, "POST", path, route, { enabled: false, updated_at }))
    ).toEqual(["reason"]);
    const off = await call(CBO_PAYOUTS, "POST", path, route, {
      enabled: false,
      reason: "Settlement bank changing",
      updated_at,
    });
    expect(off.resultCode).toBe(200);

    // Suspending both features makes the merchant SUSPENDED in identity.
    for (const feature of ["COLLECTION", "PAYOUT"])
      await call(APPROVER, "POST", `/merchants/${BARAKA}/features`, "/merchants/:id/features", {
        feature,
        action: "SUSPEND",
        reason: "Under review",
      });
    const on = await call(CBO_PAYOUTS, "POST", path, route, {
      enabled: true,
      updated_at: (await payout(BARAKA)).updated_at,
    });
    expect(on.errorCode).toBe("MERCHANT_NOT_ACTIVE");
  });

  it("says which currency the payout limits and fee plans are in (rule 6: the service owns it)", async () => {
    expect(((await payout(ACME)) as Payout & { currency: string }).currency).toBe("KES");
  });

  it("refuses a payout settings edit based on an old version (rule 13)", async () => {
    const reply = await call(
      OFFICER,
      "PATCH",
      `/merchants/${ACME}/payout`,
      "/merchants/:id/payout",
      settings("2020-01-01T00:00:00.000Z")
    );
    expect(reply.resultCode).toBe(409);
    expect(reply.errorCode).toBe("STALE_VERSION");
  });

  it("takes only the fields the contract lists for each kind of fee plan", async () => {
    const service = (await collection(ACME)).services[0];
    const window = {
      fee_plan_id: 2,
      effective_from: "2030-01-01T00:00:00.000Z",
      effective_to: null,
    };
    const collectionPlan = await call(
      CBO_FEES,
      "POST",
      `/merchants/${ACME}/collection/services/${service.id}/fee-plans`,
      "/merchants/:id/collection/services/:serviceId/fee-plans",
      { ...window, fee_paid_by_customer: false, destination_type: "BANK_ACCOUNT" }
    );
    expect(collectionPlan.errorCode).toBe("UNKNOWN_FIELD");
    const payoutPlan = await call(
      CBO_PAYOUTS,
      "POST",
      `/merchants/${ACME}/payout/fee-plans`,
      "/merchants/:id/payout/fee-plans",
      { ...window, fee_plan_id: 5, destination_type: "BANK_ACCOUNT", fee_paid_by_customer: true }
    );
    expect(payoutPlan.errorCode).toBe("UNKNOWN_FIELD");
  });

  it("lets the payout approver open the merchant to do it", async () => {
    expect((await payout(ACME, CBO_PAYOUTS)).synced).toBe(true);
  });

  it("counts payout as live only while payouts are enabled", async () => {
    expect(await stage(MBOGA)).toBe("LIVE");
    await call(
      CBO_PAYOUTS,
      "POST",
      `/merchants/${MBOGA}/payout/enabled`,
      "/merchants/:id/payout/enabled",
      {
        enabled: false,
        reason: "Paused by the merchant",
        updated_at: (await payout(MBOGA)).updated_at,
      }
    );
    expect(await stage(MBOGA)).toBe("CONFIGURING");
  });
});

describe("automatic payouts for staff-made payouts (PAY-02, decided 2026-11-12)", () => {
  const path = `/merchants/${MBOGA}/payout/auto-approval`;
  const route = "/merchants/:id/payout/auto-approval" as const;
  type WithAuto = Payout & { auto_approve_staff_payouts: boolean };

  it("is off by default and shown on the payout setup", async () => {
    expect(((await payout(MBOGA)) as WithAuto).auto_approve_staff_payouts).toBe(false);
  });

  it("is switched only with psp.payout.enable, with a reason both ways, on the current version", async () => {
    const { updated_at } = await payout(MBOGA);
    const on = { enabled: true, reason: "Trusted payroll partner", updated_at };
    expect((await call(COO, "POST", path, route, on)).resultCode).toBe(403);
    expect(fields(await call(CBO_PAYOUTS, "POST", path, route, { ...on, reason: " " }))).toEqual([
      "reason",
    ]);
    expect(
      (
        await call(CBO_PAYOUTS, "POST", path, route, {
          ...on,
          updated_at: "2026-01-01T00:00:00Z",
        })
      ).resultCode
    ).toBe(409);
    const reply = await call(CBO_PAYOUTS, "POST", path, route, on);
    expect(reply.resultCode).toBe(200);
    expect((reply.data as WithAuto).auto_approve_staff_payouts).toBe(true);
    const off = await call(CBO_PAYOUTS, "POST", path, route, {
      enabled: false,
      reason: "Back to two-person approval",
      updated_at: (reply.data as WithAuto).updated_at,
    });
    expect((off.data as WithAuto).auto_approve_staff_payouts).toBe(false);
  });
});
