import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const cookieStore = { get: vi.fn() };
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => cookieStore) }));
const sessionApi = vi.hoisted(() => ({ calls: 0 }));
vi.mock("@/lib/api/session-api", async (original) => {
  const actual = await original<typeof import("@/lib/api/session-api")>();
  return {
    ...actual,
    withSessionApi: (async (...args: Parameters<typeof actual.withSessionApi>) => {
      sessionApi.calls += 1;
      return actual.withSessionApi(...args);
    }) as typeof actual.withSessionApi,
  };
});
import { PERMISSIONS } from "@/lib/auth/catalog";
import { DEMO_STAFF } from "@/lib/mock-api/seed";
import { giveCustomRole } from "@/test/custom-role";
import { getMockStore, issueMockToken, resetMockStore } from "@/lib/mock-api/store";
import {
  loadBalancesPageAction,
  loadHoldsPageAction,
  loadStatementAction,
  setMerchantAccountsStatusAction,
} from "./actions";

const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({
    value: issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1),
  });
const key = () => crypto.randomUUID();

beforeEach(() => {
  resetMockStore();
  sessionApi.calls = 0;
});

describe("finance reads (FIN-01, FIN-02, FIN-05)", () => {
  it("open balances and holds to payout viewers, statements to ledger viewers only", async () => {
    // Payout view without ledger view: no built-in role has it, so a custom role.
    giveCustomRole("mercy.wambui", [PERMISSIONS.payoutView]);
    signInAs("mercy.wambui");
    expect((await loadBalancesPageAction({})).success).toBe(true);
    expect((await loadHoldsPageAction({})).success).toBe(true);
    sessionApi.calls = 0;
    expect(
      (await loadStatementAction({ accountId: 1, fromDay: "2026-11-01", toDay: "2026-11-13" }))
        .success
    ).toBe(false);
    signInAs("john.doe");
    expect((await loadBalancesPageAction({})).success).toBe(false);
    expect(sessionApi.calls).toBe(0);
  });

  it("refuse malformed filters and periods before calling the BFF", async () => {
    signInAs("peter.omondi");
    expect((await loadBalancesPageAction({ pageSize: 500 })).success).toBe(false);
    expect((await loadHoldsPageAction({ status: "OPEN" as "ACTIVE" })).success).toBe(false);
    expect(
      (await loadStatementAction({ accountId: 1, fromDay: "13/11/2026", toDay: "2026-11-13" }))
        .success
    ).toBe(false);
    expect(
      (await loadStatementAction({ accountId: 1, fromDay: "2026-11-13", toDay: "2026-11-01" }))
        .success
    ).toBe(false);
    expect(sessionApi.calls).toBe(0);
  });

  it("give a statement with balances as exact strings, from EAT days", async () => {
    signInAs("peter.omondi");
    const account = getMockStore().ledger_account.find(
      (row) => row.account_type === "MERCHANT_AVAILABLE"
    )!;
    const reply = await loadStatementAction({
      accountId: account.id,
      fromDay: "2020-01-01",
      toDay: "2030-12-31",
    });
    expect(reply.success).toBe(true);
    expect(reply.data!.closingBalance).toBe(account.balance);
    expect(reply.data!.items.every((line) => /^-?\d+$/.test(line.balanceAfter))).toBe(true);
  });
});

describe("freezing a merchant's accounts (FIN-01)", () => {
  const current = async () => {
    signInAs("peter.omondi");
    return (await loadBalancesPageAction({})).data!.items[0];
  };

  it("refuses anyone without psp.ledger.adjust before calling the BFF", async () => {
    const row = await current();
    signInAs("samuel.kariuki"); // the CEO reads, changes nothing
    sessionApi.calls = 0;
    const reply = await setMerchantAccountsStatusAction({
      merchantId: row.merchantId,
      currency: row.currency,
      action: "FREEZE",
      reason: "Fraud check",
      availableVersion: row.availableAccount.version,
      reservedVersion: row.reservedAccount.version,
      idempotencyKey: key(),
    });
    expect(reply).toMatchObject({ success: false, resultCode: 403 });
    expect(sessionApi.calls).toBe(0);
  });

  it("needs a reason of 3 to 255 characters, on the field", async () => {
    const row = await current();
    signInAs("grace.akinyi");
    sessionApi.calls = 0;
    for (const reason of ["  ", "ok", "x".repeat(256)]) {
      const reply = await setMerchantAccountsStatusAction({
        merchantId: row.merchantId,
        currency: row.currency,
        action: "FREEZE",
        reason,
        availableVersion: row.availableAccount.version,
        reservedVersion: row.reservedAccount.version,
        idempotencyKey: key(),
      });
      expect(reply.resultCode, reason).toBe(422);
      expect(reply.fieldErrors?.reason).toBeTruthy();
    }
    expect(sessionApi.calls).toBe(0);
  });

  it("freezes with the versions it read, and passes a stale refusal through with its code", async () => {
    const row = await current();
    signInAs("grace.akinyi");
    const input = {
      merchantId: row.merchantId,
      currency: row.currency,
      action: "FREEZE" as const,
      reason: "  Fraud investigation  ",
      availableVersion: row.availableAccount.version,
      reservedVersion: row.reservedAccount.version,
    };
    const frozen = await setMerchantAccountsStatusAction({ ...input, idempotencyKey: key() });
    expect(frozen.success).toBe(true);
    const audit = getMockStore().audit_log.find(
      (entry) => entry.action === "LEDGER_ACCOUNTS_FROZEN"
    )!;
    expect(JSON.stringify(audit.new_values)).toContain('"Fraud investigation"');
    const stale = await setMerchantAccountsStatusAction({
      ...input,
      action: "UNFREEZE",
      idempotencyKey: key(),
    });
    expect(stale).toMatchObject({ success: false, resultCode: 409 });
    expect(stale.message).toContain("STALE_VERSION");
  });
});
