import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { handleMockRequest } from "./handlers";
import { DEMO_STAFF } from "./seed";
import { getMockStore, issueMockToken, resetMockStore } from "./store";
import type { ApiRequest } from "../api/transport";
import { PERMISSIONS as P } from "../auth/catalog";
import { giveCustomRole } from "@/test/custom-role";

// `/ledger` (contract → Ledger, FIN-01, FIN-02, FIN-03, FIN-05). The ledger is the book of record.

const ANALYST = "peter.omondi";
const CONTROLLER = "grace.akinyi";
const CEO = "samuel.kariuki";
// Payout view without ledger view: no built-in role has it, so a custom role (see beforeEach).
const PAYOUT_VIEWER = "mercy.wambui";
const ADMIN = "john.doe";
const DAY = 86_400_000;

const idOf = (username: string) => DEMO_STAFF.findIndex((staff) => staff.username === username) + 1;

type Reply = { resultCode: number; success: boolean; errorCode?: string; data: unknown };
function call(
  as: string | null,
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
    correlationId: "ledger-test",
    token: as ? issueMockToken(idOf(as)) : undefined,
    body: extra.body,
    idempotencyKey: method === "GET" ? undefined : (extra.key ?? crypto.randomUUID()),
  }) as Promise<Reply>;
}
const get = async <T>(
  path: string,
  routeTemplate: ApiRequest["routeTemplate"],
  query: Record<string, string> = {},
  as = ANALYST
) => {
  const reply = await call(as, "GET", path, routeTemplate, { query });
  expect(reply.resultCode, path).toBe(200);
  return reply.data as T;
};

type Controls = {
  healthy: boolean;
  trial_balance: {
    currency: string;
    debit_normal: string;
    credit_normal: string;
    difference: string;
  }[];
  unbalanced_entries: { ledger_entry_id: number; total_debit: string; total_credit: string }[];
  balance_mismatches: {
    ledger_account_id: number;
    stored_balance: string;
    lines_balance: string;
    difference: string;
  }[];
};
type Account = {
  id: number;
  name: string;
  account_type: string;
  owner_type: string;
  owner: { id: number; name: string } | null;
  currency: string;
  normal_side: "DEBIT" | "CREDIT";
  balance: string;
  status: string;
  version: number;
};
type Line = {
  line_id: number;
  entry_id: number;
  entry_type: string;
  created_at: string;
  source_reference: string;
  source: { kind: string; public_id: string } | null;
  debit: string;
  credit: string;
  balance_after: string;
};
type Statement = {
  account: Account;
  opening_balance: string;
  closing_balance: string;
  items: Line[];
  totalItems: number;
  totalPages: number;
};
type Entry = {
  id: number;
  entry_type: string;
  source: { kind: string; public_id: string } | null;
  total_amount: string;
  reverses_entry_id: number | null;
  reversed_by_entry_id: number | null;
  lines: { account: { id: number; name: string }; debit: string; credit: string }[];
};
type Balance = {
  merchant_id: number;
  currency: string;
  available: string;
  reserved: string;
  total: string;
  status: string;
  available_account: { id: number; version: number };
  reserved_account: { id: number; version: number };
  active_holds: { count: number; amount: string };
};
type Hold = {
  id: number;
  hold_reference: string;
  merchant_id: number;
  amount: string;
  currency: string;
  status: string;
  created_at: string;
  expires_at: string | null;
  expired: boolean;
  payout: { public_id: string; status: string } | null;
};
type Page<T> = {
  items: T[];
  totalItems: number;
  totals: Record<string, number>;
  money?: Record<string, { currency: string; count: number; amount: string }[]>;
};

const sum = (values: string[]) => values.reduce((total, value) => total + BigInt(value), BigInt(0));
const controls = () => get<Controls>("/ledger/controls", "/ledger/controls");
const account = (id: number) => getMockStore().ledger_account.find((row) => row.id === id)!;
/** An active merchant-available account with lines, for statements. */
const merchantAccount = () =>
  getMockStore().ledger_account.find(
    (row) =>
      row.account_type === "MERCHANT_AVAILABLE" &&
      getMockStore().ledger_entry_line.filter((line) => line.ledger_account_id === row.id).length >
        3
  )!;
const statement = (id: number, query: Record<string, string>) =>
  get<Statement>(`/ledger/accounts/${id}/statement`, "/ledger/accounts/:id/statement", query);

beforeEach(() => {
  resetMockStore();
  giveCustomRole(PAYOUT_VIEWER, [P.payoutView]);
});

describe("ledger controls and the header light (FIN-03)", () => {
  it("is healthy on a balanced ledger: equal trial balance and no rows", async () => {
    const data = await controls();
    expect(data.healthy).toBe(true);
    expect(data.trial_balance.length).toBeGreaterThan(0);
    for (const row of data.trial_balance) {
      expect(row.difference, row.currency).toBe("0");
      expect(row.debit_normal).toBe(row.credit_normal);
      expect(BigInt(row.debit_normal)).toBeGreaterThan(BigInt(0));
    }
    expect(data.unbalanced_entries).toEqual([]);
    expect(data.balance_mismatches).toEqual([]);
    expect(await get("/ledger/health", "/ledger/health", {}, ADMIN)).toMatchObject({
      healthy: true,
      breaks: 0,
    });
  });

  it("turns red for an entry whose sides differ and an account whose balance isn't its lines", async () => {
    const store = getMockStore();
    const line = store.ledger_entry_line.find((row) => row.debit !== "0")!;
    line.debit = String(BigInt(line.debit) + BigInt(7));
    const drifted = merchantAccount();
    drifted.balance = String(BigInt(drifted.balance) + BigInt(500));

    const data = await controls();
    expect(data.healthy).toBe(false);
    expect(data.unbalanced_entries.map((row) => row.ledger_entry_id)).toContain(
      line.ledger_entry_id
    );
    const mismatch = data.balance_mismatches.find((row) => row.ledger_account_id === drifted.id)!;
    expect(mismatch.difference).toBe("500");
    expect(BigInt(mismatch.stored_balance) - BigInt(mismatch.lines_balance)).toBe(BigInt(500));
    const health = await get<{ healthy: boolean; breaks: number }>(
      "/ledger/health",
      "/ledger/health",
      {},
      PAYOUT_VIEWER
    );
    const differences = data.trial_balance.filter((row) => row.difference !== "0").length;
    expect(health).toMatchObject({
      healthy: false,
      breaks: differences + data.unbalanced_entries.length + data.balance_mismatches.length,
    });
  });

  it("shows the light to any signed-in staff member, the controls only to ledger viewers", async () => {
    expect((await call(null, "GET", "/ledger/health", "/ledger/health")).resultCode).toBe(401);
    expect((await call(ADMIN, "GET", "/ledger/controls", "/ledger/controls")).resultCode).toBe(403);
    expect(
      (await call(PAYOUT_VIEWER, "GET", "/ledger/controls", "/ledger/controls")).resultCode
    ).toBe(403);
  });
});

describe("accounts and statements (FIN-02)", () => {
  it("lists accounts by name with their owners, filtered by type and currency", async () => {
    const page = await get<Page<Account>>("/ledger/accounts", "/ledger/accounts", {
      account_type: "MERCHANT_AVAILABLE",
      currency: "KES",
      pageSize: "100",
    });
    expect(page.totalItems).toBeGreaterThan(1);
    expect(page.items.every((row) => row.account_type === "MERCHANT_AVAILABLE")).toBe(true);
    expect(page.items.every((row) => row.owner?.name && row.normal_side === "CREDIT")).toBe(true);
    const names = page.items.map((row) => row.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    const platform = await get<Page<Account>>("/ledger/accounts", "/ledger/accounts", {
      owner_type: "PLATFORM",
    });
    expect(platform.items.every((row) => row.owner === null)).toBe(true);
    expect(
      (
        await call(ANALYST, "GET", "/ledger/accounts", "/ledger/accounts", {
          query: { sort: "version:asc" },
        })
      ).resultCode
    ).toBe(422);
  });

  it("gives a statement oldest first whose opening plus its lines is its closing", async () => {
    const target = merchantAccount();
    const range = {
      from: new Date(Date.now() - 365 * DAY).toISOString(),
      to: new Date(Date.now() + DAY).toISOString(),
    };
    const data = await statement(target.id, { ...range, pageSize: "100" });
    expect(data.opening_balance).toBe("0");
    const created = data.items.map((line) => line.created_at);
    expect(created).toEqual([...created].sort());
    // A credit-normal account rises with credits.
    const moved =
      sum(data.items.map((line) => line.credit)) - sum(data.items.map((line) => line.debit));
    expect(BigInt(data.closing_balance)).toBe(BigInt(data.opening_balance) + moved);
    expect(data.items.at(-1)!.balance_after).toBe(data.closing_balance);
    // A range ending after now closes on the stored balance.
    expect(data.closing_balance).toBe(account(target.id).balance);
  });

  it("keeps opening and closing whatever page is shown, and opens on the line before the range", async () => {
    const target = merchantAccount();
    const lines = getMockStore()
      .ledger_entry_line.filter((line) => line.ledger_account_id === target.id)
      .map((line) => ({
        line,
        at: getMockStore().ledger_entry.find(
          (entry) => entry.ledger_entry_id === line.ledger_entry_id
        )!.created_at,
      }))
      .sort((a, b) => a.at.localeCompare(b.at) || a.line.id - b.line.id);
    const cut = lines[2];
    const range = { from: cut.at, to: new Date(Date.now() + DAY).toISOString() };
    const first = await statement(target.id, { ...range, pageSize: "1", page: "1" });
    const second = await statement(target.id, { ...range, pageSize: "1", page: "2" });
    expect(first.opening_balance).toBe(lines[1].line.balance_after);
    expect(second.opening_balance).toBe(first.opening_balance);
    expect(second.closing_balance).toBe(first.closing_balance);
    expect(first.totalPages).toBeGreaterThan(1);
  });

  it("links a line to the received payment or payout behind it", async () => {
    const target = merchantAccount();
    const data = await statement(target.id, {
      from: new Date(Date.now() - 365 * DAY).toISOString(),
      to: new Date(Date.now() + DAY).toISOString(),
      pageSize: "100",
    });
    const paid = data.items.find((line) => line.source_reference.startsWith("received_payment:"))!;
    const paymentId = Number(paid.source_reference.split(":")[1]);
    expect(paid.source).toEqual({
      kind: "RECEIVED_PAYMENT",
      public_id: getMockStore().received_payment.find((row) => row.id === paymentId)!.public_id,
    });
    const opening = data.items.find((line) => line.entry_type === "ADJUSTMENT");
    expect(opening?.source ?? null).toBeNull();
  });

  it("refuses a missing or backwards range, and answers 404 for an unknown account", async () => {
    const id = merchantAccount().id;
    const path = `/ledger/accounts/${id}/statement`;
    for (const query of [
      {},
      { from: "2026-11-10T00:00:00Z", to: "2026-11-01T00:00:00Z" },
    ] as Record<string, string>[])
      expect(
        (await call(ANALYST, "GET", path, "/ledger/accounts/:id/statement", { query })).resultCode
      ).toBe(422);
    expect(
      (
        await call(
          ANALYST,
          "GET",
          "/ledger/accounts/99999/statement",
          "/ledger/accounts/:id/statement",
          {
            query: { from: "2026-11-01T00:00:00Z", to: "2026-11-10T00:00:00Z" },
          }
        )
      ).resultCode
    ).toBe(404);
  });
});

describe("entry detail (FIN-02)", () => {
  it("shows a balanced entry with every line's account and its source", async () => {
    const entry = await get<Entry>("/ledger/entries/70412", "/ledger/entries/:id");
    expect(entry.entry_type).toBe("PAYMENT_RECEIVED");
    expect(entry.source?.kind).toBe("RECEIVED_PAYMENT");
    expect(entry.lines.length).toBeGreaterThanOrEqual(2);
    const debits = sum(entry.lines.map((line) => line.debit));
    expect(debits).toBe(sum(entry.lines.map((line) => line.credit)));
    expect(debits).toBe(BigInt(entry.total_amount));
    expect(entry.lines.every((line) => line.account.name.length > 0)).toBe(true);
  });

  it("links a reversal and the entry it reverses both ways", async () => {
    const store = getMockStore();
    const original = store.ledger_entry.find((row) => row.entry_type === "PAYMENT_RECEIVED")!;
    store.ledger_entry.push({
      ...original,
      ledger_entry_id: 99001,
      entry_type: "REVERSAL",
      source_system: "OPS",
      idempotency_key: "test-reversal",
      reverses_entry_id: original.ledger_entry_id,
    });
    expect(
      (await get<Entry>(`/ledger/entries/${original.ledger_entry_id}`, "/ledger/entries/:id"))
        .reversed_by_entry_id
    ).toBe(99001);
    expect(
      (await get<Entry>("/ledger/entries/99001", "/ledger/entries/:id")).reverses_entry_id
    ).toBe(original.ledger_entry_id);
    expect(
      (await call(ANALYST, "GET", "/ledger/entries/123456789", "/ledger/entries/:id")).resultCode
    ).toBe(404);
  });
});

describe("merchant balances (FIN-01)", () => {
  const balances = (query: Record<string, string> = {}, as = ANALYST) =>
    get<Page<Balance>>("/ledger/merchant-balances", "/ledger/merchant-balances", query, as);

  it("opens for ledger and payout viewers only", async () => {
    expect((await balances({}, PAYOUT_VIEWER)).totalItems).toBeGreaterThan(0);
    expect(
      (await call(ADMIN, "GET", "/ledger/merchant-balances", "/ledger/merchant-balances"))
        .resultCode
    ).toBe(403);
  });

  it("reads each balance from the ledger, with its active holds and money for the filters", async () => {
    const page = await balances({ pageSize: "100" });
    const store = getMockStore();
    for (const row of page.items) {
      expect(row.available).toBe(account(row.available_account.id).balance);
      expect(row.reserved).toBe(account(row.reserved_account.id).balance);
      expect(BigInt(row.total)).toBe(BigInt(row.available) + BigInt(row.reserved));
      const holds = store.ledger_hold.filter(
        (hold) =>
          hold.organisation_id === row.merchant_id &&
          hold.currency === row.currency &&
          hold.status === "ACTIVE"
      );
      expect(row.active_holds).toEqual({
        count: holds.length,
        amount: String(sum(holds.map((hold) => hold.amount))),
      });
    }
    expect(page.money?.available).toEqual([
      {
        currency: "KES",
        count: page.items.length,
        amount: String(sum(page.items.map((row) => row.available))),
      },
    ]);
    const one = await balances({ merchant_id: String(page.items[0].merchant_id) });
    expect(one.items.every((row) => row.merchant_id === page.items[0].merchant_id)).toBe(true);
    expect(one.totals).toEqual(page.totals);
  });

  it("lets Finance freeze and unfreeze both accounts, with a reason, once per submission; the CEO only reads", async () => {
    const row = (await balances()).items[0];
    const path = `/ledger/merchant-balances/${row.merchant_id}/${row.currency}/status`;
    const template = "/ledger/merchant-balances/:merchantId/:currency/status" as const;
    const body = {
      action: "FREEZE",
      reason: "Fraud investigation on recent payouts",
      available_version: row.available_account.version,
      reserved_version: row.reserved_account.version,
    };
    expect((await call(CEO, "POST", path, template, { body })).resultCode).toBe(403);
    const blank = await call(CONTROLLER, "POST", path, template, {
      body: { ...body, reason: "  " },
    });
    expect(blank).toMatchObject({ resultCode: 422, errorCode: "VALIDATION" });
    const stale = await call(CONTROLLER, "POST", path, template, {
      body: { ...body, available_version: row.available_account.version - 1 },
    });
    expect(stale).toMatchObject({ resultCode: 409, errorCode: "STALE_VERSION" });

    const key = crypto.randomUUID();
    const frozen = await call(CONTROLLER, "POST", path, template, { body, key });
    expect(frozen.resultCode).toBe(200);
    expect(frozen.data).toMatchObject({ status: "FROZEN" });
    expect(account(row.available_account.id).status).toBe("FROZEN");
    expect(account(row.reserved_account.id).status).toBe("FROZEN");
    const version = account(row.available_account.id).version;
    expect(await call(CONTROLLER, "POST", path, template, { body, key })).toEqual(frozen);
    expect(account(row.available_account.id).version).toBe(version);
    const audit = getMockStore().audit_log.filter(
      (entry) => entry.action === "LEDGER_ACCOUNTS_FROZEN"
    );
    expect(audit).toHaveLength(1);
    expect(JSON.stringify(audit[0].new_values)).toContain("Fraud investigation");

    const fresh = frozen.data as Balance;
    const again = await call(CONTROLLER, "POST", path, template, {
      body: {
        ...body,
        available_version: fresh.available_account.version,
        reserved_version: fresh.reserved_account.version,
      },
    });
    expect(again).toMatchObject({ resultCode: 409, errorCode: "NOTHING_TO_CHANGE" });
    const unfrozen = await call(CONTROLLER, "POST", path, template, {
      body: {
        ...body,
        action: "UNFREEZE",
        reason: "Investigation closed",
        available_version: fresh.available_account.version,
        reserved_version: fresh.reserved_account.version,
      },
    });
    expect(unfrozen.data).toMatchObject({ status: "ACTIVE" });
    expect(account(row.reserved_account.id).status).toBe("ACTIVE");
  });
});

describe("holds (FIN-05)", () => {
  const holds = (query: Record<string, string> = {}, as = ANALYST) =>
    get<Page<Hold>>("/ledger/holds", "/ledger/holds", { pageSize: "100", ...query }, as);

  it("lists active holds oldest first, flags the expired, and links each payout", async () => {
    const page = await holds({}, PAYOUT_VIEWER);
    expect(page.items.length).toBeGreaterThan(0);
    expect(page.items.every((row) => row.status === "ACTIVE")).toBe(true);
    const created = page.items.map((row) => row.created_at);
    expect(created).toEqual([...created].sort());
    for (const row of page.items)
      expect(row.expired, row.hold_reference).toBe(
        row.expires_at !== null && Date.parse(row.expires_at) < Date.now()
      );
    expect(page.items.some((row) => row.expired)).toBe(true);
    const linked = page.items.find((row) => row.payout)!;
    const payoutId = Number(linked.hold_reference.split(":")[1]);
    expect(linked.payout?.public_id).toBe(
      getMockStore().payout.find((row) => row.id === payoutId)!.public_id
    );
    expect(page.money?.held).toEqual([
      {
        currency: "KES",
        count: page.items.length,
        amount: String(sum(page.items.map((row) => row.amount))),
      },
    ]);
  });

  it("shows closed holds newest first, and has no way to close one", async () => {
    const captured = await holds({ status: "CAPTURED" });
    expect(captured.items.every((row) => row.status === "CAPTURED")).toBe(true);
    const created = captured.items.map((row) => row.created_at);
    expect(created).toEqual([...created].sort().reverse());
    expect(captured.totals).toEqual((await holds()).totals);
    expect(
      (await call(CONTROLLER, "POST", "/ledger/holds", "/ledger/holds", { body: {} })).resultCode
    ).toBe(422);
  });
});
