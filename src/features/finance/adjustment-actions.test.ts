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
import { DEMO_STAFF } from "@/lib/mock-api/seed";
import { getMockStore, issueMockToken, resetMockStore } from "@/lib/mock-api/store";
import {
  decideAdjustmentAction,
  loadAdjustmentAccountsAction,
  loadAdjustmentsPageAction,
  prepareAdjustmentAction,
  reverseEntryAction,
} from "./adjustment-actions";
import type { AdjustmentDraft } from "./adjustments";

// FIN-06 actions: permission first (no BFF call), then the editor's rules on their fields, then
// the BFF's refusals passed through with their codes.

const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({
    value: issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1),
  });
const key = () => crypto.randomUUID();

function feeRefund(amount = "500"): AdjustmentDraft {
  const store = getMockStore();
  const fee = store.ledger_account.find((row) => row.account_type === "FEE_REVENUE")!;
  const merchant = store.ledger_account.find(
    (row) => row.account_type === "MERCHANT_AVAILABLE" && BigInt(row.balance) > BigInt(0)
  )!;
  return {
    currency: "KES",
    description: "Fee charged twice on SJK3L9XQ2P",
    source_reference: "received_payment:8812",
    lines: [
      { accountId: fee.id, debit: amount, credit: "" },
      { accountId: merchant.id, debit: "", credit: amount },
    ],
  };
}

beforeEach(() => {
  resetMockStore();
  sessionApi.calls = 0;
});

describe("preparing an adjustment", () => {
  it("refuses anyone without psp.ledger.adjust before calling the BFF", async () => {
    signInAs("samuel.kariuki");
    const reply = await prepareAdjustmentAction({ draft: feeRefund(), idempotencyKey: key() });
    expect(reply).toMatchObject({ success: false, resultCode: 403 });
    expect(sessionApi.calls).toBe(0);
  });

  it("puts the editor's problems on their fields before calling the BFF", async () => {
    signInAs("lucy.chebet");
    const draft = feeRefund();
    draft.lines[1].credit = "400";
    const reply = await prepareAdjustmentAction({ draft, idempotencyKey: key() });
    expect(reply.resultCode).toBe(422);
    expect(reply.fieldErrors).toEqual({ lines: "Debits and credits differ by KES 100" });
    expect(sessionApi.calls).toBe(0);
  });

  it("prepares it, returning its id, and prepares once for a retry", async () => {
    signInAs("lucy.chebet");
    const idempotencyKey = key();
    const first = await prepareAdjustmentAction({ draft: feeRefund(), idempotencyKey });
    expect(first).toMatchObject({ success: true, resultCode: 201 });
    const again = await prepareAdjustmentAction({ draft: feeRefund(), idempotencyKey });
    expect(again.data!.id).toBe(first.data!.id);
  });

  it("passes the BFF's refusal of a line through on that line", async () => {
    signInAs("lucy.chebet");
    const draft = feeRefund();
    getMockStore().ledger_account.find((row) => row.id === draft.lines[1].accountId)!.status =
      "FROZEN";
    const reply = await prepareAdjustmentAction({ draft, idempotencyKey: key() });
    expect(reply.resultCode).toBe(422);
    expect(reply.fieldErrors?.["lines.1.account_id"]).toBeTruthy();
  });
});

describe("deciding an adjustment", () => {
  const prepared = async () => {
    signInAs("lucy.chebet");
    const id = (await prepareAdjustmentAction({ draft: feeRefund(), idempotencyKey: key() })).data!
      .id;
    return getMockStore().ledger_adjustment.find((row) => row.id === id)!;
  };

  it("refuses anyone without psp.ledger.adjust, and a rejection without a reason, before the BFF", async () => {
    const row = await prepared();
    signInAs("samuel.kariuki");
    sessionApi.calls = 0;
    const input = { adjustmentId: row.id, updatedAt: row.updated_at, idempotencyKey: key() };
    expect(await decideAdjustmentAction({ ...input, decision: "APPROVED" })).toMatchObject({
      resultCode: 403,
    });
    signInAs("peter.omondi");
    const bare = await decideAdjustmentAction({ ...input, decision: "REJECTED", reason: " " });
    expect(bare.resultCode).toBe(422);
    expect(bare.fieldErrors?.reason).toBeTruthy();
    expect(sessionApi.calls).toBe(0);
  });

  it("passes the four-eyes refusal through with its code", async () => {
    const row = await prepared();
    const reply = await decideAdjustmentAction({
      adjustmentId: row.id,
      decision: "APPROVED",
      updatedAt: row.updated_at,
      idempotencyKey: key(),
    });
    expect(reply).toMatchObject({ success: false, resultCode: 403 });
    expect(reply.message).toContain("ck_adj_four_eyes");
  });

  it("approves with the version it read, returning the posted entry's id", async () => {
    const row = await prepared();
    signInAs("peter.omondi");
    const reply = await decideAdjustmentAction({
      adjustmentId: row.id,
      decision: "APPROVED",
      updatedAt: row.updated_at,
      idempotencyKey: key(),
    });
    expect(reply.success).toBe(true);
    const posted = getMockStore().ledger_adjustment.find((item) => item.id === row.id)!;
    expect(posted.status).toBe("POSTED");
    const stale = await decideAdjustmentAction({
      adjustmentId: row.id,
      decision: "REJECTED",
      reason: "Changed my mind",
      updatedAt: row.updated_at,
      idempotencyKey: key(),
    });
    expect(stale).toMatchObject({ success: false, resultCode: 409 });
  });

  it("shows the ledger's refusal with its code", async () => {
    signInAs("lucy.chebet");
    const draft = feeRefund();
    const merchant = getMockStore().ledger_account.find(
      (row) => row.id === draft.lines[1].accountId
    )!;
    const tooMuch = String(BigInt(merchant.balance) + BigInt(1));
    draft.lines = [
      { accountId: merchant.id, debit: tooMuch, credit: "" },
      { accountId: draft.lines[0].accountId, debit: "", credit: tooMuch },
    ];
    const id = (await prepareAdjustmentAction({ draft, idempotencyKey: key() })).data!.id;
    const row = getMockStore().ledger_adjustment.find((item) => item.id === id)!;
    signInAs("peter.omondi");
    const reply = await decideAdjustmentAction({
      adjustmentId: id,
      decision: "APPROVED",
      updatedAt: row.updated_at,
      idempotencyKey: key(),
    });
    expect(reply.resultCode).toBe(422);
    expect(reply.message).toContain("(ck_la_no_overdraft)");
  });
});

describe("reversing an entry", () => {
  const received = () =>
    getMockStore().ledger_entry.find((row) => row.entry_type === "PAYMENT_RECEIVED")!;

  it("refuses anyone without psp.ledger.adjust, and a short reason, before calling the BFF", async () => {
    signInAs("samuel.kariuki");
    const input = { entryId: received().ledger_entry_id, idempotencyKey: key() };
    expect(await reverseEntryAction({ ...input, reason: "Wrong merchant" })).toMatchObject({
      resultCode: 403,
    });
    signInAs("peter.omondi");
    const short = await reverseEntryAction({ ...input, reason: "no" });
    expect(short.fieldErrors?.reason).toBeTruthy();
    expect(sessionApi.calls).toBe(0);
  });

  it("returns the reversal's id, and shows the hold refusal with its code", async () => {
    signInAs("peter.omondi");
    const reply = await reverseEntryAction({
      entryId: received().ledger_entry_id,
      reason: "Posted to the wrong merchant",
      idempotencyKey: key(),
    });
    expect(reply).toMatchObject({ success: true, resultCode: 201 });
    expect(
      getMockStore().ledger_entry.find((row) => row.ledger_entry_id === reply.data!.id)
        ?.reverses_entry_id
    ).toBe(received().ledger_entry_id);
    const hold = getMockStore().ledger_entry.find((row) => row.entry_type === "PAYOUT_RESERVE")!;
    const refused = await reverseEntryAction({
      entryId: hold.ledger_entry_id,
      reason: "Testing",
      idempotencyKey: key(),
    });
    expect(refused.message).toContain("(HOLD_ENTRY)");
  });
});

describe("reads", () => {
  it("open the list to ledger viewers, and offer only active accounts in the currency", async () => {
    signInAs("john.doe");
    expect((await loadAdjustmentsPageAction({})).success).toBe(false);
    expect(sessionApi.calls).toBe(0);
    signInAs("lucy.chebet");
    const frozen = getMockStore().ledger_account.find(
      (row) => row.account_type === "MERCHANT_AVAILABLE"
    )!;
    frozen.status = "FROZEN";
    const accounts = await loadAdjustmentAccountsAction({ currency: "KES" });
    expect(accounts.success).toBe(true);
    expect(accounts.data!.length).toBeGreaterThan(2);
    expect(accounts.data!.every((row) => row.status === "ACTIVE" && row.currency === "KES")).toBe(
      true
    );
    expect(accounts.data!.some((row) => row.id === frozen.id)).toBe(false);
  });
});
