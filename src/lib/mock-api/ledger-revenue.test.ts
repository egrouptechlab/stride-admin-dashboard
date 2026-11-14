import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { handleMockRequest } from "./handlers";
import { DEMO_STAFF } from "./seed";
import { getMockStore, issueMockToken, resetMockStore } from "./store";

// FIN-08 (contract → Revenue and costs): fees earned and provider charges for a period, from the
// records, checked against the ledger's FEE_REVENUE and PROVIDER_FEE_EXPENSE movements.

const FINANCE = "peter.omondi";
const CEO = "samuel.kariuki";
const ADMIN = "john.doe";
// The seed runs from about 61 days ago to now; the BFF reports on at most 366 days.
const WIDE = {
  from: new Date(Date.now() - 300 * 86_400_000).toISOString(),
  to: new Date(Date.now() + 86_400_000).toISOString(),
};

const idOf = (username: string) => DEMO_STAFF.findIndex((staff) => staff.username === username) + 1;

type Totals = {
  currency: string;
  collection_fees: string;
  payout_fees: string;
  fees: string;
  provider_charges: string;
  net_revenue: string;
  ledger_fee_revenue: string;
  fee_difference: string;
  ledger_provider_expense: string;
  charge_difference: string;
};
type Report = {
  collection_fees: {
    merchant: { id: number };
    service: { code: string } | null;
    currency: string;
    count: number;
    fees: string;
  }[];
  payout_fees: {
    merchant: { id: number };
    destination_type: string;
    currency: string;
    count: number;
    fees: string;
  }[];
  provider_charges: {
    provider: { id: number; name: string };
    rail: string;
    currency: string;
    count: number;
    charges: string;
  }[];
  totals: Totals[];
};
type Reply = { resultCode: number; data: Report };

const revenue = (query: Record<string, string> = WIDE, as = FINANCE) =>
  handleMockRequest({
    method: "GET",
    path: "/ledger/revenue",
    routeTemplate: "/ledger/revenue",
    query,
    correlationId: "revenue-test",
    token: issueMockToken(idOf(as)),
  }) as Promise<Reply>;

const sum = (values: string[]) =>
  String(values.reduce((total, value) => total + BigInt(value), BigInt(0)));
const kes = (report: Report) => report.totals.find((row) => row.currency === "KES")!;

beforeEach(() => resetMockStore());

describe("revenue and costs", () => {
  it("is read with psp.ledger.view", async () => {
    expect((await revenue(WIDE, CEO)).resultCode).toBe(200);
    expect((await revenue(WIDE, ADMIN)).resultCode).toBe(403);
  });

  it("needs a period that runs forwards, of at most 366 days", async () => {
    expect((await revenue({})).resultCode).toBe(422);
    expect((await revenue({ from: WIDE.to, to: WIDE.from })).resultCode).toBe(422);
    expect(
      (await revenue({ from: "2026-01-01T00:00:00Z", to: "2026-01-01T00:00:00Z" })).resultCode
    ).toBe(422);
  });

  it("totals the fees of posted payments and successful payouts, and successful attempts' charges", async () => {
    const store = getMockStore();
    const { data } = await revenue();
    const collection = store.received_payment.filter(
      (row) => row.ledger_entry_id !== null && row.organisation_id !== null
    );
    const paid = store.payout.filter((row) => row.status === "SUCCESS");
    const charged = store.payout_attempt.filter(
      (row) => row.status === "SUCCESS" && row.provider_fee !== null
    );
    expect(kes(data)).toMatchObject({
      collection_fees: sum(collection.map((row) => row.fee_amount)),
      payout_fees: sum(paid.map((row) => row.fee_amount)),
      provider_charges: sum(charged.map((row) => row.provider_fee!)),
    });
    const totals = kes(data);
    expect(totals.fees).toBe(sum([totals.collection_fees, totals.payout_fees]));
    expect(totals.net_revenue).toBe(String(BigInt(totals.fees) - BigInt(totals.provider_charges)));
    expect(BigInt(totals.provider_charges)).toBeGreaterThan(BigInt(0));
  });

  it("agrees with the ledger on fees, and shows charges the ledger never posted as a break", async () => {
    // A payout the provider paid and then reversed (RETURNED) had its hold released in the seed,
    // so the charge on its successful attempt was never posted: a real break for finance.
    const store = getMockStore();
    const unposted = store.payout_attempt.filter((attempt) => {
      const hold = store.ledger_hold.find(
        (row) => row.hold_reference === `payout:${attempt.payout_id}`
      );
      return (
        attempt.status === "SUCCESS" && attempt.provider_fee !== null && hold?.status !== "CAPTURED"
      );
    });
    expect(unposted.length).toBeGreaterThan(0);
    const totals = kes((await revenue()).data);
    expect(totals.fee_difference).toBe("0");
    expect(totals.ledger_fee_revenue).toBe(totals.fees);
    expect(totals.charge_difference).toBe(sum(unposted.map((attempt) => attempt.provider_fee!)));
    expect(totals.ledger_provider_expense).toBe(
      String(BigInt(totals.provider_charges) - BigInt(totals.charge_difference))
    );
  });

  it("groups each table as the spec names it, largest first, adding up to the totals", async () => {
    const { data } = await revenue();
    const totals = kes(data);
    expect(sum(data.collection_fees.map((row) => row.fees))).toBe(totals.collection_fees);
    expect(sum(data.payout_fees.map((row) => row.fees))).toBe(totals.payout_fees);
    expect(sum(data.provider_charges.map((row) => row.charges))).toBe(totals.provider_charges);
    const keys = data.collection_fees.map((row) => `${row.merchant.id}:${row.service?.code}`);
    expect(new Set(keys).size).toBe(keys.length);
    const fees = data.collection_fees.map((row) => BigInt(row.fees));
    expect(fees).toEqual([...fees].sort((a, b) => (a < b ? 1 : a > b ? -1 : 0)));
    expect(data.provider_charges.every((row) => row.provider.name && row.rail)).toBe(true);
    expect(data.payout_fees.every((row) => row.destination_type && row.count > 0)).toBe(true);
  });

  it("shows a ledger movement with no record behind it as a break", async () => {
    const store = getMockStore();
    const fee = store.ledger_account.find((row) => row.account_type === "FEE_REVENUE")!;
    const merchant = store.ledger_account.find((row) => row.account_type === "MERCHANT_AVAILABLE")!;
    const id = Math.max(...store.ledger_entry.map((row) => row.ledger_entry_id)) + 1;
    const now = new Date().toISOString();
    store.ledger_entry.push({
      ledger_entry_id: id,
      entry_type: "ADJUSTMENT",
      source_system: "OPS",
      source_reference: "received_payment:1",
      idempotency_key: `ADJUSTMENT:test:${id}`,
      description: "Fee refunded",
      amount: "150",
      currency: "KES",
      effective_date: now.slice(0, 10),
      created_by: "staff:9",
      reverses_entry_id: null,
      created_at: now,
    });
    let lineId = Math.max(...store.ledger_entry_line.map((row) => row.id));
    store.ledger_entry_line.push(
      {
        id: ++lineId,
        ledger_entry_id: id,
        ledger_account_id: fee.id,
        debit: "150",
        credit: "0",
        balance_after: "0",
      },
      {
        id: ++lineId,
        ledger_entry_id: id,
        ledger_account_id: merchant.id,
        debit: "0",
        credit: "150",
        balance_after: "0",
      }
    );
    const totals = kes((await revenue()).data);
    expect(totals.fee_difference).toBe("150");
    expect(totals.ledger_fee_revenue).toBe(String(BigInt(totals.fees) - BigInt(150)));
  });

  it("counts only what falls in the period", async () => {
    const { data } = await revenue({ from: "2001-01-01T00:00:00Z", to: "2001-01-02T00:00:00Z" });
    expect(data).toMatchObject({
      collection_fees: [],
      payout_fees: [],
      provider_charges: [],
      totals: [],
    });
  });
});
