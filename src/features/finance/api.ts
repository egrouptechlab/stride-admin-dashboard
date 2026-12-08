import "server-only";
import { z } from "zod";
import type { ApiClient } from "@/lib/api/client";
import { createEnvelopeSchema, createPaginatedSchema } from "@/lib/api/contracts";
import { sortParam, DEFAULT_PAGE_SIZE } from "@/lib/api/list";
import { withSessionApi } from "@/lib/api/session-api";
import type { ApiRouteTemplate } from "@/lib/api/transport";
import { moneyCardsSchema, toMoneyCards } from "@/lib/money-cards";
import { eatDayToUtcRange } from "@/lib/time";
import {
  ACCOUNT_SORT_FIELDS,
  BALANCE_SORT_FIELDS,
  HOLD_SORT_FIELDS,
  type AccountQuery,
  type BalancePage,
  type BalanceQuery,
  type HoldPage,
  type HoldQuery,
  type LedgerAccount,
  type LedgerControls,
  type LedgerEntry,
  type LedgerHealth,
  type Page,
  type Statement,
  type StatementQuery,
} from "./model";
import type {
  BreakPage,
  BreakQuery,
  ReconciliationBreak,
  ReconciliationQuery,
  ReconciliationSummary,
} from "./reconciliation";
import type { RevenueQuery, RevenueReport } from "./revenue";

// The ledger (contract → Ledger). Every reply is parsed here: a balance with cents, a float or an
// unknown shape is refused before it reaches a screen.

/** A balance on the account's normal side; negative only where the account allows it. */
const balance = z.string().regex(/^-?\d+$/);
const money = z.string().regex(/^\d+$/);
const source = z.object({ kind: z.string(), public_id: z.string() }).nullable();

const accountRow = z.object({
  id: z.number(),
  name: z.string(),
  account_type: z.string(),
  owner_type: z.string(),
  owner: z.object({ id: z.number(), name: z.string() }).nullable(),
  currency: z.string(),
  normal_side: z.enum(["DEBIT", "CREDIT"]),
  balance,
  allow_negative: z.boolean(),
  status: z.string(),
  version: z.number().int(),
  updated_at: z.string(),
});
const toAccount = (row: z.infer<typeof accountRow>): LedgerAccount => ({
  id: row.id,
  name: row.name,
  accountType: row.account_type,
  ownerType: row.owner_type,
  owner: row.owner,
  currency: row.currency,
  normalSide: row.normal_side,
  balance: row.balance,
  allowNegative: row.allow_negative,
  status: row.status,
  version: row.version,
  updatedAt: row.updated_at,
});
const toSource = (row: z.infer<typeof source>) =>
  row && { kind: row.kind, publicId: row.public_id };

const controls = z.object({
  healthy: z.boolean(),
  checked_at: z.string(),
  trial_balance: z.array(
    z.object({
      currency: z.string(),
      debit_normal: balance,
      credit_normal: balance,
      difference: balance,
    })
  ),
  unbalanced_entries: z.array(
    z.object({
      ledger_entry_id: z.number(),
      entry_type: z.string(),
      currency: z.string(),
      total_debit: money,
      total_credit: money,
      created_at: z.string(),
    })
  ),
  balance_mismatches: z.array(
    z.object({
      ledger_account_id: z.number(),
      name: z.string(),
      account_type: z.string(),
      currency: z.string(),
      stored_balance: balance,
      lines_balance: balance,
      difference: balance,
    })
  ),
});

const statementLine = z.object({
  line_id: z.number(),
  entry_id: z.number(),
  entry_type: z.string(),
  effective_date: z.string(),
  created_at: z.string(),
  source_system: z.string(),
  source_reference: z.string(),
  source,
  description: z.string(),
  debit: money,
  credit: money,
  balance_after: balance,
});
const statement = createPaginatedSchema(statementLine).extend({
  account: accountRow,
  from: z.string(),
  to: z.string(),
  opening_balance: balance,
  closing_balance: balance,
});

/** FIN-02 entry detail; FIN-06 reverses it. */
export const entry = z.object({
  id: z.number(),
  entry_type: z.string(),
  source_system: z.string(),
  source_reference: z.string(),
  source,
  idempotency_key: z.string(),
  currency: z.string(),
  total_amount: money,
  description: z.string(),
  effective_date: z.string(),
  created_by: z.object({
    kind: z.enum(["SERVICE", "STAFF"]),
    id: z.number().optional(),
    name: z.string(),
  }),
  created_at: z.string(),
  reverses_entry_id: z.number().nullable(),
  reversed_by_entry_id: z.number().nullable(),
  can_reverse: z.boolean(),
  cannot_reverse_reason: z.string().nullable(),
  adjustment: z
    .object({ id: z.number(), requested_by: z.string(), decided_by: z.string() })
    .nullable(),
  lines: z.array(
    z.object({
      line_id: z.number(),
      account: z.object({ id: z.number(), name: z.string(), account_type: z.string() }),
      debit: money,
      credit: money,
      balance_after: balance,
    })
  ),
});

/** FIN-02 entry detail as the screens use it. */
export const toEntry = (data: z.infer<typeof entry>): LedgerEntry => ({
  id: data.id,
  entryType: data.entry_type,
  sourceSystem: data.source_system,
  sourceReference: data.source_reference,
  source: toSource(data.source),
  idempotencyKey: data.idempotency_key,
  currency: data.currency,
  totalAmount: data.total_amount,
  description: data.description,
  effectiveDate: data.effective_date,
  createdBy: data.created_by,
  createdAt: data.created_at,
  reversesEntryId: data.reverses_entry_id,
  reversedByEntryId: data.reversed_by_entry_id,
  canReverse: data.can_reverse,
  cannotReverseReason: data.cannot_reverse_reason,
  adjustment: data.adjustment && {
    id: data.adjustment.id,
    requestedBy: data.adjustment.requested_by,
    decidedBy: data.adjustment.decided_by,
  },
  lines: data.lines.map((line) => ({
    lineId: line.line_id,
    account: {
      id: line.account.id,
      name: line.account.name,
      accountType: line.account.account_type,
    },
    debit: line.debit,
    credit: line.credit,
    balanceAfter: line.balance_after,
  })),
});

const balanceRow = z.object({
  merchant_id: z.number(),
  merchant_name: z.string(),
  currency: z.string(),
  available: balance,
  reserved: balance,
  total: balance,
  status: z.string(),
  available_account: z.object({ id: z.number(), version: z.number().int() }),
  reserved_account: z.object({ id: z.number(), version: z.number().int() }),
  active_holds: z.object({ count: z.number().int(), amount: money }),
  updated_at: z.string(),
});
const toBalance = (row: z.infer<typeof balanceRow>) => ({
  merchantId: row.merchant_id,
  merchantName: row.merchant_name,
  currency: row.currency,
  available: row.available,
  reserved: row.reserved,
  total: row.total,
  status: row.status,
  availableAccount: row.available_account,
  reservedAccount: row.reserved_account,
  activeHolds: row.active_holds,
  updatedAt: row.updated_at,
});

const holdRow = z.object({
  id: z.number(),
  hold_reference: z.string(),
  merchant_id: z.number(),
  merchant_name: z.string(),
  currency: z.string(),
  amount: money,
  status: z.string(),
  created_at: z.string(),
  expires_at: z.string().nullable(),
  expired: z.boolean(),
  closed_at: z.string().nullable(),
  payout: z
    .object({ public_id: z.string(), client_reference: z.string(), status: z.string() })
    .nullable(),
});

const writeReply = createEnvelopeSchema(z.unknown());

// Revenue and costs (contract → Revenue and costs, FIN-08). Whole units; net revenue and the
// differences may be negative.
const ref = z.object({ id: z.number(), name: z.string() });
const revenue = z.object({
  from: z.string(),
  to: z.string(),
  checked_at: z.string(),
  collection_fees: z.array(
    z.object({
      merchant: ref,
      service: z.object({ id: z.number(), code: z.string() }).nullable(),
      currency: z.string(),
      count: z.number().int(),
      amount: money,
      fees: money,
    })
  ),
  payout_fees: z.array(
    z.object({
      merchant: ref,
      destination_type: z.string(),
      currency: z.string(),
      count: z.number().int(),
      amount: money,
      fees: money,
    })
  ),
  provider_charges: z.array(
    z.object({
      provider: ref,
      rail: z.string(),
      currency: z.string(),
      count: z.number().int(),
      charges: money,
    })
  ),
  totals: z.array(
    z.object({
      currency: z.string(),
      collection_fees: money,
      payout_fees: money,
      fees: money,
      provider_charges: money,
      net_revenue: balance,
      ledger_fee_revenue: balance,
      fee_difference: balance,
      ledger_provider_expense: balance,
      charge_difference: balance,
    })
  ),
});

// Reconciliation (contract → Reconciliation, FIN-04). Float figures may carry provider cents.
const decimal = z.string().regex(/^-?\d+(\.\d{1,2})?$/);
const paybillRef = z.object({ id: z.number(), shortcode: z.string() });
const summary = z.object({
  checked_at: z.string(),
  from: z.string(),
  to: z.string(),
  checks: z.array(
    z.object({
      check: z.enum(["collections", "suspense", "payout-holds", "float"]),
      breaks: z.number().int(),
      posting: z.number().int(),
      compared: z.number().int(),
    })
  ),
});
const collectionBreak = z.object({
  kind: z.string(),
  day: z.string(),
  paybill: paybillRef.nullable(),
  currency: z.string(),
  clearing_account_id: z.number().nullable(),
  payment: z
    .object({ public_id: z.string(), receipt: z.string(), amount: money, received_at: z.string() })
    .nullable(),
  entry: z.object({ id: z.number(), amount: money, created_at: z.string() }).nullable(),
  source_amount: money,
  ledger_amount: money,
  difference: balance,
});
const suspenseBreak = z.object({
  kind: z.string(),
  paybill: paybillRef,
  currency: z.string(),
  suspense_account_id: z.number(),
  ledger_balance: balance,
  open_cases: z.object({ count: z.number().int(), amount: money }),
  difference: balance,
});
const holdBreak = z.object({
  kind: z.string(),
  payout: z.object({
    public_id: z.string(),
    client_reference: z.string(),
    status: z.string(),
    merchant_id: z.number(),
    merchant_name: z.string(),
    total_debit: money,
    currency: z.string(),
  }),
  hold: z
    .object({ id: z.number(), reference: z.string(), status: z.string(), amount: money })
    .nullable(),
});
const floatBreak = z.object({
  kind: z.string(),
  funding_account: z.object({ id: z.number(), name: z.string(), identifier_masked: z.string() }),
  currency: z.string(),
  float_account_id: z.number().nullable(),
  provider_balance: decimal.nullable(),
  reported_at: z.string().nullable(),
  stale: z.boolean(),
  ledger_balance: balance,
  difference: decimal.nullable(),
});

/** One break as the screen reads it; the check decides its shape. */
function toBreak(check: BreakQuery["check"], row: unknown): ReconciliationBreak {
  if (check === "collections") {
    const item = collectionBreak.parse(row);
    return {
      check,
      kind: item.kind,
      day: item.day,
      paybill: item.paybill,
      currency: item.currency,
      clearingAccountId: item.clearing_account_id,
      payment: item.payment && {
        publicId: item.payment.public_id,
        receipt: item.payment.receipt,
        amount: item.payment.amount,
        receivedAt: item.payment.received_at,
      },
      entry: item.entry && {
        id: item.entry.id,
        amount: item.entry.amount,
        createdAt: item.entry.created_at,
      },
      sourceAmount: item.source_amount,
      ledgerAmount: item.ledger_amount,
      difference: item.difference,
    };
  }
  if (check === "suspense") {
    const item = suspenseBreak.parse(row);
    return {
      check,
      kind: item.kind,
      paybill: item.paybill,
      paybillId: item.paybill.id,
      currency: item.currency,
      suspenseAccountId: item.suspense_account_id,
      ledgerBalance: item.ledger_balance,
      openCases: item.open_cases,
      difference: item.difference,
    };
  }
  if (check === "payout-holds") {
    const item = holdBreak.parse(row);
    return {
      check,
      kind: item.kind,
      payoutPublicId: item.payout.public_id,
      merchantId: item.payout.merchant_id,
      merchantName: item.payout.merchant_name,
      payout: {
        clientReference: item.payout.client_reference,
        status: item.payout.status,
        totalDebit: item.payout.total_debit,
        currency: item.payout.currency,
      },
      hold: item.hold,
    };
  }
  const item = floatBreak.parse(row);
  return {
    check,
    kind: item.kind,
    fundingAccount: {
      id: item.funding_account.id,
      name: item.funding_account.name,
      identifierMasked: item.funding_account.identifier_masked,
    },
    currency: item.currency,
    floatAccountId: item.float_account_id,
    providerBalance: item.provider_balance,
    reportedAt: item.reported_at,
    stale: item.stale,
    ledgerBalance: item.ledger_balance,
    difference: item.difference,
  };
}

/** List paging, sort and the filters that are set, as the BFF's query. */
function listParams(
  query: { page?: number; pageSize?: number; sort?: AccountQuery["sort"] },
  sortFields: Readonly<Record<string, string>>,
  filters: [string, string | number | undefined][]
) {
  const params: Record<string, string | number> = {
    page: query.page ?? 1,
    pageSize: query.pageSize ?? DEFAULT_PAGE_SIZE,
  };
  for (const [key, value] of filters) if (value !== undefined && value !== "") params[key] = value;
  const sort = sortParam(query.sort, sortFields);
  if (sort) params.sort = sort;
  return params;
}

export function createFinanceApi(client: ApiClient, token: string) {
  async function get<T extends z.ZodType>(
    path: string,
    routeTemplate: ApiRouteTemplate,
    schema: T,
    query?: Record<string, string | number>
  ): Promise<z.infer<T> | null> {
    const reply = (await client.request(
      { method: "GET", path, routeTemplate, token, query },
      createEnvelopeSchema(z.unknown())
    )) as { resultCode: number; success: boolean; message: string; data: unknown };
    if (reply.resultCode === 404) return null;
    if (!reply.success || reply.data === null) throw new Error(reply.message);
    return schema.parse(reply.data);
  }
  const must = <T>(value: T | null): T => {
    if (value === null) throw new Error("Not found");
    return value;
  };

  return {
    /** FIN-08: fees earned and provider charges for a period of EAT days, `toDay` included. */
    async revenue(query: RevenueQuery): Promise<RevenueReport> {
      const data = must(
        await get(
          "/ledger/revenue",
          "/ledger/revenue",
          revenue,
          eatDayToUtcRange(query.fromDay, query.toDay)
        )
      );
      return {
        from: data.from,
        to: data.to,
        checkedAt: data.checked_at,
        collectionFees: data.collection_fees,
        payoutFees: data.payout_fees.map(({ destination_type, ...row }) => ({
          ...row,
          destinationType: destination_type,
        })),
        providerCharges: data.provider_charges,
        totals: data.totals.map((row) => ({
          currency: row.currency,
          collectionFees: row.collection_fees,
          payoutFees: row.payout_fees,
          fees: row.fees,
          providerCharges: row.provider_charges,
          netRevenue: row.net_revenue,
          ledgerFeeRevenue: row.ledger_fee_revenue,
          feeDifference: row.fee_difference,
          ledgerProviderExpense: row.ledger_provider_expense,
          chargeDifference: row.charge_difference,
        })),
      };
    },
    /** FIN-04: the four checks for a period of EAT days, `toDay` included. */
    async reconciliation(query: ReconciliationQuery): Promise<ReconciliationSummary> {
      const data = must(
        await get(
          "/ledger/reconciliation",
          "/ledger/reconciliation",
          summary,
          eatDayToUtcRange(query.fromDay, query.toDay)
        )
      );
      return { checkedAt: data.checked_at, from: data.from, to: data.to, checks: data.checks };
    },
    async breaks(query: BreakQuery): Promise<BreakPage> {
      const data = must(
        await get(
          `/ledger/reconciliation/${query.check}`,
          "/ledger/reconciliation/:check",
          createPaginatedSchema(z.unknown()).extend({ totals: z.record(z.string(), z.number()) }),
          {
            ...eatDayToUtcRange(query.fromDay, query.toDay),
            page: query.page ?? 1,
            pageSize: query.pageSize ?? DEFAULT_PAGE_SIZE,
          }
        )
      );
      return { ...data, items: data.items.map((row) => toBreak(query.check, row)) };
    },
    /** The header light (FIN-03), for every signed-in staff member. */
    async health(): Promise<LedgerHealth> {
      const data = must(
        await get(
          "/ledger/health",
          "/ledger/health",
          z.object({ healthy: z.boolean(), breaks: z.number().int(), checked_at: z.string() })
        )
      );
      return { healthy: data.healthy, breaks: data.breaks, checkedAt: data.checked_at };
    },
    async controls(): Promise<LedgerControls> {
      const data = must(await get("/ledger/controls", "/ledger/controls", controls));
      return {
        healthy: data.healthy,
        checkedAt: data.checked_at,
        trialBalance: data.trial_balance.map((row) => ({
          currency: row.currency,
          debitNormal: row.debit_normal,
          creditNormal: row.credit_normal,
          difference: row.difference,
        })),
        unbalancedEntries: data.unbalanced_entries.map((row) => ({
          entryId: row.ledger_entry_id,
          entryType: row.entry_type,
          currency: row.currency,
          totalDebit: row.total_debit,
          totalCredit: row.total_credit,
          createdAt: row.created_at,
        })),
        balanceMismatches: data.balance_mismatches.map((row) => ({
          accountId: row.ledger_account_id,
          name: row.name,
          accountType: row.account_type,
          currency: row.currency,
          storedBalance: row.stored_balance,
          linesBalance: row.lines_balance,
          difference: row.difference,
        })),
      };
    },
    async accounts(query: AccountQuery): Promise<Page<LedgerAccount>> {
      const data = must(
        await get(
          "/ledger/accounts",
          "/ledger/accounts",
          createPaginatedSchema(accountRow),
          listParams(query, ACCOUNT_SORT_FIELDS, [
            ["account_type", query.accountType],
            ["owner_type", query.ownerType],
            ["currency", query.currency],
            ["status", query.status],
            ["search", query.search?.trim()],
          ])
        )
      );
      return { ...data, items: data.items.map(toAccount) };
    },
    /** A statement for EAT days, `toDay` included; null for an unknown account. */
    async statement(query: StatementQuery): Promise<Statement | null> {
      const range = eatDayToUtcRange(query.fromDay, query.toDay);
      const data = await get(
        `/ledger/accounts/${query.accountId}/statement`,
        "/ledger/accounts/:id/statement",
        statement,
        { ...range, page: query.page ?? 1, pageSize: query.pageSize ?? DEFAULT_PAGE_SIZE }
      );
      return (
        data && {
          account: toAccount(data.account),
          from: data.from,
          to: data.to,
          openingBalance: data.opening_balance,
          closingBalance: data.closing_balance,
          page: data.page,
          pageSize: data.pageSize,
          totalItems: data.totalItems,
          totalPages: data.totalPages,
          items: data.items.map((row) => ({
            lineId: row.line_id,
            entryId: row.entry_id,
            entryType: row.entry_type,
            effectiveDate: row.effective_date,
            createdAt: row.created_at,
            sourceSystem: row.source_system,
            sourceReference: row.source_reference,
            source: toSource(row.source),
            description: row.description,
            debit: row.debit,
            credit: row.credit,
            balanceAfter: row.balance_after,
          })),
        }
      );
    },
    async entry(id: number): Promise<LedgerEntry | null> {
      const data = await get(`/ledger/entries/${id}`, "/ledger/entries/:id", entry);
      return data && toEntry(data);
    },
    async balances(query: BalanceQuery): Promise<BalancePage> {
      const data = must(
        await get(
          "/ledger/merchant-balances",
          "/ledger/merchant-balances",
          createPaginatedSchema(balanceRow).extend({
            totals: z.record(z.string(), z.number()),
            money: moneyCardsSchema(["available", "reserved"]),
          }),
          listParams(query, BALANCE_SORT_FIELDS, [
            ["merchant_id", query.merchantId],
            ["currency", query.currency],
            ["status", query.status],
            ["search", query.search?.trim()],
          ])
        )
      );
      return { ...data, items: data.items.map(toBalance), money: toMoneyCards(data.money) };
    },
    /** FIN-01: freeze or unfreeze both of a merchant's accounts in one currency. */
    setAccountsStatus(
      merchantId: number,
      currency: string,
      body: {
        action: "FREEZE" | "UNFREEZE";
        reason: string;
        available_version: number;
        reserved_version: number;
      },
      idempotencyKey: string
    ) {
      return client.request(
        {
          method: "POST",
          path: `/ledger/merchant-balances/${merchantId}/${encodeURIComponent(currency)}/status`,
          routeTemplate: "/ledger/merchant-balances/:merchantId/:currency/status",
          token,
          body,
          idempotencyKey,
        },
        writeReply
      );
    },
    async holds(query: HoldQuery): Promise<HoldPage> {
      const range =
        query.fromDay || query.toDay
          ? eatDayToUtcRange(query.fromDay ?? query.toDay!, query.toDay ?? query.fromDay)
          : undefined;
      const data = must(
        await get(
          "/ledger/holds",
          "/ledger/holds",
          createPaginatedSchema(holdRow).extend({
            totals: z.record(z.string(), z.number()),
            money: moneyCardsSchema(["held"]),
          }),
          listParams(query, HOLD_SORT_FIELDS, [
            ["status", query.status],
            ["merchant_id", query.merchantId],
            ["currency", query.currency],
            ["expired", query.expired ? "true" : undefined],
            ["from", range?.from],
            ["to", range?.to],
          ])
        )
      );
      return {
        ...data,
        items: data.items.map((row) => ({
          id: row.id,
          holdReference: row.hold_reference,
          merchantId: row.merchant_id,
          merchantName: row.merchant_name,
          currency: row.currency,
          amount: row.amount,
          status: row.status,
          createdAt: row.created_at,
          expiresAt: row.expires_at,
          expired: row.expired,
          closedAt: row.closed_at,
          payout: row.payout && {
            publicId: row.payout.public_id,
            clientReference: row.payout.client_reference,
            status: row.payout.status,
          },
        })),
        money: toMoneyCards(data.money),
      };
    },
  };
}

const api = () => withSessionApi(createFinanceApi);

/** Server-side reads for the finance pages. */
export const financeApi = {
  reconciliation: async (query: ReconciliationQuery) => (await api()).reconciliation(query),
  revenue: async (query: RevenueQuery) => (await api()).revenue(query),
  breaks: async (query: BreakQuery) => (await api()).breaks(query),
  health: async () => (await api()).health(),
  controls: async () => (await api()).controls(),
  accounts: async (query: AccountQuery) => (await api()).accounts(query),
  statement: async (query: StatementQuery) => (await api()).statement(query),
  entry: async (id: number) => (await api()).entry(id),
  balances: async (query: BalanceQuery) => (await api()).balances(query),
  holds: async (query: HoldQuery) => (await api()).holds(query),
};
