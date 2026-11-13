import { PERMISSIONS as P } from "../../auth/catalog";
import { hasPermission } from "../../auth/grants";
import { type MockContext } from "../context";
import {
  envelope,
  idempotent,
  invalid,
  pageOf,
  pageParams,
  refused,
  sumMoney,
  writeAudit,
} from "../core";
import { normalSide } from "../seed-ledger";
import { type ApiEnvelope } from "@/types/api";
import type { LedgerAccountRow, LedgerEntryLineRow, MockStore } from "@/types/db";

// `/ledger` (contract → Ledger, FIN-01, FIN-02, FIN-03, FIN-05). The ledger is the book of record:
// balances come from accounts and lines, never from collection or payout figures.

const ZERO = BigInt(0);
const big = (value: string) => BigInt(value);
const total = (values: string[]) => String(values.reduce((sum, value) => sum + big(value), ZERO));
const byAmount = (a: string, b: string) => {
  const diff = big(a) - big(b);
  return diff > ZERO ? 1 : diff < ZERO ? -1 : 0;
};

/** `received_payment:<id>` or `payout:<id>` as the record's public id, for links (FIN-02). */
function sourceOf(store: MockStore, reference: string) {
  const [kind, id] = reference.split(":");
  if (kind === "received_payment") {
    const row = store.received_payment.find((payment) => payment.id === Number(id));
    return row ? { kind: "RECEIVED_PAYMENT", public_id: row.public_id } : null;
  }
  if (kind === "payout") {
    const row = store.payout.find((payout) => payout.id === Number(id));
    return row ? { kind: "PAYOUT", public_id: row.public_id } : null;
  }
  return null;
}

function ownerOf(store: MockStore, row: LedgerAccountRow) {
  if (row.owner_id === null) return null;
  if (row.owner_type === "MERCHANT")
    return {
      id: row.owner_id,
      name: store.organisation.find((org) => org.id === row.owner_id)?.trading_name ?? "—",
    };
  if (row.owner_type === "COLLECTION_ACCOUNT") {
    const paybill = store.collection_account.find((item) => item.id === row.owner_id);
    return { id: row.owner_id, name: paybill ? `${paybill.shortcode} · ${paybill.name}` : "—" };
  }
  return {
    id: row.owner_id,
    name: store.payout_account.find((item) => item.id === row.owner_id)?.name ?? "—",
  };
}

const accountView = (store: MockStore, row: LedgerAccountRow) => ({
  id: row.id,
  name: row.name,
  account_type: row.account_type,
  owner_type: row.owner_type,
  owner: ownerOf(store, row),
  currency: row.currency,
  normal_side: normalSide(row.account_type),
  balance: row.balance,
  allow_negative: row.allow_negative,
  status: row.status,
  version: row.version,
  updated_at: row.updated_at,
});

const entryAt = (store: MockStore) => {
  const at = new Map(store.ledger_entry.map((entry) => [entry.ledger_entry_id, entry.created_at]));
  return (line: LedgerEntryLineRow) => at.get(line.ledger_entry_id) ?? "";
};

/** The lines of one account in statement order: oldest entry first, then line order. */
function linesOf(store: MockStore, accountId: number) {
  const at = entryAt(store);
  return store.ledger_entry_line
    .filter((line) => line.ledger_account_id === accountId)
    .map((line) => ({ line, at: at(line) }))
    .sort((a, b) => a.at.localeCompare(b.at) || a.line.id - b.line.id);
}

/** The account's balance as its lines make it, on its normal side. */
function linesBalance(store: MockStore, row: LedgerAccountRow) {
  const debitNormal = normalSide(row.account_type) === "DEBIT";
  return String(
    store.ledger_entry_line
      .filter((line) => line.ledger_account_id === row.id)
      .reduce(
        (sum, line) =>
          sum +
          (debitNormal ? big(line.debit) - big(line.credit) : big(line.credit) - big(line.debit)),
        ZERO
      )
  );
}

function controls(store: MockStore) {
  const currencies = [...new Set(store.ledger_account.map((row) => row.currency))].sort();
  const trial = currencies.map((currency) => {
    const of = (side: "DEBIT" | "CREDIT") =>
      total(
        store.ledger_account
          .filter((row) => row.currency === currency && normalSide(row.account_type) === side)
          .map((row) => row.balance)
      );
    const debit = of("DEBIT");
    const credit = of("CREDIT");
    return {
      currency,
      debit_normal: debit,
      credit_normal: credit,
      difference: String(big(debit) - big(credit)),
    };
  });
  const unbalanced = store.ledger_entry.flatMap((entry) => {
    const lines = store.ledger_entry_line.filter(
      (line) => line.ledger_entry_id === entry.ledger_entry_id
    );
    const debit = total(lines.map((line) => line.debit));
    const credit = total(lines.map((line) => line.credit));
    return debit === credit
      ? []
      : [
          {
            ledger_entry_id: entry.ledger_entry_id,
            entry_type: entry.entry_type,
            currency: entry.currency,
            total_debit: debit,
            total_credit: credit,
            created_at: entry.created_at,
          },
        ];
  });
  const mismatches = store.ledger_account.flatMap((row) => {
    const fromLines = linesBalance(store, row);
    return fromLines === row.balance
      ? []
      : [
          {
            ledger_account_id: row.id,
            name: row.name,
            account_type: row.account_type,
            currency: row.currency,
            stored_balance: row.balance,
            lines_balance: fromLines,
            difference: String(big(row.balance) - big(fromLines)),
          },
        ];
  });
  const breaks =
    trial.filter((row) => row.difference !== "0").length + unbalanced.length + mismatches.length;
  return {
    healthy: breaks === 0,
    breaks,
    checked_at: new Date().toISOString(),
    trial_balance: trial,
    unbalanced_entries: unbalanced,
    balance_mismatches: mismatches,
  };
}

/** One row per merchant and currency: its available and reserved accounts (FIN-01). */
function balanceRows(store: MockStore) {
  return store.ledger_account
    .filter((row) => row.account_type === "MERCHANT_AVAILABLE" && row.owner_id !== null)
    .flatMap((availableAccount) => {
      const reservedAccount = store.ledger_account.find(
        (row) =>
          row.account_type === "MERCHANT_RESERVED" &&
          row.owner_id === availableAccount.owner_id &&
          row.currency === availableAccount.currency
      );
      if (!reservedAccount) return [];
      const merchantId = availableAccount.owner_id!;
      const holds = store.ledger_hold.filter(
        (hold) =>
          hold.organisation_id === merchantId &&
          hold.currency === availableAccount.currency &&
          hold.status === "ACTIVE"
      );
      const statuses = [availableAccount.status, reservedAccount.status];
      return [
        {
          merchant_id: merchantId,
          merchant_name:
            store.organisation.find((org) => org.id === merchantId)?.trading_name ?? "—",
          currency: availableAccount.currency,
          available: availableAccount.balance,
          reserved: reservedAccount.balance,
          total: String(big(availableAccount.balance) + big(reservedAccount.balance)),
          status: statuses.every((status) => status === "CLOSED")
            ? "CLOSED"
            : statuses.includes("FROZEN")
              ? "FROZEN"
              : "ACTIVE",
          available_account: { id: availableAccount.id, version: availableAccount.version },
          reserved_account: { id: reservedAccount.id, version: reservedAccount.version },
          active_holds: { count: holds.length, amount: total(holds.map((hold) => hold.amount)) },
          updated_at: [availableAccount.updated_at, reservedAccount.updated_at].sort().at(-1)!,
        },
      ];
    });
}

function holdView(store: MockStore, hold: MockStore["ledger_hold"][number]) {
  const [kind, id] = hold.hold_reference.split(":");
  const payout = kind === "payout" ? store.payout.find((row) => row.id === Number(id)) : undefined;
  const expiresAt = hold.expires_at ?? null;
  return {
    id: hold.id,
    hold_reference: hold.hold_reference,
    merchant_id: hold.organisation_id,
    merchant_name:
      store.organisation.find((org) => org.id === hold.organisation_id)?.trading_name ?? "—",
    currency: hold.currency,
    amount: hold.amount,
    status: hold.status,
    created_at: hold.created_at,
    expires_at: expiresAt,
    expired: hold.status === "ACTIVE" && expiresAt !== null && Date.parse(expiresAt) < Date.now(),
    closed_at: hold.closed_at,
    payout: payout
      ? {
          public_id: payout.public_id,
          client_reference: payout.client_reference,
          status: payout.status,
        }
      : null,
  };
}

const countBy = <T>(rows: T[], key: (row: T) => string) => {
  const counts: Record<string, number> = {};
  for (const row of rows) counts[key(row)] = (counts[key(row)] ?? 0) + 1;
  return counts;
};

/** The query's keys are all allowed, and its paging is in range. */
function listQuery(query: URLSearchParams, allowed: string[]) {
  const keys = new Set(["page", "pageSize", "sort", ...allowed]);
  if ([...query.keys()].some((key) => !keys.has(key))) return undefined;
  return pageParams(query);
}

/** `field:asc|desc` among the allowed fields, or the default; undefined for anything else. */
function sortOf(query: URLSearchParams, fields: string[], fallback: [string, "asc" | "desc"]) {
  const sort = query.get("sort");
  if (!sort) return fallback;
  const [field, order] = sort.split(":");
  if (!fields.includes(field) || (order !== "asc" && order !== "desc")) return undefined;
  return [field, order] as [string, "asc" | "desc"];
}

export function handleLedger(ctx: MockContext): ApiEnvelope<unknown> | undefined {
  const { parts, request, store, query, grants, userId } = ctx;
  if (parts[0] !== "ledger") return undefined;
  const ledgerView = hasPermission(grants, P.ledgerView);
  const moneyView = ledgerView || hasPermission(grants, P.payoutView);
  const isGet = request.method === "GET";

  // The light every signed-in staff member sees in the header.
  if (parts[1] === "health" && parts.length === 2) {
    const user = store.user_account.find((row) => row.id === userId);
    if (!user || user.user_type !== "STAFF") return envelope(403);
    const { healthy, breaks, checked_at } = controls(store);
    return envelope(200, { healthy, breaks, checked_at });
  }

  if (parts[1] === "controls" && parts.length === 2) {
    if (!ledgerView) return envelope(403);
    const { healthy, checked_at, trial_balance, unbalanced_entries, balance_mismatches } =
      controls(store);
    return envelope(200, {
      healthy,
      checked_at,
      trial_balance,
      unbalanced_entries,
      balance_mismatches,
    });
  }

  if (parts[1] === "accounts" && parts.length === 2 && isGet) {
    if (!ledgerView) return envelope(403);
    const paging = listQuery(query, ["account_type", "owner_type", "currency", "status", "search"]);
    const sort = sortOf(query, ["name", "balance"], ["name", "asc"]);
    if (!paging || !sort) return envelope(422);
    const search = query.get("search")?.trim().toLowerCase();
    const rows = store.ledger_account
      .map((row) => accountView(store, row))
      .filter(
        (row) =>
          (!query.get("account_type") || row.account_type === query.get("account_type")) &&
          (!query.get("owner_type") || row.owner_type === query.get("owner_type")) &&
          (!query.get("currency") || row.currency === query.get("currency")) &&
          (!query.get("status") || row.status === query.get("status")) &&
          (!search ||
            row.name.toLowerCase().includes(search) ||
            (row.owner?.name ?? "").toLowerCase().includes(search))
      )
      .sort((a, b) => {
        const order =
          sort[0] === "balance" ? byAmount(a.balance, b.balance) : a.name.localeCompare(b.name);
        return sort[1] === "asc" ? order : -order;
      });
    return envelope(200, pageOf(rows, paging.page, paging.pageSize));
  }

  if (parts[1] === "accounts" && parts.length === 4 && parts[3] === "statement" && isGet) {
    if (!ledgerView) return envelope(403);
    const row = store.ledger_account.find((item) => item.id === Number(parts[2]));
    const from = Date.parse(query.get("from") ?? "");
    const to = Date.parse(query.get("to") ?? "");
    const paging = pageParams(query);
    if (Number.isNaN(from) || Number.isNaN(to) || to <= from || !paging)
      return envelope(422, null, "Send the period as ISO-8601 instants, from before to");
    if (!row) return envelope(404);
    const all = linesOf(store, row.id);
    const before = all.filter(({ at }) => Date.parse(at) < from);
    const upTo = all.filter(({ at }) => Date.parse(at) < to);
    const opening = before.at(-1)?.line.balance_after ?? "0";
    const inRange = all.filter(({ at }) => Date.parse(at) >= from && Date.parse(at) < to);
    const items = inRange.map(({ line, at }) => {
      const entry = store.ledger_entry.find(
        (item) => item.ledger_entry_id === line.ledger_entry_id
      )!;
      return {
        line_id: line.id,
        entry_id: entry.ledger_entry_id,
        entry_type: entry.entry_type,
        effective_date: entry.effective_date,
        created_at: at,
        source_system: entry.source_system,
        source_reference: entry.source_reference,
        source: sourceOf(store, entry.source_reference),
        description: entry.description,
        debit: line.debit,
        credit: line.credit,
        balance_after: line.balance_after,
      };
    });
    return envelope(200, {
      account: accountView(store, row),
      from: new Date(from).toISOString(),
      to: new Date(to).toISOString(),
      opening_balance: opening,
      closing_balance: upTo.at(-1)?.line.balance_after ?? opening,
      ...pageOf(items, paging.page, query.get("pageSize") ? paging.pageSize : 50),
    });
  }

  if (parts[1] === "entries" && parts.length === 3 && isGet) {
    if (!ledgerView) return envelope(403);
    const id = Number(parts[2]);
    const entry = store.ledger_entry.find((row) => row.ledger_entry_id === id);
    if (!entry) return envelope(404);
    const [creator, staffId] = entry.created_by.split(":");
    const staff =
      creator === "staff"
        ? store.user_account.find((row) => row.id === Number(staffId))
        : undefined;
    const person = staff && store.person.find((row) => row.id === staff.person_id);
    return envelope(200, {
      id: entry.ledger_entry_id,
      entry_type: entry.entry_type,
      source_system: entry.source_system,
      source_reference: entry.source_reference,
      source: sourceOf(store, entry.source_reference),
      idempotency_key: entry.idempotency_key,
      currency: entry.currency,
      total_amount: entry.amount,
      description: entry.description,
      effective_date: entry.effective_date,
      created_by:
        creator === "staff"
          ? {
              kind: "STAFF",
              id: Number(staffId),
              name: person ? `${person.first_name} ${person.last_name}` : `Staff ${staffId}`,
            }
          : { kind: "SERVICE", name: entry.created_by },
      created_at: entry.created_at,
      reverses_entry_id: entry.reverses_entry_id,
      reversed_by_entry_id:
        store.ledger_entry.find((row) => row.reverses_entry_id === entry.ledger_entry_id)
          ?.ledger_entry_id ?? null,
      lines: store.ledger_entry_line
        .filter((line) => line.ledger_entry_id === entry.ledger_entry_id)
        .map((line) => {
          const account = store.ledger_account.find((row) => row.id === line.ledger_account_id)!;
          return {
            line_id: line.id,
            account: { id: account.id, name: account.name, account_type: account.account_type },
            debit: line.debit,
            credit: line.credit,
            balance_after: line.balance_after,
          };
        }),
    });
  }

  if (parts[1] === "merchant-balances" && parts.length === 2 && isGet) {
    if (!moneyView) return envelope(403);
    const paging = listQuery(query, ["merchant_id", "currency", "status", "search"]);
    const sort = sortOf(query, ["merchant_name", "available", "total"], ["merchant_name", "asc"]);
    if (!paging || !sort) return envelope(422);
    const all = balanceRows(store);
    const search = query.get("search")?.trim().toLowerCase();
    const rows = all
      .filter(
        (row) =>
          (!query.get("merchant_id") || String(row.merchant_id) === query.get("merchant_id")) &&
          (!query.get("currency") || row.currency === query.get("currency")) &&
          (!query.get("status") || row.status === query.get("status")) &&
          (!search || row.merchant_name.toLowerCase().includes(search))
      )
      .sort((a, b) => {
        const order =
          sort[0] === "merchant_name"
            ? a.merchant_name.localeCompare(b.merchant_name)
            : byAmount(
                sort[0] === "available" ? a.available : a.total,
                sort[0] === "available" ? b.available : b.total
              );
        return sort[1] === "asc" ? order : -order;
      });
    return envelope(200, {
      ...pageOf(rows, paging.page, paging.pageSize),
      totals: countBy(all, (row) => row.status),
      money: {
        available: sumMoney(rows, (row) => ({ currency: row.currency, amount: row.available })),
        reserved: sumMoney(rows, (row) => ({ currency: row.currency, amount: row.reserved })),
      },
    });
  }

  if (parts[1] === "merchant-balances" && parts.length === 5 && parts[4] === "status") {
    if (request.method !== "POST") return envelope(422);
    if (!hasPermission(grants, P.ledgerAdjust)) return envelope(403);
    const body = (request.body ?? {}) as Record<string, unknown>;
    return idempotent(store, userId, request.idempotencyKey, body, () => {
      const reason = typeof body.reason === "string" ? body.reason.trim() : "";
      if (body.action !== "FREEZE" && body.action !== "UNFREEZE")
        return invalid([{ field: "action", message: "Choose freeze or unfreeze" }]);
      if (reason.length < 3 || reason.length > 255)
        return invalid([{ field: "reason", message: "Give a reason of 3 to 255 characters" }]);
      const current = balanceRows(store).find(
        (row) => String(row.merchant_id) === parts[2] && row.currency === parts[3]
      );
      if (!current) return envelope(404);
      if (current.status === "CLOSED")
        return refused(422, "ACCOUNT_CLOSED", "These accounts are closed");
      if (
        body.available_version !== current.available_account.version ||
        body.reserved_version !== current.reserved_account.version
      )
        return envelope(409, current, "Changed by someone else", { errorCode: "STALE_VERSION" });
      const freeze = body.action === "FREEZE";
      if (freeze === (current.status === "FROZEN"))
        return refused(
          409,
          "NOTHING_TO_CHANGE",
          freeze ? "These accounts are already frozen" : "These accounts aren't frozen"
        );
      const now = new Date().toISOString();
      for (const id of [current.available_account.id, current.reserved_account.id]) {
        const account = store.ledger_account.find((row) => row.id === id)!;
        account.status = freeze ? "FROZEN" : "ACTIVE";
        account.version += 1;
        account.updated_at = now;
      }
      writeAudit(store, {
        user_account_id: userId,
        organisation_id: current.merchant_id,
        action: freeze ? "LEDGER_ACCOUNTS_FROZEN" : "LEDGER_ACCOUNTS_UNFROZEN",
        entity_type: "ledger_account",
        entity_id: current.available_account.id,
        old_values: { status: current.status },
        new_values: { status: freeze ? "FROZEN" : "ACTIVE", currency: current.currency, reason },
      });
      return envelope(
        200,
        balanceRows(store).find(
          (row) => row.merchant_id === current.merchant_id && row.currency === current.currency
        )
      );
    });
  }

  if (parts[1] === "holds" && parts.length === 2) {
    if (!isGet)
      return envelope(422, null, "Holds close only by capture or release in the payout flow");
    if (!moneyView) return envelope(403);
    const paging = listQuery(query, ["status", "merchant_id", "currency", "expired", "from", "to"]);
    const status = query.get("status") ?? "ACTIVE";
    const sort = sortOf(
      query,
      ["created_at", "amount"],
      ["created_at", status === "ACTIVE" ? "asc" : "desc"]
    );
    if (!paging || !sort || !["ACTIVE", "CAPTURED", "RELEASED"].includes(status))
      return envelope(422);
    const from = query.get("from");
    const to = query.get("to");
    const all = store.ledger_hold.map((hold) => holdView(store, hold));
    const rows = all
      .filter(
        (row) =>
          row.status === status &&
          (!query.get("merchant_id") || String(row.merchant_id) === query.get("merchant_id")) &&
          (!query.get("currency") || row.currency === query.get("currency")) &&
          (query.get("expired") !== "true" || row.expired) &&
          (!from || Date.parse(row.created_at) >= Date.parse(from)) &&
          (!to || Date.parse(row.created_at) < Date.parse(to))
      )
      .sort((a, b) => {
        const order =
          sort[0] === "amount"
            ? byAmount(a.amount, b.amount)
            : a.created_at.localeCompare(b.created_at) || a.id - b.id;
        return sort[1] === "asc" ? order : -order;
      });
    return envelope(200, {
      ...pageOf(rows, paging.page, paging.pageSize),
      totals: countBy(all, (row) => row.status),
      money: { held: sumMoney(rows, (row) => row) },
    });
  }

  return envelope(404);
}
