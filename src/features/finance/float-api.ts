import "server-only";
import { z } from "zod";
import type { ApiClient } from "@/lib/api/client";
import { createEnvelopeSchema } from "@/lib/api/contracts";
import { withSessionApi } from "@/lib/api/session-api";
import type { FloatPosition, Sweep } from "./float";

// FIN-07 (contract → Float funding and sweeps). Every reply is parsed here: an amount with cents
// or a float is refused before it reaches a screen, and only masked identifiers get through.

const money = z.string().regex(/^\d+$/);
const balance = z.string().regex(/^-?\d+$/);
const staff = z.object({ id: z.number(), name: z.string() });
const paybill = z.object({ id: z.number(), shortcode: z.string(), name: z.string() });

const sweep = z.object({
  id: z.number(),
  status: z.string(),
  currency: z.string(),
  amount: money,
  landed_amount: money.nullable(),
  shortfall: money.nullable(),
  reference: z.string(),
  description: z.string(),
  paybill,
  float_account: z.object({ id: z.number(), name: z.string() }).nullable(),
  start_entry_id: z.number(),
  completion_entry_id: z.number().nullable(),
  started_by: staff,
  started_at: z.string(),
  completed_by: staff.nullable(),
  completed_at: z.string().nullable(),
});
const position = z.object({
  float_accounts: z.array(
    z.object({
      ledger_account_id: z.number(),
      funding_account: z.object({
        id: z.number(),
        name: z.string(),
        identifier_masked: z.string(),
      }),
      currency: z.string(),
      balance,
      status: z.string(),
    })
  ),
  clearing_accounts: z.array(
    z.object({
      ledger_account_id: z.number(),
      paybill,
      currency: z.string(),
      balance,
      status: z.string(),
    })
  ),
  in_transit: z.array(
    z.object({
      ledger_account_id: z.number(),
      currency: z.string(),
      balance,
      open_amount: money,
      oldest_open_since: z.string().nullable(),
      left_over: balance,
      left_over_since: z.string().nullable(),
    })
  ),
  open_sweeps: z.array(sweep),
});

const toSweep = (row: z.infer<typeof sweep>): Sweep => ({
  id: row.id,
  status: row.status,
  currency: row.currency,
  amount: row.amount,
  landedAmount: row.landed_amount,
  shortfall: row.shortfall,
  reference: row.reference,
  description: row.description,
  paybill: row.paybill,
  floatAccount: row.float_account,
  startEntryId: row.start_entry_id,
  completionEntryId: row.completion_entry_id,
  startedBy: row.started_by,
  startedAt: row.started_at,
  completedBy: row.completed_by,
  completedAt: row.completed_at,
});

/** A write's reply; the record it returns is read only for its id. */
const writeReply = createEnvelopeSchema(z.unknown());

export function createFloatApi(client: ApiClient, token: string) {
  const post = (
    path: string,
    routeTemplate:
      "/ledger/float/fundings" | "/ledger/float/sweeps" | "/ledger/float/sweeps/:id/completion",
    body: Record<string, unknown>,
    idempotencyKey: string
  ) =>
    client.request(
      { method: "POST", path, routeTemplate, token, body, idempotencyKey },
      writeReply
    );

  return {
    async position(): Promise<FloatPosition> {
      const reply = await client.request(
        { method: "GET", path: "/ledger/float", routeTemplate: "/ledger/float", token },
        createEnvelopeSchema(z.unknown())
      );
      if (!reply.success || reply.data === null) throw new Error(reply.message);
      const data = position.parse(reply.data);
      return {
        floatAccounts: data.float_accounts.map((row) => ({
          ledgerAccountId: row.ledger_account_id,
          fundingAccount: {
            id: row.funding_account.id,
            name: row.funding_account.name,
            identifierMasked: row.funding_account.identifier_masked,
          },
          currency: row.currency,
          balance: row.balance,
          status: row.status,
        })),
        clearingAccounts: data.clearing_accounts.map((row) => ({
          ledgerAccountId: row.ledger_account_id,
          paybill: row.paybill,
          currency: row.currency,
          balance: row.balance,
          status: row.status,
        })),
        inTransit: data.in_transit.map((row) => ({
          ledgerAccountId: row.ledger_account_id,
          currency: row.currency,
          balance: row.balance,
          openAmount: row.open_amount,
          oldestOpenSince: row.oldest_open_since,
          leftOver: row.left_over,
          leftOverSince: row.left_over_since,
        })),
        openSweeps: data.open_sweeps.map(toSweep),
      };
    },
    /** Posts FLOAT_FUNDING; the reply is the entry (its `id` opens it). */
    fund(
      body: { float_account_id: number; amount: string; reference: string; description: string },
      idempotencyKey: string
    ) {
      return post("/ledger/float/fundings", "/ledger/float/fundings", body, idempotencyKey);
    },
    /** Starts a sweep from a paybill's clearing; the reply is the sweep. */
    startSweep(
      body: { clearing_account_id: number; amount: string; reference: string; description: string },
      idempotencyKey: string
    ) {
      return post("/ledger/float/sweeps", "/ledger/float/sweeps", body, idempotencyKey);
    },
    /** Completes a sweep with what arrived; the reply is the sweep. */
    completeSweep(
      id: number,
      body: { float_account_id: number; amount: string; description: string },
      idempotencyKey: string
    ) {
      return post(
        `/ledger/float/sweeps/${id}/completion`,
        "/ledger/float/sweeps/:id/completion",
        body,
        idempotencyKey
      );
    },
  };
}

/** Server-side read for the float page. */
export const floatApi = {
  position: async () => (await withSessionApi(createFloatApi)).position(),
};
