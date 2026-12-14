// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const cookieStore = { get: vi.fn() };
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => cookieStore) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
import { DEMO_STAFF } from "@/lib/mock-api/seed";
import { getMockStore, issueMockToken, resetMockStore } from "@/lib/mock-api/store";
import {
  addSettlementAccountAction,
  assignFeePlanAction,
  createApiClientAction,
  createMerchantUserAction,
  merchantUserAction,
  saveCollectionAction,
  savePayoutAction,
  saveServiceAction,
  switchAutoApprovalAction,
  switchPayoutsAction,
} from "./setup-actions";

// Server Actions for ONB-07 to ONB-10: the permission is checked before any API call, input
// rules refuse on the field, the BFF's refusals come through with their code.
const idOf = (username: string) => DEMO_STAFF.findIndex((staff) => staff.username === username) + 1;
const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({ value: issueMockToken(idOf(username)) });
const key = () => crypto.randomUUID();
const ACME = 1;
const TAUSI = 6;
const updatedAt = (rows: { updated_at: string }[]) => rows[0].updated_at;

beforeEach(() => {
  resetMockStore();
  signInAs("brian.otieno");
});

describe("collection setup actions (ONB-07)", () => {
  it("refuses a malformed merchant code, MCC or webhook before asking the BFF", async () => {
    const before = getMockStore().collection_merchant.find((row) => row.organisation_id === ACME)!;
    const result = await saveCollectionAction({
      merchantId: ACME,
      merchantCode: "1acme",
      industryMcc: "54",
      webhookUrl: "http://acme.example",
      updatedAt: before.updated_at,
      idempotencyKey: key(),
    });
    expect(result.resultCode).toBe(422);
    expect(Object.keys(result.fieldErrors ?? {}).sort()).toEqual(
      ["industryMcc", "merchantCode", "webhookUrl"].sort()
    );
  });

  it("takes service limits as whole amounts with the minimum at least 1 and the maximum not below it", async () => {
    const service = {
      merchantId: ACME,
      serviceCode: "ACME_RENT",
      currency: "KES",
      isDefault: false,
      notifyCustomer: true,
      allowsReversal: false,
      allowsPartialPayment: false,
      allowsOverpayment: false,
      idempotencyKey: key(),
    };
    const fraction = await saveServiceAction({ ...service, minAmount: "10.5", maxAmount: "100" });
    expect(fraction.fieldErrors?.minAmount).toBeTruthy();
    const below = await saveServiceAction({ ...service, minAmount: "500", maxAmount: "100" });
    expect(below.fieldErrors?.maxAmount).toBeTruthy();
    const ok = await saveServiceAction({ ...service, minAmount: "1,000", maxAmount: "50,000" });
    expect(ok.success).toBe(true);
    const saved = getMockStore().merchant_service.find((row) => row.service_code === "ACME_RENT")!;
    expect([saved.min_amount, saved.max_amount]).toEqual(["1000", "50000"]);
  });

  it("lets only holders of psp.fee.manage assign a collection fee plan", async () => {
    const windows = getMockStore().fee_plan_window.length;
    const input = {
      merchantId: ACME,
      scope: "COLLECTION",
      serviceId: 1,
      feePlanId: 2,
      feePaidByCustomer: false,
      fromDay: "2027-01-01",
      toDay: "",
      idempotencyKey: key(),
    };
    signInAs("faith.njeri"); // the COO: no fee plans
    expect((await assignFeePlanAction(input)).resultCode).toBe(403);
    expect(getMockStore().fee_plan_window.length).toBe(windows);
    signInAs("achieng.odera"); // the CBO
    const overlap = await assignFeePlanAction({ ...input, idempotencyKey: key() });
    expect(overlap.resultCode).toBe(422);
    expect(overlap.message).toMatch(/FEE_PLAN_OVERLAP|overlap/i);
  });
});

describe("payout setup actions (ONB-08)", () => {
  it("refuses a daily limit below the per-payout limit, and fractions", async () => {
    const merchant = getMockStore().payout_merchant.find((row) => row.merchant_id === ACME)!;
    const base = {
      merchantId: ACME,
      approvalRequired: true,
      approvalThreshold: "",
      webhookUrl: "",
      retryPolicyId: 1,
      updatedAt: merchant.updated_at,
      idempotencyKey: key(),
    };
    const below = await savePayoutAction({
      ...base,
      perPayoutLimit: "150,000",
      dailyLimit: "100,000",
    });
    expect(below.fieldErrors?.dailyLimit).toBeTruthy();
    const zero = await savePayoutAction({ ...base, perPayoutLimit: "0", dailyLimit: "100" });
    expect(zero.fieldErrors?.perPayoutLimit).toBeTruthy();
    const fraction = await savePayoutAction({
      ...base,
      approvalThreshold: "100.50",
      perPayoutLimit: "100",
      dailyLimit: "100",
    });
    expect(fraction.fieldErrors?.approvalThreshold).toBeTruthy();
  });

  it("lets only holders of psp.payout.enable switch payouts, and wants a reason to switch them off", async () => {
    const merchant = () => getMockStore().payout_merchant.find((row) => row.merchant_id === ACME)!;
    const input = {
      merchantId: ACME,
      enabled: false,
      reason: "",
      updatedAt: merchant().updated_at,
      idempotencyKey: key(),
    };
    signInAs("mercy.wambui");
    expect((await switchPayoutsAction(input)).resultCode).toBe(403);
    signInAs("kevin.mutua"); // the CBO
    const noReason = await switchPayoutsAction(input);
    expect(noReason.fieldErrors?.reason).toBeTruthy();
    expect(merchant().payouts_enabled).toBe(true);
    const off = await switchPayoutsAction({ ...input, reason: "Bank changing" });
    expect(off.success).toBe(true);
    expect(merchant().payouts_enabled).toBe(false);
  });

  it("switches automatic payouts only with psp.payout.enable, with a reason both ways (PAY-02)", async () => {
    const merchant = () => getMockStore().payout_merchant.find((row) => row.merchant_id === ACME)!;
    const input = {
      merchantId: ACME,
      enabled: true,
      reason: "",
      updatedAt: merchant().updated_at,
      idempotencyKey: key(),
    };
    signInAs("mercy.wambui");
    expect((await switchAutoApprovalAction(input)).resultCode).toBe(403);
    signInAs("kevin.mutua"); // the CBO
    expect((await switchAutoApprovalAction(input)).fieldErrors?.reason).toBeTruthy();
    expect(merchant().auto_approve_staff_payouts).toBe(false);
    const on = await switchAutoApprovalAction({ ...input, reason: "Trusted payroll partner" });
    expect(on.success).toBe(true);
    expect(merchant().auto_approve_staff_payouts).toBe(true);
  });

  it("never hands the account number back to the browser", async () => {
    const result = await addSettlementAccountAction({
      merchantId: ACME,
      destinationType: "BANK_ACCOUNT",
      countryCode: "KE",
      displayName: "Acme Traders Ltd",
      bankCode: "68",
      accountNumber: "0123 4567 8901",
      mobileProvider: "",
      phoneNumber: "",
      idempotencyKey: key(),
    });
    expect(result.success).toBe(true);
    expect(JSON.stringify(result)).not.toContain("012345678901");
  });
});

describe("user and API key actions (ONB-09, ONB-10)", () => {
  it("offers merchant users merchant roles only", async () => {
    const result = await createMerchantUserAction({
      merchantId: ACME,
      firstName: "Amani",
      middleName: "",
      lastName: "Juma",
      email: "amani.juma@mail.example",
      phoneNumber: "",
      jobTitle: "",
      roles: ["PSP_ADMIN"],
      idempotencyKey: key(),
    });
    expect(result.resultCode).toBe(422);
    expect(result.fieldErrors?.roles).toBeTruthy();
    const none = await createMerchantUserAction({
      merchantId: ACME,
      firstName: "Amani",
      lastName: "Juma",
      email: "amani.juma@mail.example",
      roles: [],
      idempotencyKey: key(),
    });
    expect(none.fieldErrors?.roles).toBeTruthy();
  });

  it("creates a key without an identity IP allowlist", async () => {
    const result = await createApiClientAction({
      merchantId: ACME,
      name: "Shop",
      environment: "SANDBOX",
      tokenTtlSeconds: "3600",
      roles: ["MERCHANT_MAKER"],
      idempotencyKey: key(),
    });
    expect(result.success).toBe(true);
    expect(getMockStore().api_client.at(-1)?.allowed_ips).toEqual([]);
  });

  it("returns a new key's secret once; retrying the same submission doesn't show it again", async () => {
    const input = {
      merchantId: ACME,
      name: "Shop",
      environment: "SANDBOX",
      tokenTtlSeconds: "3600",
      roles: ["MERCHANT_VIEWER"],
      idempotencyKey: key(),
    };
    const first = await createApiClientAction(input);
    expect(first.success).toBe(true);
    expect(first.secret?.clientSecret.length).toBeGreaterThanOrEqual(32);
    const retry = await createApiClientAction(input);
    expect(retry.success).toBe(true);
    expect(retry.secret).toBeNull();
  });

  it("passes the BFF's refusal of a live key through with its code", async () => {
    const result = await createApiClientAction({
      merchantId: TAUSI,
      name: "Pharmacy POS",
      environment: "LIVE",
      tokenTtlSeconds: "3600",
      roles: ["MERCHANT_MAKER"],
      idempotencyKey: key(),
    });
    expect(result.resultCode).toBe(422);
    expect(result.message).toContain("(LIVE_NOT_ALLOWED)");
  });

  it("won't send a write without its idempotency key", async () => {
    signInAs("faith.njeri"); // the COO: no payout enabling
    const result = await switchPayoutsAction({
      merchantId: ACME,
      enabled: true,
      updatedAt: updatedAt(getMockStore().payout_merchant),
    });
    expect(result.resultCode).toBe(403);
    signInAs("kevin.mutua"); // the CBO
    const unsigned = await switchPayoutsAction({
      merchantId: ACME,
      enabled: true,
      updatedAt: updatedAt(getMockStore().payout_merchant),
    });
    expect(unsigned.resultCode).toBe(422);
  });

  it("resends credentials to an active merchant user and makes a new password due", async () => {
    const link = getMockStore().organisation_user.find(
      (row) => row.organisation_id === ACME && row.status === "ACTIVE"
    )!;
    const result = await merchantUserAction({
      merchantId: ACME,
      userId: link.id,
      action: "RESEND_CREDENTIALS",
      idempotencyKey: key(),
    });
    expect(result.success).toBe(true);
    const account = getMockStore().user_account.find((row) => row.id === link.user_account_id)!;
    expect(account.password_change_required).toBe(true);
  });
});
