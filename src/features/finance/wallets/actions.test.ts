import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => ({ value: "session-token" }) }),
}));

const can = vi.hoisted(() => ({ codes: new Set<string>() }));
vi.mock("@/lib/auth/session-server", () => ({
  sessionCan: vi.fn(async (...codes: string[]) => codes.some((code) => can.codes.has(code))),
  requireSession: vi.fn(async () => ({ user: { id: 7 } })),
}));

import { revalidatePath } from "next/cache";
import {
  approveAllocationAction,
  approveWalletPaymentAction,
  changeWalletStatusAction,
  openWalletAction,
  proposeAllocationAction,
  proposeWalletPaymentAction,
  rejectAllocationAction,
  returnBudgetAction,
} from "./actions";

/*
 * Every action runs through the real finance-service client and transport against a fake fetch:
 * Identity signs the grants, Finance answers in its own envelope. The wallet routes are asserted
 * by what is sent (path, signed headers, body) and what the screen is told.
 */

const walletId = "11111111-1111-4111-8111-111111111111";
const allocationId = "22222222-2222-4222-8222-222222222222";
const paymentId = "33333333-3333-4333-8333-333333333333";
const reference = "ref-1";

const walletBody = (status = "ACTIVE") =>
  `{"payload":{"walletId":"${walletId}","ownerId":"ops","currency":"KES","purposeCode":"EVENTS",` +
  `"displayName":"Events","status":"${status}","statusDescription":null,"createdAt":"2026-12-19T08:00:00"}}`;
const allocationBody = (status = "PENDING_APPROVAL") =>
  `{"payload":{"allocationId":"${allocationId}","walletId":"${walletId}","kind":"ALLOCATION","status":"${status}",` +
  `"reference":"${reference}","amount":50000.00,"currency":"KES","reason":"Q1","proposedBy":7,"approvedBy":null,` +
  `"rejectedBy":null,"rejectionReason":null,"createdAt":"2026-12-19T08:00:00","decidedAt":null}}`;
const paymentBody = `{"payload":{"paymentId":"${paymentId}","reference":"${reference}","payeeName":"Acme Ltd",
  "destinationType":"MPESA","phoneNumber":"254712345678","bankCode":null,"bankAccountNumber":null,"bankAccountName":null,
  "shortCode":null,"accountReference":null,"payoutAccountId":3,"payoutAccountIdentifier":"600111","amount":1500.00,
  "currency":"KES","narration":"Invoice 7","invoiceReference":null,"status":"PENDING_APPROVAL","proposedBy":7,
  "approvedBy":null,"rejectedBy":null,"rejectionReason":null,"failureCode":null,"createdAt":"2026-12-19T08:00:00"}}`;
const approvedBody = (status: string, failureCode: string | null = null) =>
  `{"payload":{"paymentId":"${paymentId}","status":"${status}","amount":1500.00,"providerFee":10.00,"totalDebit":1510.00,"failureCode":${JSON.stringify(failureCode)}}}`;

let financeReply: () => Response;
let fetchMock: ReturnType<typeof vi.fn>;
const json = (status: number, body: string) =>
  new Response(body, { status, headers: { "Content-Type": "application/json" } });

const financeCalls = () =>
  (fetchMock.mock.calls as unknown as [URL, RequestInit][])
    .filter(([url]) => String(url).startsWith("https://finance.test"))
    .map(([url, init]) => ({
      url: new URL(String(url)),
      method: init.method,
      headers: init.headers as Record<string, string>,
      body: init.body ? JSON.parse(String(init.body)) : undefined,
    }));
const sent = () => financeCalls()[0];

beforeEach(() => {
  can.codes = new Set();
  vi.stubEnv("FINANCE_SERVICE_BASE_URL", "https://finance.test");
  vi.stubEnv("IDENTITY_API_BASE_URL", "https://identity.test/api/v1");
  financeReply = () => json(200, walletBody());
  fetchMock = vi.fn(async (url: URL) =>
    String(url).includes("/identity/auth/validate")
      ? new Response(null, {
          status: 200,
          headers: {
            "X-User-Id": "7",
            "X-User-Roles": "FINANCE_TEAM",
            "X-User-Grants-Signed": "signed.jwt",
          },
        })
      : financeReply()
  );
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

describe("opening and managing wallets", () => {
  it("opens a wallet with the purpose as a code, signed as the user, then refreshes the register", async () => {
    can.codes = new Set(["psp.platform.approve"]);
    const result = await openWalletAction({
      departmentId: " ops ",
      currency: "KES",
      purposeCode: "EVENTS",
      displayName: " Events ",
    });
    expect(result).toMatchObject({ success: true });
    expect(sent()).toMatchObject({
      method: "POST",
      headers: { "X-User-Grants-Signed": "signed.jwt", "X-User-Id": "7" },
      body: { departmentId: "ops", currency: "KES", purposeCode: "EVENTS", displayName: "Events" },
    });
    expect(sent().url.pathname).toBe("/wallets");
    expect(sent().headers["X-Finance-Ops-Token"]).toBeUndefined();
    expect(revalidatePath).toHaveBeenCalledWith("/finance/wallets");
  });

  it("refuses without the permission and calls nothing", async () => {
    can.codes = new Set(["psp.platform.propose"]);
    expect(
      await openWalletAction({
        departmentId: "ops",
        currency: "KES",
        purposeCode: "EVENTS",
        displayName: "x",
      })
    ).toMatchObject({ resultCode: 403, message: "Only Finance opens wallets" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses a purpose that is not an upper-case code before any call", async () => {
    can.codes = new Set(["psp.platform.approve"]);
    expect(
      await openWalletAction({
        departmentId: "ops",
        currency: "KES",
        purposeCode: "events 1",
        displayName: "x",
      })
    ).toMatchObject({ success: false, resultCode: 422 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("explains a department that already has a wallet in that currency", async () => {
    can.codes = new Set(["psp.platform.approve"]);
    financeReply = () =>
      json(409, '{"success":false,"message":"duplicate","errorCode":"WALLET_CONFLICT"}');
    const result = await openWalletAction({
      departmentId: "ops",
      currency: "KES",
      purposeCode: "EVENTS",
      displayName: "x",
    });
    expect(result).toMatchObject({ success: false, resultCode: 409 });
    expect(result.message).toMatch(/WALLET_CONFLICT\)$/);
  });

  it("tells a user Finance doesn't know as Finance team how to get access", async () => {
    can.codes = new Set(["psp.platform.approve"]);
    financeReply = () => json(403, '{"success":false,"message":"no","errorCode":"FORBIDDEN"}');
    const result = await changeWalletStatusAction({
      walletId,
      change: "suspend",
      reason: "Freeze",
    });
    expect(result).toMatchObject({ success: false, resultCode: 403 });
    expect(result.message).toContain("Finance team role in Identity");
  });

  it("suspends with its reason and refreshes the wallet's page", async () => {
    can.codes = new Set(["psp.platform.approve"]);
    financeReply = () => json(200, walletBody("SUSPENDED"));
    expect(
      await changeWalletStatusAction({ walletId, change: "suspend", reason: " Quarter end " })
    ).toMatchObject({ success: true });
    expect(sent().url.pathname).toBe(`/wallets/${walletId}/suspend`);
    expect(sent().body).toEqual({ reason: "Quarter end" });
    expect(revalidatePath).toHaveBeenCalledWith(`/finance/wallets/${walletId}`);
  });

  it("needs a reason of at least three characters to change status", async () => {
    can.codes = new Set(["psp.platform.approve"]);
    expect(
      await changeWalletStatusAction({ walletId, change: "close", reason: "ab" })
    ).toMatchObject({
      success: false,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("budgets", () => {
  const input = { walletId, reference, amount: "50,000", currency: "KES", reason: "Q1 budget" };

  it("proposes an allocation as whole units, waiting for a second person", async () => {
    can.codes = new Set(["psp.platform.propose"]);
    financeReply = () => json(200, allocationBody());
    const result = await proposeAllocationAction(input);
    expect(result).toMatchObject({ success: true });
    expect(result.message).toContain("Another person in Finance must approve");
    expect(sent().url.pathname).toBe(`/wallets/${walletId}/allocations`);
    expect(sent().body).toEqual({
      reference,
      amount: "50000",
      currency: "KES",
      reason: "Q1 budget",
    });
  });

  it.each(["0", "12.50", "-5", "", "1e3"])(
    "refuses the amount %j before any call",
    async (amount) => {
      can.codes = new Set(["psp.platform.propose"]);
      const result = await proposeAllocationAction({ ...input, amount });
      expect(result).toMatchObject({ success: false, resultCode: 422 });
      expect(result.fieldErrors?.amount).toBeTruthy();
      expect(fetchMock).not.toHaveBeenCalled();
    }
  );

  it("shows the proposer why they can't approve their own allocation", async () => {
    can.codes = new Set(["psp.platform.approve"]);
    financeReply = () => json(403, '{"success":false,"message":"same","errorCode":"SAME_ACTOR"}');
    const result = await approveAllocationAction({ walletId, id: allocationId });
    expect(result).toMatchObject({ success: false, resultCode: 403 });
    expect(result.message).toBe("You proposed this; another person must approve it. (SAME_ACTOR)");
    expect(sent().url.pathname).toBe(`/wallets/${walletId}/allocations/${allocationId}/approve`);
  });

  it("rejects an allocation with its reason, for approvers and proposers alike", async () => {
    can.codes = new Set(["psp.platform.propose"]);
    financeReply = () => json(200, allocationBody("REJECTED"));
    expect(
      await rejectAllocationAction({ walletId, id: allocationId, reason: "Not this quarter" })
    ).toMatchObject({ success: true });
    expect(sent().url.pathname).toBe(`/wallets/${walletId}/allocations/${allocationId}/reject`);
    expect(sent().body).toEqual({ reason: "Not this quarter" });
  });

  it("returns cents left by a provider's fee, so a wallet can be emptied and closed", async () => {
    can.codes = new Set(["psp.platform.approve"]);
    financeReply = () => json(200, allocationBody("APPROVED"));
    expect(await returnBudgetAction({ ...input, amount: "1,480.5" })).toMatchObject({
      success: true,
    });
    expect(sent().body).toMatchObject({ amount: "1480.50" });
  });

  it.each(["0", "0.00", "1.005", "-5", ""])(
    "refuses to return the amount %j before any call",
    async (amount) => {
      can.codes = new Set(["psp.platform.approve"]);
      const result = await returnBudgetAction({ ...input, amount });
      expect(result.fieldErrors?.amount).toBeTruthy();
      expect(fetchMock).not.toHaveBeenCalled();
    }
  );

  it("returns budget only for Finance approvers, and says when more than is available is asked", async () => {
    can.codes = new Set(["psp.platform.propose"]);
    expect(await returnBudgetAction(input)).toMatchObject({ resultCode: 403 });
    expect(fetchMock).not.toHaveBeenCalled();

    can.codes = new Set(["psp.platform.approve"]);
    financeReply = () =>
      json(409, '{"success":false,"message":"too much","errorCode":"WALLET_CONFLICT"}');
    const refused = await returnBudgetAction(input);
    expect(refused).toMatchObject({ success: false, resultCode: 409 });
    expect(sent().url.pathname).toBe(`/wallets/${walletId}/allocation-returns`);
  });
});

describe("wallet payments", () => {
  const mpesa = {
    walletId,
    reference,
    payeeName: "Acme Ltd",
    destinationType: "MPESA",
    phoneNumber: "254712345678",
    payoutAccountId: 3,
    payoutAccountIdentifier: "600111",
    amount: "1,500",
    currency: "KES",
    narration: "Invoice 7",
  };

  it("proposes through the wallet's route with the wallet's currency", async () => {
    can.codes = new Set(["psp.platform.propose"]);
    financeReply = () => json(200, paymentBody);
    expect(await proposeWalletPaymentAction(mpesa)).toMatchObject({ success: true });
    expect(sent().url.pathname).toBe(`/wallets/${walletId}/payments`);
    expect(sent().body).toMatchObject({ amount: 1500, currency: "KES", reference });
    expect(sent().body.walletId).toBeUndefined();
  });

  it("refuses a fraction, as for any payment", async () => {
    can.codes = new Set(["psp.platform.propose"]);
    expect(await proposeWalletPaymentAction({ ...mpesa, amount: "1,500.50" })).toMatchObject({
      success: false,
      fieldErrors: { amount: "Whole amounts only, e.g. 1,500" },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("answers a budget that can't cover the payment in plain words and keeps it waiting", async () => {
    can.codes = new Set(["psp.platform.approve"]);
    financeReply = () =>
      json(409, '{"success":false,"message":"no","errorCode":"INSUFFICIENT_ALLOCATION"}');
    const result = await approveWalletPaymentAction({ walletId, id: paymentId });
    expect(result).toMatchObject({ success: false, resultCode: 409 });
    expect(result.message).toBe(
      "The wallet's budget doesn't cover this amount and the provider's fee. (INSUFFICIENT_ALLOCATION)"
    );
  });

  it("reports a sent payment as in flight, and a refused send as a conflict that took nothing", async () => {
    can.codes = new Set(["psp.platform.approve"]);
    financeReply = () => json(202, approvedBody("HELD"));
    expect(await approveWalletPaymentAction({ walletId, id: paymentId })).toMatchObject({
      success: true,
      message: "Payment sent. It completes when the provider confirms.",
    });
    financeReply = () => json(202, approvedBody("REFUSED"));
    expect(await approveWalletPaymentAction({ walletId, id: paymentId })).toMatchObject({
      success: false,
      resultCode: 409,
      message: "Payout wouldn't send this payment, so nothing was taken from the wallet's budget.",
    });
  });

  it("says why a payment was refused or failed, in words for a known code", async () => {
    can.codes = new Set(["psp.platform.approve"]);
    financeReply = () => json(202, approvedBody("REFUSED", "INSUFFICIENT_FLOAT"));
    expect((await approveWalletPaymentAction({ walletId, id: paymentId })).message).toMatch(
      /wallet's budget\. The payout float doesn't have enough free .* \(INSUFFICIENT_FLOAT\)$/
    );
    financeReply = () => json(202, approvedBody("FAILED", "2001"));
    expect((await approveWalletPaymentAction({ walletId, id: paymentId })).message).toMatch(
      /Reason given: \(2001\)$/
    );
  });
});
