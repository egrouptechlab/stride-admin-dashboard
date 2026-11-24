import "server-only";
import { z } from "zod";
import type { ApiClient } from "@/lib/api/client";
import { createEnvelopeSchema, createPaginatedSchema } from "@/lib/api/contracts";
import { withSessionApi } from "@/lib/api/session-api";
import { eatDayToUtcRange } from "@/lib/time";
import type {
  Adjustment,
  AdjustmentBody,
  AdjustmentPage,
  AdjustmentQuery,
  AdjustmentRow,
  EntryQuery,
  EntryRow,
} from "./adjustments";
import { entry, toEntry } from "./api";
import type { LedgerEntry, Page } from "./model";
import { DEFAULT_PAGE_SIZE } from "@/lib/api/list";

// FIN-06 (contract → Adjustments and reversals). Every reply is parsed here: an amount with cents
// or a float is refused before it reaches a screen.

const money = z.string().regex(/^\d+$/);
const balance = z.string().regex(/^-?\d+$/);
const staff = z.object({ id: z.number(), name: z.string() });

const adjustmentRow = z.object({
  id: z.number(),
  status: z.string(),
  currency: z.string(),
  total_amount: money,
  description: z.string(),
  source_reference: z.string(),
  requested_by: staff,
  created_at: z.string(),
  decided_by: staff.nullable(),
  decided_at: z.string().nullable(),
  decision_reason: z.string().nullable(),
  ledger_entry_id: z.number().nullable(),
  updated_at: z.string(),
});
const listRow = adjustmentRow.extend({ line_count: z.number().int() });
const adjustment = adjustmentRow.extend({
  lines: z.array(
    z.object({
      account: z.object({
        id: z.number(),
        name: z.string(),
        account_type: z.string(),
        balance,
        status: z.string(),
      }),
      debit: money,
      credit: money,
    })
  ),
  can_decide: z.boolean(),
  cannot_decide_reason: z.string().nullable(),
});
const entryRow = z.object({
  id: z.number(),
  entry_type: z.string(),
  currency: z.string(),
  total_amount: money,
  description: z.string(),
  source_reference: z.string(),
  reverses_entry_id: z.number().nullable(),
  created_by: z.object({
    kind: z.enum(["SERVICE", "STAFF"]),
    id: z.number().optional(),
    name: z.string(),
  }),
  created_at: z.string(),
});

const toRow = (row: z.infer<typeof adjustmentRow>): Omit<AdjustmentRow, "lineCount"> => ({
  id: row.id,
  status: row.status,
  currency: row.currency,
  totalAmount: row.total_amount,
  description: row.description,
  sourceReference: row.source_reference,
  requestedBy: row.requested_by,
  createdAt: row.created_at,
  decidedBy: row.decided_by,
  decidedAt: row.decided_at,
  decisionReason: row.decision_reason,
  ledgerEntryId: row.ledger_entry_id,
  updatedAt: row.updated_at,
});
const toAdjustment = (row: z.infer<typeof adjustment>): Adjustment => ({
  ...toRow(row),
  lines: row.lines.map((line) => ({
    account: {
      id: line.account.id,
      name: line.account.name,
      accountType: line.account.account_type,
      balance: line.account.balance,
      status: line.account.status,
    },
    debit: line.debit,
    credit: line.credit,
  })),
  canDecide: row.can_decide,
  cannotDecideReason: row.cannot_decide_reason,
});

/** A write's reply with the record it returned, parsed only when it succeeded. */
const writeReply = createEnvelopeSchema(z.unknown());

const range = (query: { fromDay?: string; toDay?: string }) =>
  query.fromDay || query.toDay
    ? eatDayToUtcRange(query.fromDay ?? query.toDay!, query.toDay ?? query.fromDay)
    : undefined;

export function createAdjustmentsApi(client: ApiClient, token: string) {
  async function get<T extends z.ZodType>(
    path: string,
    routeTemplate: "/ledger/adjustments" | "/ledger/adjustments/:id" | "/ledger/entries",
    schema: T,
    query?: Record<string, string | number>
  ): Promise<z.infer<T> | null> {
    const reply = await client.request(
      { method: "GET", path, routeTemplate, token, query },
      createEnvelopeSchema(z.unknown())
    );
    if (reply.resultCode === 404) return null;
    if (!reply.success || reply.data === null) throw new Error(reply.message);
    return schema.parse(reply.data);
  }

  return {
    async adjustments(query: AdjustmentQuery): Promise<AdjustmentPage> {
      const period = range(query);
      const data = await get(
        "/ledger/adjustments",
        "/ledger/adjustments",
        createPaginatedSchema(listRow).extend({ totals: z.record(z.string(), z.number()) }),
        {
          page: query.page ?? 1,
          pageSize: query.pageSize ?? DEFAULT_PAGE_SIZE,
          status: query.status ?? "PENDING_APPROVAL",
          ...(period ?? {}),
        }
      );
      if (!data) throw new Error("Not found");
      return {
        ...data,
        items: data.items.map((row) => ({ ...toRow(row), lineCount: row.line_count })),
      };
    },
    async adjustment(id: number): Promise<Adjustment | null> {
      const data = await get(`/ledger/adjustments/${id}`, "/ledger/adjustments/:id", adjustment);
      return data && toAdjustment(data);
    },
    async reversals(query: EntryQuery): Promise<Page<EntryRow>> {
      const period = range(query);
      const data = await get(
        "/ledger/entries",
        "/ledger/entries",
        createPaginatedSchema(entryRow),
        {
          entry_type: "REVERSAL",
          page: query.page ?? 1,
          pageSize: query.pageSize ?? DEFAULT_PAGE_SIZE,
          ...(period ?? {}),
        }
      );
      if (!data) throw new Error("Not found");
      return {
        ...data,
        items: data.items.map((row) => ({
          id: row.id,
          entryType: row.entry_type,
          currency: row.currency,
          totalAmount: row.total_amount,
          description: row.description,
          sourceReference: row.source_reference,
          reversesEntryId: row.reverses_entry_id,
          createdBy: row.created_by,
          createdAt: row.created_at,
        })),
      };
    },
    /** Saves the adjustment waiting for a second person; nothing is posted yet. */
    prepare(body: AdjustmentBody, idempotencyKey: string) {
      return client.request(
        {
          method: "POST",
          path: "/ledger/adjustments",
          routeTemplate: "/ledger/adjustments",
          token,
          body,
          idempotencyKey,
        },
        writeReply
      );
    },
    /** APPROVED posts the entry; REJECTED needs a reason. */
    decide(
      id: number,
      body: { decision: "APPROVED" | "REJECTED"; reason?: string; updated_at: string },
      idempotencyKey: string
    ) {
      return client.request(
        {
          method: "POST",
          path: `/ledger/adjustments/${id}/decision`,
          routeTemplate: "/ledger/adjustments/:id/decision",
          token,
          body,
          idempotencyKey,
        },
        writeReply
      );
    },
    /** Posts the entry's mirror image; the reply is the reversal entry. */
    async reverse(id: number, reason: string, idempotencyKey: string) {
      const reply = await client.request(
        {
          method: "POST",
          path: `/ledger/entries/${id}/reversal`,
          routeTemplate: "/ledger/entries/:id/reversal",
          token,
          body: { reason },
          idempotencyKey,
        },
        writeReply
      );
      const reversal: LedgerEntry | null = reply.success ? toEntry(entry.parse(reply.data)) : null;
      return { reply, reversal };
    },
  };
}

const api = () => withSessionApi(createAdjustmentsApi);

/** Server-side reads for the adjustment pages. */
export const adjustmentsApi = {
  adjustments: async (query: AdjustmentQuery) => (await api()).adjustments(query),
  adjustment: async (id: number) => (await api()).adjustment(id),
  reversals: async (query: EntryQuery) => (await api()).reversals(query),
};
