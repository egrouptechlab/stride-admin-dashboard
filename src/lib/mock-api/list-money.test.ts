import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { handleMockRequest } from "./handlers";
import { DEMO_STAFF } from "./seed";
import { issueMockToken, resetMockStore } from "./store";
import type { ApiRouteTemplate } from "../api/transport";

// Money cards (contract → Lists → Money cards): lists with money columns return `money` beside
// `items`, summed by the BFF over the FILTERED list, so the cards add up the rows on screen.

type Row = Record<string, unknown>;
type Money = { currency: string; count: number; amount: string; fee_amount?: string };
type Page = {
  items: Row[];
  totalItems: number;
  totals: Record<string, number>;
  money: Record<string, Money[]>;
  raw_cases?: number;
};

const COLLECTIONS = "faith.njeri";
const PAYOUTS = "joseph.mwangi";
const idOf = (username: string) => DEMO_STAFF.findIndex((staff) => staff.username === username) + 1;

async function page(path: ApiRouteTemplate, query: Record<string, string>, as: string) {
  const reply = await handleMockRequest({
    method: "GET",
    path,
    routeTemplate: path,
    query,
    correlationId: "list-money-test",
    token: issueMockToken(idOf(as)),
  });
  expect(reply.resultCode, path).toBe(200);
  return reply.data as Page;
}

/** Every row of a filtered list, page by page, and the first page's `money`. */
async function everything(path: ApiRouteTemplate, query: Record<string, string>, as: string) {
  const first = await page(path, { ...query, pageSize: "100", page: "1" }, as);
  const rows = [...first.items];
  for (let next = 2; rows.length < first.totalItems; next++)
    rows.push(...(await page(path, { ...query, pageSize: "100", page: String(next) }, as)).items);
  return { ...first, rows };
}

/** Rows summed per currency, as the contract's money rows. */
function sumRows(rows: Row[], amount: string, fee?: string): Money[] {
  const out = new Map<string, Money>();
  for (const row of rows) {
    const currency = String(row.currency);
    const item = out.get(currency) ?? {
      currency,
      count: 0,
      amount: "0",
      ...(fee && { fee_amount: "0" }),
    };
    item.count += 1;
    item.amount = String(BigInt(item.amount) + BigInt(String(row[amount])));
    if (fee) item.fee_amount = String(BigInt(item.fee_amount!) + BigInt(String(row[fee])));
    out.set(currency, item);
  }
  return [...out.values()];
}
const byCurrency = (rows: Money[]) =>
  [...rows].sort((a, b) => a.currency.localeCompare(b.currency));
const same = (actual: Money[] | undefined, expected: Money[]) =>
  expect(byCurrency(actual ?? [])).toEqual(byCurrency(expected));

beforeEach(() => resetMockStore());

describe("money cards follow the filters; count tiles don't", () => {
  it("payment requests: requested and paid", async () => {
    for (const query of [{}, { merchant_id: "1" }, { status: "FAILED" }] as Record<
      string,
      string
    >[]) {
      const list = await everything("/collections/requests", query, COLLECTIONS);
      same(list.money.requested, sumRows(list.rows, "amount"));
      same(
        list.money.paid,
        sumRows(
          list.rows.filter((row) => row.status === "SUCCESS"),
          "amount"
        )
      );
    }
    const all = await page("/collections/requests", {}, COLLECTIONS);
    const one = await page("/collections/requests", { merchant_id: "1" }, COLLECTIONS);
    expect(one.totals).toEqual(all.totals);
    expect(one.money.requested).not.toEqual(all.money.requested);
  });

  it("received payments: received with fees, and not yet posted", async () => {
    for (const query of [{}, { collection_account_id: "2" }] as Record<string, string>[]) {
      const list = await everything("/collections/payments", query, COLLECTIONS);
      same(list.money.received, sumRows(list.rows, "amount", "fee_amount"));
      same(
        list.money.unposted,
        sumRows(
          list.rows.filter((row) => row.ledger_entry_id === null),
          "amount"
        )
      );
    }
  });

  it("suspense: money held by cases over a received payment; raw-message cases counted apart", async () => {
    for (const status of ["OPEN", "IN_REVIEW", "CLOSED"]) {
      const list = await everything("/collections/suspense-cases", { status }, COLLECTIONS);
      const whole = list.rows.filter((row) => row.c2b_message_id === null);
      same(list.money.held, sumRows(whole, "amount"));
      expect(list.raw_cases, status).toBe(list.rows.length - whole.length);
    }
  });

  it("STK pushes: pushed and paid", async () => {
    for (const query of [{}, { collection_account_id: "4" }] as Record<string, string>[]) {
      const list = await everything("/collections/pushes", query, COLLECTIONS);
      same(list.money.pushed, sumRows(list.rows, "amount"));
      same(
        list.money.paid,
        sumRows(
          list.rows.filter((row) => row.status === "SUCCESS"),
          "amount"
        )
      );
    }
  });

  it("payouts: total with fees, paid, and in flight", async () => {
    const ended = new Set(["SUCCESS", "FAILED", "CANCELLED", "RETURNED"]);
    for (const query of [{}, { merchant_id: "1" }, { rail: "MOBILE_MONEY" }] as Record<
      string,
      string
    >[]) {
      const list = await everything("/payouts", query, PAYOUTS);
      same(list.money.total, sumRows(list.rows, "amount", "fee_amount"));
      same(
        list.money.paid,
        sumRows(
          list.rows.filter((row) => row.status === "SUCCESS"),
          "amount"
        )
      );
      same(
        list.money.in_flight,
        sumRows(
          list.rows.filter((row) => !ended.has(String(row.status))),
          "amount"
        )
      );
    }
  });

  it("bulk files: the value in the matching files", async () => {
    for (const query of [{}, { status: "PENDING_APPROVAL" }] as Record<string, string>[]) {
      const list = await everything("/payouts/batches", query, PAYOUTS);
      same(list.money.total, sumRows(list.rows, "total_amount"));
    }
  });

  it("approval queue: the total debit waiting in the chosen queue", async () => {
    for (const queue of ["STAFF", "MERCHANT"]) {
      const list = await everything("/payouts/approvals", { queue }, PAYOUTS);
      same(list.money.waiting, sumRows(list.rows, "total_debit"));
    }
  });

  it("needing attention: the amount at stake", async () => {
    for (const query of [{}, { reason: "UNKNOWN" }] as Record<string, string>[]) {
      const list = await everything("/payouts/attention", query, PAYOUTS);
      same(list.money.at_stake, sumRows(list.rows, "amount"));
    }
  });

  it("screening: the amount held by the payouts behind the results, each payout once", async () => {
    for (const state of ["OPEN", "CLOSED"]) {
      const list = await everything("/payouts/screening", { state }, PAYOUTS);
      const payouts = new Map(
        list.rows.map((row) => {
          const payout = row.payout as Row;
          return [String(payout.public_id), payout];
        })
      );
      same(list.money.held, sumRows([...payouts.values()], "amount"));
    }
  });
});
