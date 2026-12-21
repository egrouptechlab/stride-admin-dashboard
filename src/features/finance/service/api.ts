import "server-only";
import type { z } from "zod";
import type { ApiClient } from "@/lib/api/client";
import { withFinanceServiceApi } from "@/lib/api/finance-service";
import type { ApiRouteTemplate } from "@/lib/api/transport";
import { envelope, read, type ServiceRead } from "@/features/collections/service/api";
import {
  accountsParams,
  balancesParams,
  entriesParams,
  findingsParams,
  holdsParams,
  periodParams,
  statementParams,
  sumEntriesByCurrency,
  walletPaymentsParams,
  walletSummaryParams,
  MAX_PAGE_SIZE,
  type AccountsQuery,
  type BalancesQuery,
  type DayRange,
  type EntriesQuery,
  type EntryRow,
  type EntryTotals,
  type EntryTotalsQuery,
  type FindingsQuery,
  type HoldsQuery,
  type ReportPage,
  type StatementQuery,
  type WalletPaymentsQuery,
  type WalletSummaryQuery,
} from "./model";
import {
  accountPageSchema,
  controlsSchema,
  dashboardSchema,
  entryDetailSchema,
  entryPageSchema,
  findingPageSchema,
  floatSchema,
  healthSchema,
  holdsSchema,
  merchantBalancesSchema,
  revenueSchema,
  statementSchema,
  walletPaymentsSchema,
  walletSummarySchema,
} from "./schemas";

export type { ServiceRead };

/*
 * finance-service's back-office reports (`GET /reports/**`), read live with the dashboard key
 * (lib/api/finance-service.ts). Every call returns its data or what the service answered (HTTP
 * status, words and body), so one failing report never hides the others on a page.
 */
export function createFinanceReportsApi(client: ApiClient, token: string) {
  const get = <T>(
    routeTemplate: ApiRouteTemplate,
    path: string,
    schema: z.ZodType<T>,
    query?: Record<string, string>
  ): Promise<ServiceRead<T>> =>
    read(`GET ${routeTemplate}`, async () => {
      const body = await client.request(
        { method: "GET", path, routeTemplate, token, query },
        envelope(schema)
      );
      return body.payload as T;
    });

  return {
    /** The period's revenue against the previous one, and what waits for finance now. */
    dashboard: (range: DayRange) =>
      get("/reports/dashboard", "/reports/dashboard", dashboardSchema, periodParams(range)),

    /** What the fee accounts earned less what providers charged, per currency and charge type. */
    revenue: (range: DayRange) =>
      get("/reports/revenue", "/reports/revenue", revenueSchema, periodParams(range)),

    accounts: (query: AccountsQuery) =>
      get("/reports/accounts", "/reports/accounts", accountPageSchema, accountsParams(query)),

    /** An account's lines for the period, with the balances before and at its end. */
    statement: (query: StatementQuery) =>
      get(
        "/reports/accounts/:accountId/statement",
        `/reports/accounts/${query.accountId}/statement`,
        statementSchema,
        statementParams(query)
      ),

    entries: (query: EntriesQuery) =>
      get("/reports/entries", "/reports/entries", entryPageSchema, entriesParams(query)),

    /** Collection and payout amounts, by currency, across every entry the filters match. */
    entryTotals: (query: EntryTotalsQuery) =>
      read("GET /reports/entries (totals)", async () => {
        const rows: EntryRow[] = [];
        let page = 1;
        let totalPages = 1;
        do {
          const body = await client.request(
            {
              method: "GET",
              path: "/reports/entries",
              routeTemplate: "/reports/entries",
              token,
              query: entriesParams({ ...query, page, pageSize: MAX_PAGE_SIZE }),
            },
            envelope(entryPageSchema)
          );
          const result = body.payload as ReportPage<EntryRow>;
          rows.push(...result.records);
          totalPages = result.totalPages;
          page += 1;
        } while (page <= totalPages);
        return {
          collections: sumEntriesByCurrency(rows, "COLLECTION"),
          payouts: sumEntriesByCurrency(rows, "PAYOUT"),
        } satisfies EntryTotals;
      }),

    entry: (journalEntryId: number) =>
      get(
        "/reports/entries/:journalEntryId",
        `/reports/entries/${journalEntryId}`,
        entryDetailSchema
      ),

    holds: (query: HoldsQuery) =>
      get("/reports/holds", "/reports/holds", holdsSchema, holdsParams(query)),

    merchantBalances: (query: BalancesQuery) =>
      get(
        "/reports/merchant-balances",
        "/reports/merchant-balances",
        merchantBalancesSchema,
        balancesParams(query)
      ),

    float: () => get("/reports/float", "/reports/float", floatSchema),

    findings: (query: FindingsQuery) =>
      get(
        "/reports/reconcile-findings",
        "/reports/reconcile-findings",
        findingPageSchema,
        findingsParams(query)
      ),

    /** Department wallets: each budget now and its movements in the period, totalled by currency. */
    walletSummary: (query: WalletSummaryQuery) =>
      get(
        "/reports/wallets/summary",
        "/reports/wallets/summary",
        walletSummarySchema,
        walletSummaryParams(query)
      ),

    /** Wallet payments proposed in the period, totalled by currency and status. */
    walletPayments: (query: WalletPaymentsQuery) =>
      get(
        "/reports/wallets/payments",
        "/reports/wallets/payments",
        walletPaymentsSchema,
        walletPaymentsParams(query)
      ),

    controls: () => get("/reports/controls", "/reports/controls", controlsSchema),

    health: () => get("/reports/health", "/reports/health", healthSchema),
  };
}

export type FinanceReportsApi = ReturnType<typeof createFinanceReportsApi>;

/** The reports bound to the signed-in user's request. */
export const financeReportsApi = () => withFinanceServiceApi(createFinanceReportsApi);
