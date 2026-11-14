import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { handleMockRequest } from "./handlers";
import { DEMO_STAFF } from "./seed";
import { normalSide } from "./seed-ledger";
import { getMockStore, resetMockStore, issueMockToken } from "./store";
import type { ApiRequest } from "../api/transport";

// FIN-06 (contract → Adjustments and reversals): adjustments are maker-checker and post only when
// approved; reversals post at once, once, and never for an entry tied to a payout hold.

const PREPARER = "lucy.chebet"; // Finance
const APPROVER = "peter.omondi"; // Finance
const CEO = "samuel.kariuki"; // reads, changes nothing
const ADMIN = "john.doe"; // no area

const idOf = (username: string) => DEMO_STAFF.findIndex((staff) => staff.username === username) + 1;

type Reply<T = unknown> = {
  resultCode: number;
  success: boolean;
  message: string;
  errorCode?: string;
  errors?: { field: string; message: string }[];
  data: T;
};
function call<T = unknown>(
  as: string,
  method: ApiRequest["method"],
  path: string,
  routeTemplate: ApiRequest["routeTemplate"],
  extra: { query?: Record<string, string>; body?: unknown; key?: string } = {}
) {
  return handleMockRequest({
    method,
    path,
    routeTemplate,
    query: extra.query,
    correlationId: "adjustments-test",
    token: issueMockToken(idOf(as)),
    body: extra.body,
    idempotencyKey: method === "GET" ? undefined : (extra.key ?? crypto.randomUUID()),
  }) as Promise<Reply<T>>;
}

type Line = {
  account: { id: number; balance: string; status: string };
  debit: string;
  credit: string;
};
type Adjustment = {
  id: number;
  status: string;
  total_amount: string;
  lines: Line[];
  requested_by: { id: number; name: string };
  decided_by: { id: number; name: string } | null;
  decision_reason: string | null;
  ledger_entry_id: number | null;
  updated_at: string;
  can_decide: boolean;
  cannot_decide_reason: string | null;
};
type Entry = {
  id: number;
  entry_type: string;
  source_system: string;
  source_reference: string;
  idempotency_key: string;
  description: string;
  created_by: { kind: string; id?: number };
  reverses_entry_id: number | null;
  reversed_by_entry_id: number | null;
  can_reverse: boolean;
  cannot_reverse_reason: string | null;
  adjustment: { id: number; requested_by: string; decided_by: string } | null;
  lines: { account: { id: number }; debit: string; credit: string; balance_after: string }[];
};

const accountOf = (type: string, nth = 0) =>
  getMockStore().ledger_account.filter((row) => row.account_type === type)[nth];
const balanceOf = (id: number) =>
  getMockStore().ledger_account.find((row) => row.id === id)!.balance;

/** Fee charged twice: give it back from fee revenue to the merchant. */
function feeRefund(amount = "500") {
  const fee = accountOf("FEE_REVENUE");
  const merchant = getMockStore().ledger_account.find(
    (row) => row.account_type === "MERCHANT_AVAILABLE" && BigInt(row.balance) > BigInt(0)
  )!;
  return {
    fee,
    merchant,
    body: {
      currency: "KES",
      description: "Fee charged twice on SJK3L9XQ2P",
      source_reference: "received_payment:8812",
      lines: [
        { account_id: fee.id, debit: amount },
        { account_id: merchant.id, credit: amount },
      ],
    },
  };
}

const prepare = (body: unknown, as = PREPARER, key?: string) =>
  call<Adjustment>(as, "POST", "/ledger/adjustments", "/ledger/adjustments", { body, key });
const decide = (adjustment: Adjustment, body: Record<string, unknown>, as = APPROVER) =>
  call<Adjustment>(
    as,
    "POST",
    `/ledger/adjustments/${adjustment.id}/decision`,
    "/ledger/adjustments/:id/decision",
    { body: { updated_at: adjustment.updated_at, ...body } }
  );
const entry = async (id: number, as = APPROVER) =>
  (await call<Entry>(as, "GET", `/ledger/entries/${id}`, "/ledger/entries/:id")).data;
const reverse = (id: number, reason: unknown, as = APPROVER, key?: string) =>
  call<Entry>(as, "POST", `/ledger/entries/${id}/reversal`, "/ledger/entries/:id/reversal", {
    body: { reason },
    key,
  });
const fieldsOf = (reply: Reply) => (reply.errors ?? []).map((error) => error.field).sort();

beforeEach(() => resetMockStore());

describe("preparing an adjustment", () => {
  it("needs psp.ledger.adjust", async () => {
    expect((await prepare(feeRefund().body, CEO)).resultCode).toBe(403);
  });

  it("saves it waiting for approval and posts nothing", async () => {
    const entries = getMockStore().ledger_entry.length;
    const { fee, merchant, body } = feeRefund();
    const feeBefore = fee.balance;
    const reply = await prepare(body);
    expect(reply.resultCode).toBe(201);
    expect(reply.data).toMatchObject({
      status: "PENDING_APPROVAL",
      total_amount: "500",
      requested_by: { id: idOf(PREPARER) },
      ledger_entry_id: null,
      can_decide: false,
      cannot_decide_reason: "You prepared this adjustment",
    });
    expect(reply.data.lines.map((row) => row.account.id)).toEqual([fee.id, merchant.id]);
    expect(getMockStore().ledger_entry).toHaveLength(entries);
    expect(balanceOf(fee.id)).toBe(feeBefore);
    expect(getMockStore().audit_log.at(-1)!.action).toBe("LEDGER_ADJUSTMENT_PREPARED");
  });

  it("prepares once for a retried submission", async () => {
    const key = crypto.randomUUID();
    const first = await prepare(feeRefund().body, PREPARER, key);
    const again = await prepare(feeRefund().body, PREPARER, key);
    expect(again.data.id).toBe(first.data.id);
    expect(getMockStore().ledger_adjustment.filter((row) => row.id === first.data.id)).toHaveLength(
      1
    );
  });

  it("refuses an unbalanced entry, a line with both sides and a fractional amount, on their fields", async () => {
    const { fee, merchant, body } = feeRefund();
    const reply = await prepare({
      ...body,
      lines: [
        { account_id: fee.id, debit: "500", credit: "500" },
        { account_id: merchant.id, credit: "12.50" },
        { account_id: accountOf("SUSPENSE").id, credit: "100" },
      ],
    });
    expect(reply).toMatchObject({ resultCode: 422, errorCode: "VALIDATION" });
    expect(fieldsOf(reply)).toEqual(["lines.0.debit", "lines.1.credit"]);
    const unbalanced = await prepare({
      ...body,
      lines: [
        { account_id: fee.id, debit: "1500" },
        { account_id: merchant.id, credit: "1000" },
      ],
    });
    expect(unbalanced.errors).toEqual([
      { field: "lines", message: "Debits and credits differ by KES 500" },
    ]);
  });

  it("refuses fewer than two lines, a repeated account, and missing text", async () => {
    const { fee, body } = feeRefund();
    const reply = await prepare({
      currency: "KES",
      description: "",
      source_reference: "",
      lines: [{ account_id: fee.id, debit: "500" }],
    });
    expect(fieldsOf(reply)).toEqual(["description", "lines", "source_reference"]);
    const twice = await prepare({
      ...body,
      lines: [
        { account_id: fee.id, debit: "500" },
        { account_id: fee.id, credit: "500" },
      ],
    });
    expect(fieldsOf(twice)).toEqual(["lines.1.account_id"]);
  });

  it("refuses an unknown, frozen or other-currency account on its line", async () => {
    const { fee, merchant, body } = feeRefund();
    const unknown = await prepare({
      ...body,
      lines: [
        { account_id: 999999, debit: "500" },
        { account_id: merchant.id, credit: "500" },
      ],
    });
    expect(fieldsOf(unknown)).toEqual(["lines.0.account_id"]);
    getMockStore().ledger_account.find((row) => row.id === merchant.id)!.status = "FROZEN";
    expect(fieldsOf(await prepare(body))).toEqual(["lines.1.account_id"]);
    getMockStore().ledger_account.find((row) => row.id === merchant.id)!.status = "ACTIVE";
    getMockStore().ledger_account.find((row) => row.id === fee.id)!.currency = "UGX";
    expect(fieldsOf(await prepare(body))).toEqual(["lines.0.account_id"]);
  });

  it("refuses a field the route doesn't take", async () => {
    const reply = await prepare({ ...feeRefund().body, entry_type: "PAYMENT_RECEIVED" });
    expect(reply).toMatchObject({ resultCode: 422, errorCode: "UNKNOWN_FIELD" });
  });
});

describe("deciding an adjustment (maker-checker)", () => {
  it("refuses the preparer: nobody decides their own", async () => {
    const prepared = (await prepare(feeRefund().body)).data;
    const reply = await decide(prepared, { decision: "APPROVED" }, PREPARER);
    expect(reply).toMatchObject({ resultCode: 403, errorCode: "ck_adj_four_eyes" });
  });

  it("refuses anyone without psp.ledger.adjust", async () => {
    const prepared = (await prepare(feeRefund().body)).data;
    expect((await decide(prepared, { decision: "APPROVED" }, CEO)).resultCode).toBe(403);
  });

  it("posts a balanced ADJUSTMENT entry when another person approves", async () => {
    const { fee, merchant, body } = feeRefund("500");
    const [feeBefore, merchantBefore] = [fee.balance, merchant.balance];
    const prepared = (await prepare(body)).data;
    const reply = await decide(prepared, { decision: "APPROVED" });
    expect(reply.resultCode).toBe(200);
    expect(reply.data).toMatchObject({
      status: "POSTED",
      decided_by: { id: idOf(APPROVER) },
      can_decide: false,
    });
    const posted = await entry(reply.data.ledger_entry_id!);
    expect(posted).toMatchObject({
      entry_type: "ADJUSTMENT",
      source_system: "OPS",
      source_reference: "received_payment:8812",
      idempotency_key: `ADJUSTMENT:${prepared.id}`,
      description: "Fee charged twice on SJK3L9XQ2P",
      created_by: { kind: "STAFF", id: idOf(PREPARER) },
      adjustment: { id: prepared.id, requested_by: "Lucy Chebet", decided_by: "Peter Omondi" },
    });
    // Fee revenue is credit-normal: a debit lowers it; the merchant's credit raises theirs.
    expect(balanceOf(fee.id)).toBe(String(BigInt(feeBefore) - BigInt(500)));
    expect(balanceOf(merchant.id)).toBe(String(BigInt(merchantBefore) + BigInt(500)));
    expect(posted.lines.map((row) => row.balance_after)).toEqual([
      balanceOf(fee.id),
      balanceOf(merchant.id),
    ]);
    const controls = await call<{ healthy: boolean }>(
      APPROVER,
      "GET",
      "/ledger/controls",
      "/ledger/controls"
    );
    expect(controls.data.healthy).toBe(true);
    expect(getMockStore().audit_log.at(-1)!.action).toBe("LEDGER_ADJUSTMENT_APPROVED");
  });

  it("decides once: a stale or second decision is refused", async () => {
    const prepared = (await prepare(feeRefund().body)).data;
    expect((await decide(prepared, { decision: "APPROVED" })).success).toBe(true);
    const again = await decide(prepared, { decision: "APPROVED" }, "grace.akinyi");
    expect(again).toMatchObject({ resultCode: 409, errorCode: "STALE_VERSION" });
    expect(
      getMockStore().ledger_entry.filter(
        (row) =>
          row.entry_type === "ADJUSTMENT" && row.idempotency_key === `ADJUSTMENT:${prepared.id}`
      )
    ).toHaveLength(1);
  });

  it("needs a reason to reject, and posts nothing", async () => {
    const entries = getMockStore().ledger_entry.length;
    const prepared = (await prepare(feeRefund().body)).data;
    const bare = await decide(prepared, { decision: "REJECTED", reason: " " });
    expect(fieldsOf(bare)).toEqual(["reason"]);
    const reply = await decide(prepared, { decision: "REJECTED", reason: "Wrong merchant" });
    expect(reply.data).toMatchObject({ status: "REJECTED", decision_reason: "Wrong merchant" });
    expect(getMockStore().ledger_entry).toHaveLength(entries);
    expect(getMockStore().audit_log.at(-1)!.action).toBe("LEDGER_ADJUSTMENT_REJECTED");
  });

  it("keeps it waiting when the ledger refuses: a balance would go below zero", async () => {
    const { fee, merchant } = feeRefund();
    // Take more from the merchant than it holds.
    const prepared = (
      await prepare({
        ...feeRefund().body,
        lines: [
          { account_id: merchant.id, debit: String(BigInt(merchant.balance) + BigInt(1)) },
          { account_id: fee.id, credit: String(BigInt(merchant.balance) + BigInt(1)) },
        ],
      })
    ).data;
    const entries = getMockStore().ledger_entry.length;
    const merchantBefore = merchant.balance;
    const reply = await decide(prepared, { decision: "APPROVED" });
    expect(reply).toMatchObject({ resultCode: 422, errorCode: "ck_la_no_overdraft" });
    expect(reply.message).toContain(merchant.name);
    expect(getMockStore().ledger_entry).toHaveLength(entries);
    expect(balanceOf(merchant.id)).toBe(merchantBefore);
    const still = await call<Adjustment>(
      APPROVER,
      "GET",
      `/ledger/adjustments/${prepared.id}`,
      "/ledger/adjustments/:id"
    );
    expect(still.data).toMatchObject({ status: "PENDING_APPROVAL", can_decide: true });
  });

  it("keeps it waiting when an account was frozen since", async () => {
    const { merchant, body } = feeRefund();
    const prepared = (await prepare(body)).data;
    getMockStore().ledger_account.find((row) => row.id === merchant.id)!.status = "FROZEN";
    const reply = await decide(prepared, { decision: "APPROVED" });
    expect(reply).toMatchObject({ resultCode: 422, errorCode: "ACCOUNT_NOT_ACTIVE" });
  });
});

describe("the adjustments list", () => {
  it("shows a seeded adjustment waiting, oldest first, with totals per status", async () => {
    await prepare(feeRefund().body);
    const reply = await call<{
      items: { id: number; status: string; line_count: number; created_at: string }[];
      totals: Record<string, number>;
    }>(APPROVER, "GET", "/ledger/adjustments", "/ledger/adjustments");
    expect(reply.resultCode).toBe(200);
    expect(reply.data.items.length).toBeGreaterThanOrEqual(2);
    expect(reply.data.items.every((row) => row.status === "PENDING_APPROVAL")).toBe(true);
    const times = reply.data.items.map((row) => row.created_at);
    expect(times).toEqual([...times].sort());
    expect(reply.data.items[0].line_count).toBeGreaterThanOrEqual(2);
    expect(reply.data.totals.REJECTED).toBeGreaterThanOrEqual(1);
  });

  it("is read with psp.ledger.view, and refuses unknown filters", async () => {
    expect((await call(CEO, "GET", "/ledger/adjustments", "/ledger/adjustments")).resultCode).toBe(
      200
    );
    expect(
      (await call(ADMIN, "GET", "/ledger/adjustments", "/ledger/adjustments")).resultCode
    ).toBe(403);
    expect(
      (
        await call(APPROVER, "GET", "/ledger/adjustments", "/ledger/adjustments", {
          query: { status: "DRAFT" },
        })
      ).resultCode
    ).toBe(422);
  });

  it("tells a reader who can't decide why", async () => {
    const prepared = (await prepare(feeRefund().body)).data;
    const reply = await call<Adjustment>(
      CEO,
      "GET",
      `/ledger/adjustments/${prepared.id}`,
      "/ledger/adjustments/:id"
    );
    expect(reply.data).toMatchObject({ can_decide: false });
    expect(reply.data.cannot_decide_reason).toBeTruthy();
  });
});

describe("reversing an entry", () => {
  const received = () =>
    getMockStore().ledger_entry.find((row) => row.entry_type === "PAYMENT_RECEIVED")!;

  it("needs psp.ledger.adjust and a reason of 3 to 255 characters", async () => {
    const id = received().ledger_entry_id;
    expect((await reverse(id, "Posted to the wrong merchant", CEO)).resultCode).toBe(403);
    for (const reason of ["", "ok", "x".repeat(256)])
      expect(fieldsOf(await reverse(id, reason)), reason).toEqual(["reason"]);
  });

  it("posts the mirror image once, linked both ways, and puts balances back", async () => {
    const original = await entry(received().ledger_entry_id);
    expect(original).toMatchObject({ can_reverse: true, cannot_reverse_reason: null });
    const before = original.lines.map((row) => balanceOf(row.account.id));
    const reply = await reverse(original.id, "  Posted to the wrong merchant ");
    expect(reply.resultCode).toBe(201);
    expect(reply.data).toMatchObject({
      entry_type: "REVERSAL",
      source_system: "LEDGER",
      source_reference: original.source_reference,
      description: "Posted to the wrong merchant",
      reverses_entry_id: original.id,
      created_by: { kind: "STAFF", id: idOf(APPROVER) },
    });
    expect(reply.data.lines.map((row) => [row.account.id, row.debit, row.credit])).toEqual(
      original.lines.map((row) => [row.account.id, row.credit, row.debit])
    );
    const after = await entry(original.id);
    expect(after).toMatchObject({
      reversed_by_entry_id: reply.data.id,
      can_reverse: false,
      cannot_reverse_reason: `Reversed by LE-${reply.data.id}`,
    });
    // Each account loses exactly what the original entry gave it, on its normal side.
    for (const [index, row] of original.lines.entries()) {
      const type = getMockStore().ledger_account.find((item) => item.id === row.account.id)!;
      const gave =
        normalSide(type.account_type) === "DEBIT"
          ? BigInt(row.debit) - BigInt(row.credit)
          : BigInt(row.credit) - BigInt(row.debit);
      expect(balanceOf(row.account.id)).toBe(String(BigInt(before[index]) - gave));
    }
    const second = await reverse(original.id, "Again");
    expect(second).toMatchObject({ resultCode: 409, errorCode: "uq_le_reverses" });
    expect(getMockStore().audit_log.at(-1)!.action).toBe("LEDGER_ENTRY_REVERSED");
  });

  it("reverses once for a retried submission", async () => {
    const key = crypto.randomUUID();
    const id = received().ledger_entry_id;
    const first = await reverse(id, "Posted to the wrong merchant", APPROVER, key);
    const again = await reverse(id, "Posted to the wrong merchant", APPROVER, key);
    expect(again.data.id).toBe(first.data.id);
    expect(getMockStore().ledger_entry.filter((row) => row.reverses_entry_id === id)).toHaveLength(
      1
    );
  });

  it("refuses an entry tied to a payout hold, and says so before anyone tries", async () => {
    const hold = getMockStore().ledger_entry.find((row) => row.entry_type === "PAYOUT_RESERVE")!;
    const detail = await entry(hold.ledger_entry_id);
    expect(detail.can_reverse).toBe(false);
    expect(detail.cannot_reverse_reason).toMatch(/payout/i);
    const reply = await reverse(hold.ledger_entry_id, "Testing");
    expect(reply).toMatchObject({ resultCode: 422, errorCode: "HOLD_ENTRY" });
  });

  it("refuses when an account is frozen, or a balance would go below zero", async () => {
    const original = received();
    const line = getMockStore().ledger_entry_line.find(
      (row) => row.ledger_entry_id === original.ledger_entry_id && row.credit !== "0"
    )!;
    const account = getMockStore().ledger_account.find((row) => row.id === line.ledger_account_id)!;
    account.status = "FROZEN";
    expect((await reverse(original.ledger_entry_id, "Wrong merchant")).errorCode).toBe(
      "ACCOUNT_NOT_ACTIVE"
    );
    account.status = "ACTIVE";
    const balance = account.balance;
    account.balance = "0";
    const reply = await reverse(original.ledger_entry_id, "Wrong merchant");
    expect(reply).toMatchObject({ resultCode: 422, errorCode: "ck_la_no_overdraft" });
    expect(account.balance).toBe("0");
    account.balance = balance;
  });

  it("can reverse a reversal, which puts the original back", async () => {
    const reversal = (await reverse(received().ledger_entry_id, "Wrong merchant")).data;
    const reply = await reverse(reversal.id, "Reversed by mistake");
    expect(reply.resultCode).toBe(201);
    expect(reply.data.reverses_entry_id).toBe(reversal.id);
  });

  it("are listed newest first for the Reversals tab", async () => {
    const reversal = (await reverse(received().ledger_entry_id, "Wrong merchant")).data;
    const reply = await call<{
      items: { id: number; reverses_entry_id: number; created_by: { name: string } }[];
    }>(APPROVER, "GET", "/ledger/entries", "/ledger/entries", {
      query: { entry_type: "REVERSAL" },
    });
    expect(reply.data.items[0]).toMatchObject({
      id: reversal.id,
      reverses_entry_id: received().ledger_entry_id,
      created_by: { name: "Peter Omondi" },
    });
    const bad = await call(APPROVER, "GET", "/ledger/entries", "/ledger/entries", {
      query: { entry_type: "PAYMENT_RECEIVED" },
    });
    expect(bad.resultCode).toBe(422);
  });
});
