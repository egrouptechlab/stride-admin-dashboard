import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));

const can = vi.hoisted(() => ({ codes: new Set<string>() }));
vi.mock("@/lib/auth/session-server", () => ({
  sessionCan: vi.fn(async (...codes: string[]) => codes.some((code) => can.codes.has(code))),
  requireSession: vi.fn(async () => ({ user: { id: 7 } })),
}));

import { revalidatePath } from "next/cache";
import { recordFloatMovementAction, recordSettlementAction } from "./float-actions";
import { collectionAccountIdOf, payoutAccountIdOf } from "./float";

/* Runs through the real finance-service client and transport against a fake fetch. */

const input = {
  movement: "funding",
  reference: "MPESA-QX12345",
  payoutAccountId: 3,
  amount: "250,000",
  currency: "KES",
};

const ok = (payload: string) =>
  new Response(`{"resultCode":200,"success":true,"message":"OK","payload":${payload}}`, {
    status: 200,
  });
const refused = (status: number, errorCode: string, message: string) =>
  new Response(JSON.stringify({ resultCode: status, success: false, errorCode, message }), {
    status,
  });

let fetchMock: ReturnType<typeof vi.fn>;
const sent = () => {
  const [url, init] = fetchMock.mock.calls[0] as unknown as [URL, RequestInit];
  return {
    url: url.toString(),
    headers: init.headers as Record<string, string>,
    body: JSON.parse(String(init.body)),
  };
};

beforeEach(() => {
  can.codes = new Set(["backoffice.float.fund"]);
  vi.stubEnv("FINANCE_SERVICE_BASE_URL", "https://finance.test");
  vi.stubEnv("FINANCE_SERVICE_OPS_TOKEN", "ops-token");
  fetchMock = vi.fn(async () => ok(`{"journalEntryId":991}`));
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.mocked(revalidatePath).mockClear();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("recording float", () => {
  it("refuses someone without the permission and calls nothing", async () => {
    can.codes = new Set(["backoffice.ledger.view"]);
    expect(await recordFloatMovementAction(input)).toMatchObject({ resultCode: 403 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("posts a deposit with the ops token and the signed-in user as the actor", async () => {
    const reply = await recordFloatMovementAction(input);
    expect(reply).toMatchObject({ resultCode: 200, message: "Float deposit recorded." });
    const call = sent();
    expect(call.url).toBe("https://finance.test/holds/float-funding");
    expect(call.headers).toMatchObject({ "X-Finance-Ops-Token": "ops-token", "X-User-Id": "7" });
    expect(call.body).toEqual({
      reference: "MPESA-QX12345",
      payoutAccountId: 3,
      amount: "250000",
      currency: "KES",
    });
    expect(revalidatePath).toHaveBeenCalledWith("/finance/float");
  });

  it("posts a withdrawal to its own route", async () => {
    const reply = await recordFloatMovementAction({ ...input, movement: "withdrawal" });
    expect(reply).toMatchObject({ resultCode: 200, message: "Float withdrawal recorded." });
    expect(sent().url).toBe("https://finance.test/holds/float-withdrawal");
  });

  it.each([
    ["zero", "0", "Enter an amount of at least 1"],
    ["a fraction", "10.50", "Whole amounts only, e.g. 1,500"],
    ["nothing", "", "Required"],
  ])("refuses %s before calling Finance", async (_name, amount, message) => {
    const reply = await recordFloatMovementAction({ ...input, amount });
    expect(reply).toMatchObject({ resultCode: 422, fieldErrors: { amount: message } });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses a blank reference before calling Finance", async () => {
    const reply = await recordFloatMovementAction({ ...input, reference: "   " });
    expect(reply).toMatchObject({ resultCode: 422 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("explains a withdrawal larger than the free float, keeping the code", async () => {
    fetchMock.mockResolvedValue(refused(409, "INSUFFICIENT_FLOAT", "not enough"));
    const reply = await recordFloatMovementAction({ ...input, movement: "withdrawal" });
    expect(reply).toMatchObject({ resultCode: 409 });
    expect(reply.message).toContain("(INSUFFICIENT_FLOAT)");
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("never reads a timeout as a success", async () => {
    fetchMock.mockRejectedValue(new DOMException("timed out", "TimeoutError"));
    const reply = await recordFloatMovementAction(input);
    expect(reply.resultCode).toBeGreaterThanOrEqual(502);
  });
});

describe("which accounts take float records", () => {
  it("accepts a payout float and reads its payout account ID", () => {
    expect(payoutAccountIdOf({ accountType: "PAYOUT_FLOAT", ownerRef: "3" })).toBe(3);
  });
  it("leaves out clearing accounts and accounts with no usable owner", () => {
    expect(payoutAccountIdOf({ accountType: "COLLECTION_CLEARING", ownerRef: "3" })).toBeNull();
    expect(payoutAccountIdOf({ accountType: "PAYOUT_FLOAT", ownerRef: null })).toBeNull();
    expect(payoutAccountIdOf({ accountType: "PAYOUT_FLOAT", ownerRef: "x" })).toBeNull();
  });
});

describe("recording a paybill settlement", () => {
  const bank = {
    reference: "SETTLE-1",
    collectionAccountId: 5,
    amount: "1,000,000",
    providerFee: "",
    currency: "KES",
    destination: "BANK",
    bankAccountRef: "EQUITY-001",
    payoutAccountId: 0,
  };

  it("refuses someone without the permission and calls nothing", async () => {
    can.codes = new Set();
    expect(await recordSettlementAction(bank)).toMatchObject({ resultCode: 403 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends a bank settlement with no fee and no payout account", async () => {
    const reply = await recordSettlementAction(bank);
    expect(reply).toMatchObject({ resultCode: 200, message: "Paybill settlement recorded." });
    const call = sent();
    expect(call.url).toBe("https://finance.test/holds/collection-settlement");
    expect(call.headers).toMatchObject({ "X-Finance-Ops-Token": "ops-token", "X-User-Id": "7" });
    expect(call.body).toEqual({
      reference: "SETTLE-1",
      collectionAccountId: 5,
      amount: "1000000",
      currency: "KES",
      destination: "BANK",
      bankAccountRef: "EQUITY-001",
    });
  });

  it("sends a float settlement with the provider fee and no bank reference", async () => {
    await recordSettlementAction({
      ...bank,
      providerFee: "250",
      destination: "PAYOUT_FLOAT",
      bankAccountRef: "",
      payoutAccountId: 3,
    });
    expect(sent().body).toEqual({
      reference: "SETTLE-1",
      collectionAccountId: 5,
      amount: "1000000",
      providerFee: "250",
      currency: "KES",
      destination: "PAYOUT_FLOAT",
      payoutAccountId: 3,
    });
  });

  it.each([
    ["a bank settlement with no bank reference", { bankAccountRef: "" }, "bankAccountRef"],
    [
      "a float settlement with no float chosen",
      { destination: "PAYOUT_FLOAT", bankAccountRef: "" },
      "payoutAccountId",
    ],
    ["a fee with cents", { providerFee: "10.50" }, "providerFee"],
    ["a zero amount", { amount: "0" }, "amount"],
  ])("refuses %s before calling Finance", async (_name, change, field) => {
    const reply = await recordSettlementAction({ ...bank, ...change });
    expect(reply).toMatchObject({ resultCode: 422 });
    expect(reply.fieldErrors).toHaveProperty(field);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("accepts a fee of zero", async () => {
    await recordSettlementAction({ ...bank, providerFee: "0" });
    expect(sent().body.providerFee).toBe("0");
  });

  it("explains a settlement larger than the free clearing, keeping the code", async () => {
    fetchMock.mockResolvedValue(refused(409, "INSUFFICIENT_CLEARING", "too much"));
    const reply = await recordSettlementAction(bank);
    expect(reply).toMatchObject({ resultCode: 409 });
    expect(reply.message).toContain("(INSUFFICIENT_CLEARING)");
  });
});

describe("which accounts can be settled", () => {
  it("reads a collection clearing account's collection account ID", () => {
    expect(collectionAccountIdOf({ accountType: "COLLECTION_CLEARING", ownerRef: "5" })).toBe(5);
    expect(collectionAccountIdOf({ accountType: "PAYOUT_FLOAT", ownerRef: "5" })).toBeNull();
    expect(
      collectionAccountIdOf({ accountType: "COLLECTION_CLEARING", ownerRef: null })
    ).toBeNull();
  });
});
