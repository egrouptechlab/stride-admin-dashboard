import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const can = vi.hoisted(() => ({ codes: new Set<string>() }));
vi.mock("@/lib/auth/session-server", () => ({
  sessionCan: vi.fn(async (...codes: string[]) => codes.some((code) => can.codes.has(code))),
}));

const api = vi.hoisted(() => ({
  createProviderTariff: vi.fn(),
  updateProviderTariff: vi.fn(),
  deactivateProviderTariff: vi.fn(),
}));
vi.mock("@/features/collections/config/api", () => ({ configApi: async () => api }));

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  createProviderTariffAction,
  deactivateProviderTariffAction,
  updateProviderTariffAction,
} from "./provider-tariff-actions";
import { TARIFF_OVERLAP_MESSAGE } from "./provider-tariffs";

const create = {
  paymentProviderId: 2,
  payoutType: "PAYOUT",
  chargeTypeId: 5,
  feePlanId: 9,
  effectiveFrom: "2026-12-09T01:30",
  effectiveTo: "",
};

beforeEach(() => {
  can.codes = new Set(["backoffice.payout.fee_manage"]);
  for (const fn of Object.values(api)) fn.mockReset().mockResolvedValue({ ok: true, id: 4 });
  vi.mocked(revalidatePath).mockClear();
});

describe("provider tariff actions", () => {
  it("changingTariffsNeedsFeeManage", async () => {
    can.codes = new Set(["backoffice.payout.view"]);
    const replies = [
      await createProviderTariffAction(create),
      await updateProviderTariffAction({ id: 1, ...create }),
      await deactivateProviderTariffAction({ id: 1 }),
    ];
    for (const reply of replies)
      expect(reply).toMatchObject({ resultCode: 403, message: "You can't change payout fees" });
    for (const fn of Object.values(api)) expect(fn).not.toHaveBeenCalled();
  });

  it("datesAreSentInNairobiTime", async () => {
    const reply = await createProviderTariffAction({
      ...create,
      effectiveTo: "2026-12-20T00:00",
    });
    expect(reply).toMatchObject({ success: true, message: "Provider tariff saved" });
    expect(api.createProviderTariff).toHaveBeenCalledWith({
      paymentProviderId: 2,
      payoutType: "PAYOUT",
      chargeTypeId: 5,
      feePlanId: 9,
      effectiveFrom: "2026-12-09T01:30:00",
      effectiveTo: "2026-12-20T00:00:00",
    });
    expect(revalidatePath).toHaveBeenCalledWith("/payouts/provider-tariffs");
  });

  it("leaves the end out of a new tariff that has none", async () => {
    await createProviderTariffAction(create);
    expect(api.createProviderTariff.mock.calls[0][0]).not.toHaveProperty("effectiveTo");
  });

  it("theEndMustBeAfterTheStart", async () => {
    const reply = await createProviderTariffAction({ ...create, effectiveTo: "2026-12-09T01:30" });
    expect(reply).toMatchObject({
      resultCode: 422,
      fieldErrors: { effectiveTo: "The end must be after the start" },
    });
    expect(api.createProviderTariff).not.toHaveBeenCalled();
  });

  it("refuses an unknown payout type and any extra field", async () => {
    expect(await createProviderTariffAction({ ...create, payoutType: "TOPUP" })).toMatchObject({
      resultCode: 422,
    });
    expect(await createProviderTariffAction({ ...create, status: "ACTIVE" })).toMatchObject({
      resultCode: 422,
    });
    expect(api.createProviderTariff).not.toHaveBeenCalled();
  });

  it("anOverlapIsExplained", async () => {
    api.createProviderTariff.mockResolvedValue({
      ok: false,
      status: 409,
      message: "Conflict",
      fieldErrors: {},
      code: "TARIFF_OVERLAP",
    });
    const reply = await createProviderTariffAction(create);
    expect(reply.resultCode).toBe(409);
    expect(reply.message.startsWith(TARIFF_OVERLAP_MESSAGE)).toBe(true);
    expect(reply.message).toContain("TARIFF_OVERLAP");
  });

  it("editingNeverSendsProviderOrType", async () => {
    const reply = await updateProviderTariffAction({
      id: 3,
      chargeTypeId: 5,
      feePlanId: 9,
      effectiveFrom: "2026-12-09T01:30",
      effectiveTo: "",
    });
    expect(reply).toMatchObject({ success: true });
    const [id, body] = api.updateProviderTariff.mock.calls[0];
    expect(id).toBe(3);
    expect(Object.keys(body).sort()).toEqual([
      "chargeTypeId",
      "effectiveFrom",
      "effectiveTo",
      "feePlanId",
    ]);
    expect(body.effectiveTo).toBeNull();
    expect(body.effectiveFrom).toBe("2026-12-09T01:30:00");
    // The provider and type can't be changed, so naming them is refused.
    expect(await updateProviderTariffAction({ id: 3, ...create, effectiveTo: "" })).toMatchObject({
      resultCode: 422,
    });
  });

  it("deactivateCallsTheDeactivateRoute", async () => {
    const reply = await deactivateProviderTariffAction({ id: 8 });
    expect(reply).toMatchObject({ success: true, message: "Provider tariff deactivated" });
    expect(api.deactivateProviderTariff).toHaveBeenCalledWith(8);
    expect(revalidatePath).toHaveBeenCalledWith("/payouts/provider-tariffs");
  });

  it("aSignInRedirectIsNotSwallowed", async () => {
    api.deactivateProviderTariff.mockImplementation(async () => redirect("/login"));
    await expect(deactivateProviderTariffAction({ id: 8 })).rejects.toMatchObject({
      digest: expect.stringMatching(/^NEXT_REDIRECT;.*;\/login;/),
    });
  });

  it("answers a thrown call plainly", async () => {
    api.deactivateProviderTariff.mockRejectedValue(new Error("boom"));
    expect(await deactivateProviderTariffAction({ id: 8 })).toMatchObject({
      resultCode: 500,
      message: "Could not save this change. Try again.",
    });
  });
});
