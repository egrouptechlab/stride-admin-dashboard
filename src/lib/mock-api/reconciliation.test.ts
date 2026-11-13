import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { handleMockRequest } from "./handlers";
import { DEMO_STAFF } from "./seed";
import { getMockStore, issueMockToken, resetMockStore } from "./store";
import type { ApiRequest } from "../api/transport";

// `/ledger/reconciliation` (contract → Reconciliation, FIN-04): four checks, each listing its
// breaks with both sides; read-only. The BFF compares; these tests make the two sides disagree.

const ANALYST = "peter.omondi";
// An Admin: staff and roles only, no area.
const ADMIN = "john.doe";
const DAY = 86_400_000;
const MINUTE = 60_000;
const idOf = (username: string) => DEMO_STAFF.findIndex((staff) => staff.username === username) + 1;

/** The last 60 days and the next hour: every seeded record falls inside. */
const PERIOD = {
  from: new Date(Date.now() - 60 * DAY).toISOString(),
  to: new Date(Date.now() + 60 * MINUTE).toISOString(),
};

type Reply = { resultCode: number; data: unknown };
function get(
  path: string,
  routeTemplate: ApiRequest["routeTemplate"],
  query: Record<string, string> = PERIOD,
  as = ANALYST
) {
  return handleMockRequest({
    method: "GET",
    path,
    routeTemplate,
    query,
    correlationId: "reconciliation-test",
    token: issueMockToken(idOf(as)),
  }) as Promise<Reply>;
}

type Summary = {
  checks: { check: string; breaks: number; posting: number; compared: number }[];
};
type Row = Record<string, unknown> & { kind: string };
type Page = { items: Row[]; totalItems: number; totals: Record<string, number> };

const summary = async () =>
  (await get("/ledger/reconciliation", "/ledger/reconciliation")).data as Summary;
const breaks = async (check: string) =>
  (
    await get(`/ledger/reconciliation/${check}`, "/ledger/reconciliation/:check", {
      ...PERIOD,
      pageSize: "100",
    })
  ).data as Page;
const store = () => getMockStore();

/** Cents of a decimal string, exactly. */
const cents = (value: string) => {
  const [, sign, whole, fraction = ""] = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(value)!;
  const amount = BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, "0"));
  return sign ? -amount : amount;
};

beforeEach(() => resetMockStore());

describe("reconciliation: access and period", () => {
  it("is for ledger viewers, needs a period, and knows only its four checks", async () => {
    expect(
      (await get("/ledger/reconciliation", "/ledger/reconciliation", PERIOD, ADMIN)).resultCode
    ).toBe(403);
    expect((await get("/ledger/reconciliation", "/ledger/reconciliation", {})).resultCode).toBe(
      422
    );
    expect(
      (
        await get("/ledger/reconciliation", "/ledger/reconciliation", {
          from: PERIOD.to,
          to: PERIOD.from,
        })
      ).resultCode
    ).toBe(422);
    expect(
      (await get("/ledger/reconciliation/refunds", "/ledger/reconciliation/:check")).resultCode
    ).toBe(404);
  });

  it("summarises each check with the same count of breaks its list shows", async () => {
    const data = await summary();
    expect(data.checks.map((row) => row.check)).toEqual([
      "collections",
      "suspense",
      "payout-holds",
      "float",
    ]);
    for (const row of data.checks) {
      expect(row.breaks, row.check).toBe((await breaks(row.check)).totalItems);
      expect(row.compared, row.check).toBeGreaterThan(0);
    }
  });
});

describe("collections to ledger", () => {
  it("lists a payment never posted, but treats one under 15 minutes old as still posting", async () => {
    const [old, fresh] = store().received_payment.filter((row) => row.ledger_entry_id !== null);
    old.ledger_entry_id = null;
    old.received_at = new Date(Date.now() - 2 * DAY).toISOString();
    fresh.ledger_entry_id = null;
    fresh.received_at = new Date(Date.now() - 5 * MINUTE).toISOString();
    const rows = (await breaks("collections")).items;
    const notPosted = rows.filter((row) => row.kind === "NOT_POSTED");
    const ids = notPosted.map((row) => (row.payment as { public_id: string }).public_id);
    expect(ids).toContain(old.public_id);
    expect(ids).not.toContain(fresh.public_id);
    expect(
      notPosted.find((row) => (row.payment as { public_id: string }).public_id === old.public_id)
    ).toMatchObject({
      entry: null,
      source_amount: old.amount,
      ledger_amount: "0",
      difference: old.amount,
    });
    expect((await summary()).checks[0].posting).toBeGreaterThanOrEqual(1);
  });

  it("lists a collection entry whose payment doesn't exist", async () => {
    const entry = store().ledger_entry.find((row) => row.entry_type === "PAYMENT_RECEIVED")!;
    entry.source_reference = "received_payment:999999";
    const row = (await breaks("collections")).items.find((item) => item.kind === "NO_PAYMENT")!;
    expect(row).toMatchObject({ payment: null });
    expect((row.entry as { id: number }).id).toBe(entry.ledger_entry_id);
  });

  it("finds a posted amount that differs, per day, paybill and currency, and counts it once", async () => {
    const payment = store().received_payment.find(
      (row) => row.ledger_entry_id !== null && row.organisation_id !== null
    )!;
    payment.amount = String(BigInt(payment.amount) + BigInt(40));
    const rows = (await breaks("collections")).items;
    const differs = rows.filter((row) => row.kind === "AMOUNT_DIFFERS");
    expect(differs).toHaveLength(1);
    expect(differs[0]).toMatchObject({
      paybill: { id: payment.collection_account_id },
      difference: "40",
    });
    expect(
      rows.some(
        (row) => (row.payment as { public_id?: string } | null)?.public_id === payment.public_id
      )
    ).toBe(false);
  });

  it("finds nothing to say where every payment is posted for its amount", async () => {
    for (const row of store().received_payment)
      if (row.ledger_entry_id === null) row.received_at = "2020-01-01T00:00:00.000Z";
    expect((await breaks("collections")).totalItems).toBe(0);
  });
});

describe("suspense", () => {
  it("compares each paybill's suspense balance with its open cases over a received payment", async () => {
    const rows = (await breaks("suspense")).items;
    for (const row of rows) {
      const paybill = (row.paybill as { id: number }).id;
      const account = store().ledger_account.find(
        (item) => item.account_type === "SUSPENSE" && item.owner_id === paybill
      )!;
      const open = store().suspense_case.filter(
        (item) =>
          item.status !== "CLOSED" &&
          item.received_payment_id !== null &&
          store().received_payment.find((payment) => payment.id === item.received_payment_id)
            ?.collection_account_id === paybill
      );
      const openAmount = open.reduce(
        (sum, item) =>
          sum +
          BigInt(
            store().received_payment.find((payment) => payment.id === item.received_payment_id)!
              .amount
          ),
        BigInt(0)
      );
      expect(row).toMatchObject({
        kind: "TOTALS_DIFFER",
        ledger_balance: account.balance,
        open_cases: { count: open.length, amount: String(openAmount) },
        difference: String(BigInt(account.balance) - openAmount),
      });
      expect(row.difference).not.toBe("0");
    }
  });

  it("finds a new break when an open case's money leaves suspense outside the ledger", async () => {
    const before = (await breaks("suspense")).totalItems;
    const account = store().ledger_account.find(
      (item) => item.account_type === "SUSPENSE" && BigInt(item.balance) === BigInt(0)
    )!;
    account.balance = "700";
    const rows = (await breaks("suspense")).items;
    expect(rows).toHaveLength(before + 1);
    expect(rows.find((row) => row.suspense_account_id === account.id)).toMatchObject({
      difference: "700",
    });
  });
});

describe("payouts to holds", () => {
  const ended = () => store().payout.filter((row) => ["SUCCESS", "FAILED"].includes(row.status));
  const holdOf = (id: number) =>
    store().ledger_hold.find((hold) => hold.hold_reference === `payout:${id}`);

  it("lists paid payouts not captured, ended ones not released, and active holds on ended payouts", async () => {
    const [paid, failed] = [
      ended().find((row) => row.status === "SUCCESS" && holdOf(row.id))!,
      ended().find((row) => row.status === "FAILED" && holdOf(row.id))!,
    ];
    holdOf(paid.id)!.status = "ACTIVE";
    holdOf(failed.id)!.status = "CAPTURED";
    const another = ended().find(
      (row) => row.status === "SUCCESS" && row.id !== paid.id && holdOf(row.id)
    )!;
    store().ledger_hold.splice(store().ledger_hold.indexOf(holdOf(another.id)!), 1);

    const rows = (await breaks("payout-holds")).items;
    const kindOf = (id: string) =>
      rows
        .filter((row) => (row.payout as { public_id: string }).public_id === id)
        .map((row) => row.kind);
    expect(kindOf(paid.public_id)).toEqual(["HOLD_STILL_ACTIVE"]);
    expect(kindOf(failed.public_id)).toEqual(["NOT_RELEASED"]);
    expect(kindOf(another.public_id)).toEqual(["NOT_CAPTURED"]);
    expect(
      rows.find((row) => (row.payout as { public_id: string }).public_id === another.public_id)
    ).toMatchObject({ hold: null });
  });

  it("leaves payouts still in flight out of the check", async () => {
    const flying = store().payout.find((row) => row.status === "PENDING_APPROVAL")!;
    const hold = holdOf(flying.id);
    if (hold) hold.status = "CAPTURED";
    const rows = (await breaks("payout-holds")).items;
    expect(
      rows.some((row) => (row.payout as { public_id: string }).public_id === flying.public_id)
    ).toBe(false);
  });
});

describe("float", () => {
  it("compares each funding account's latest report with its float, to the cent", async () => {
    const rows = (await breaks("float")).items;
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows.filter((item) => item.kind === "DIFFERS")) {
      const difference =
        cents(row.provider_balance as string) - cents(row.ledger_balance as string);
      expect(cents(row.difference as string)).toBe(difference);
      expect(difference).not.toBe(BigInt(0));
    }
  });

  it("is clean for an account whose report equals its float, and flags one never reported", async () => {
    const [matched, silent] = store().payout_account;
    const float = (id: number) =>
      store().ledger_account.find(
        (row) => row.account_type === "PAYOUT_FLOAT" && row.owner_id === id
      )!;
    store().payout_account_balance.push({
      id: 999,
      payout_account_id: matched.id,
      available_balance: `${float(matched.id).balance}.00`,
      source: "BALANCE_QUERY",
      reported_at: new Date().toISOString(),
    });
    store().payout_account_balance = store().payout_account_balance.filter(
      (row) => row.payout_account_id !== silent.id
    );
    const rows = (await breaks("float")).items;
    const of = (id: number) =>
      rows.find((row) => (row.funding_account as { id: number }).id === id);
    expect(of(matched.id)).toBeUndefined();
    expect(of(silent.id)).toMatchObject({ kind: "NOT_REPORTED", provider_balance: null });
  });
});
