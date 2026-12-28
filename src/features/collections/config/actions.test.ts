import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const can = vi.hoisted(() => ({ codes: new Set<string>() }));
vi.mock("@/lib/auth/session-server", () => ({
  sessionCan: vi.fn(async (...codes: string[]) => codes.some((code) => can.codes.has(code))),
}));

const api = vi.hoisted(() => ({
  updateMerchantSettings: vi.fn(),
  createService: vi.fn(),
  assignCharge: vi.fn(),
  createChargeType: vi.fn(),
  updateChargeType: vi.fn(),
  saveTier: vi.fn(),
  linkPaybill: vi.fn(),
}));
const served = vi.hoisted(() => ({ services: [] as string[] }));
vi.mock("./api", () => ({
  configApi: async (service = "collection") => {
    served.services.push(service);
    return api;
  },
}));

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  assignChargeAction,
  createChargeTypeAction,
  createServiceAction,
  linkPaybillAction,
  saveMerchantSettingsAction,
  saveTierAction,
  updateChargeTypeAction,
} from "./actions";

const saved = { ok: true, id: 7 } as const;

beforeEach(() => {
  can.codes = new Set();
  for (const fn of Object.values(api)) fn.mockReset().mockResolvedValue(saved);
  vi.mocked(revalidatePath).mockClear();
  served.services = [];
});

describe("collection configuration actions", () => {
  it("refuse without the area's permission, before calling the service", async () => {
    can.codes = new Set(["backoffice.collection.view", "backoffice.fee.manage"]);
    expect(
      await saveMerchantSettingsAction({ merchantId: 1, merchantCode: "ACME", industryMcc: "5411" })
    ).toMatchObject({ resultCode: 403 });
    expect(await linkPaybillAction({ merchantId: 1, collectionAccountId: 2 })).toMatchObject({
      resultCode: 403,
    });
    expect(api.updateMerchantSettings).not.toHaveBeenCalled();
    expect(api.linkPaybill).not.toHaveBeenCalled();
  });

  it("send a merchant code in capitals and refresh the merchant's page", async () => {
    can.codes = new Set(["backoffice.merchant.edit"]);
    const reply = await saveMerchantSettingsAction({
      merchantId: 3,
      merchantCode: " kilele ",
      industryMcc: "5251",
    });
    expect(reply).toMatchObject({ success: true, data: { id: 7 } });
    expect(api.updateMerchantSettings).toHaveBeenCalledWith(3, {
      merchantCode: "KILELE",
      industryMcc: "5251",
    });
    expect(revalidatePath).toHaveBeenCalledWith("/collections/merchants/3");
  });

  it("send the system merchant flag to payout-service, and never to collection-service", async () => {
    can.codes = new Set(["backoffice.merchant.edit"]);
    await saveMerchantSettingsAction({
      service: "payout",
      merchantId: 4,
      merchantCode: "STRIDE",
      industryMcc: "6012",
      system: true,
    });
    expect(served.services).toEqual(["payout"]);
    expect(api.updateMerchantSettings).toHaveBeenCalledWith(4, {
      merchantCode: "STRIDE",
      industryMcc: "6012",
      system: true,
    });

    api.updateMerchantSettings.mockClear();
    await saveMerchantSettingsAction({
      merchantId: 4,
      merchantCode: "STRIDE",
      industryMcc: "6012",
      system: true,
    });
    expect(api.updateMerchantSettings).toHaveBeenCalledWith(4, {
      merchantCode: "STRIDE",
      industryMcc: "6012",
    });
  });

  it("refuse fractions and send whole amounts as exact strings", async () => {
    can.codes = new Set(["backoffice.merchant.edit"]);
    const refused = await createServiceAction({
      merchantId: 1,
      serviceCode: "sales",
      notifyCustomer: true,
      minAmount: "10.50",
      maxAmount: "",
    });
    expect(refused).toMatchObject({
      resultCode: 422,
      fieldErrors: { minAmount: "Whole amounts only, e.g. 1,500", maxAmount: "Required" },
    });
    expect(api.createService).not.toHaveBeenCalled();

    await createServiceAction({
      merchantId: 1,
      serviceCode: "sales",
      notifyCustomer: false,
      minAmount: "10",
      maxAmount: "150,000",
    });
    expect(api.createService).toHaveBeenCalledWith(1, {
      serviceCode: "SALES",
      notifyCustomer: false,
      minAmount: "10",
      maxAmount: "150000",
    });
  });

  it("leave a band's optional upper limits empty as null", async () => {
    can.codes = new Set(["backoffice.fee.manage"]);
    await saveTierAction({
      feePlanId: 2,
      feeType: "PERCENT",
      minAmount: "1,001",
      maxAmount: "",
      fixedFee: "0",
      feePercent: "1.5",
      minFee: "15",
      maxFee: "",
    });
    expect(api.saveTier).toHaveBeenCalledWith(2, undefined, {
      feeType: "PERCENT",
      feePercent: "1.5",
      minAmount: "1001",
      maxAmount: null,
      fixedFee: "0",
      minFee: "15",
      maxFee: null,
    });
  });

  it("send a charge's East Africa Time dates to collection-service in UTC", async () => {
    can.codes = new Set(["backoffice.fee.manage"]);
    await assignChargeAction({
      merchantId: 1,
      serviceId: 4,
      chargeTypeId: 1,
      feePlanId: 2,
      paidBy: "CUSTOMER",
      payeeRef: "",
      effectiveFrom: "2026-12-01T00:00",
      effectiveTo: "",
    });
    expect(api.assignCharge).toHaveBeenCalledWith(4, {
      chargeTypeId: 1,
      feePlanId: 2,
      paidBy: "CUSTOMER",
      payeeRef: null,
      effectiveFrom: "2026-11-30T21:00:00",
      effectiveTo: null,
    });
    const backwards = await assignChargeAction({
      merchantId: 1,
      serviceId: 4,
      chargeTypeId: 1,
      feePlanId: 2,
      paidBy: "MERCHANT",
      payeeRef: "",
      effectiveFrom: "2026-12-01T00:00",
      effectiveTo: "2026-11-01T00:00",
    });
    expect(backwards).toMatchObject({
      resultCode: 422,
      fieldErrors: { effectiveTo: "Ends after it starts" },
    });
  });

  it("chargeDatesGoToPayoutInNairobiTime", async () => {
    can.codes = new Set(["backoffice.payout.fee_manage"]);
    await assignChargeAction({
      service: "payout",
      merchantId: 1,
      serviceId: 4,
      chargeTypeId: 1,
      feePlanId: 2,
      paidBy: "CUSTOMER",
      payeeRef: "",
      effectiveFrom: "2026-12-01T00:00",
      effectiveTo: "2026-12-31T23:30",
    });
    expect(served.services).toEqual(["payout"]);
    expect(api.assignCharge).toHaveBeenCalledWith(4, {
      chargeTypeId: 1,
      feePlanId: 2,
      paidBy: "CUSTOMER",
      payeeRef: null,
      effectiveFrom: "2026-12-01T00:00:00",
      effectiveTo: "2026-12-31T23:30:00",
    });
  });

  it("put the service's validation errors on the form's fields", async () => {
    can.codes = new Set(["backoffice.merchant.edit"]);
    api.updateMerchantSettings.mockResolvedValue({
      ok: false,
      status: 400,
      message: "Invalid input format. (VALIDATION_FAILED)",
      fieldErrors: { merchantCode: 'must match "^[A-Z][A-Z0-9]{2,7}$"' },
    });
    const reply = await saveMerchantSettingsAction({
      merchantId: 1,
      merchantCode: "ACME",
      industryMcc: "5411",
    });
    expect(reply).toMatchObject({
      resultCode: 400,
      message: "Check the highlighted fields",
      fieldErrors: { merchantCode: expect.stringContaining("must match") },
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("explain a refused dashboard key as the portal's problem, not the user's", async () => {
    can.codes = new Set(["backoffice.provider.manage"]);
    api.linkPaybill.mockResolvedValue({
      ok: false,
      status: 401,
      message: "Invalid X-Dashboard-Api-Key.",
      fieldErrors: {},
    });
    expect(await linkPaybillAction({ merchantId: 1, collectionAccountId: 2 })).toMatchObject({
      resultCode: 401,
      message: expect.stringContaining("dashboard key"),
    });
  });
});

describe("payout-service configuration through the same actions", () => {
  const band = {
    service: "payout",
    feePlanId: 4,
    feeType: "FLAT_BANDS",
    minAmount: "1",
    maxAmount: "1,000",
    fixedFee: "15",
    feePercent: "0",
    minFee: "0",
    maxFee: "",
  };

  it("needs the payout fee permission, not the collection one", async () => {
    can.codes = new Set(["backoffice.fee.manage"]);
    expect(await saveTierAction(band)).toMatchObject({ resultCode: 403 });
    expect(api.saveTier).not.toHaveBeenCalled();
  });

  it("saves to payout-service and refreshes the Payouts pages", async () => {
    can.codes = new Set(["backoffice.payout.fee_manage"]);
    expect(await saveTierAction(band)).toMatchObject({ success: true });
    expect(served.services).toEqual(["payout"]);
    expect(vi.mocked(revalidatePath).mock.calls.map(([path]) => path)).toEqual([
      "/payouts/fee-plans",
      "/payouts/fee-bands",
      "/payouts/service-charges",
    ]);
  });

  it("refuses settings payout-service doesn't have", async () => {
    can.codes = new Set(["backoffice.provider.manage", "backoffice.merchant.edit"]);
    expect(
      await linkPaybillAction({ service: "payout", merchantId: 1, collectionAccountId: 2 })
    ).toMatchObject({ resultCode: 400 });
    expect(
      await createServiceAction({
        service: "payout",
        merchantId: 1,
        serviceCode: "MOBILE_MONEY",
        notifyCustomer: false,
        minAmount: "1",
        maxAmount: "10",
      })
    ).toMatchObject({ resultCode: 400 });
    expect(api.linkPaybill).not.toHaveBeenCalled();
    expect(api.createService).not.toHaveBeenCalled();
  });
});

describe("the provider fee category", () => {
  const chargeType = {
    code: "SAFARICOM_FEE",
    name: "Safaricom fee",
    category: "PROVIDER",
    ledgerAccountCode: "PROVIDER_FEES",
    calculationBase: "AMOUNT",
    baseChargeTypeId: null,
    mandatory: false,
    sortOrder: 0,
  };

  it("providerCategoryIsPayoutOnly", async () => {
    can.codes = new Set(["backoffice.fee.manage", "backoffice.payout.fee_manage"]);
    expect(await createChargeTypeAction(chargeType)).toMatchObject({
      resultCode: 422,
      fieldErrors: { category: "Provider fees are set on Payout only" },
    });
    expect(api.createChargeType).not.toHaveBeenCalled();

    expect(await createChargeTypeAction({ ...chargeType, service: "payout" })).toMatchObject({
      success: true,
    });
    expect(api.createChargeType).toHaveBeenCalledWith(
      expect.objectContaining({ category: "PROVIDER" })
    );
  });

  it("aSignInRedirectIsNotSwallowed", async () => {
    can.codes = new Set(["backoffice.payout.fee_manage"]);
    api.createChargeType.mockImplementation(async () => redirect("/login"));
    await expect(
      createChargeTypeAction({ ...chargeType, service: "payout" })
    ).rejects.toMatchObject({ digest: expect.stringMatching(/^NEXT_REDIRECT;.*;\/login;/) });
  });

  it("providerCategoryIsRefusedForCollectionOnUpdate", async () => {
    can.codes = new Set(["backoffice.fee.manage", "backoffice.payout.fee_manage"]);
    const update = { id: 3, ...chargeType, status: "ACTIVE" };
    delete (update as { code?: string }).code;
    expect(await updateChargeTypeAction(update)).toMatchObject({
      resultCode: 422,
      fieldErrors: { category: "Provider fees are set on Payout only" },
    });
    expect(api.updateChargeType).not.toHaveBeenCalled();

    expect(await updateChargeTypeAction({ ...update, service: "payout" })).toMatchObject({
      success: true,
    });
    expect(api.updateChargeType).toHaveBeenCalledWith(
      3,
      expect.objectContaining({ category: "PROVIDER" })
    );
  });
});
