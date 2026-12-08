import "server-only";
import { z } from "zod";
import { createFinanceServiceClient } from "@/lib/api/finance-service";
import type { ApiClient } from "@/lib/api/client";
import { write, type RefundWrite } from "./refunds-api";

/*
 * finance-service's float routes: ops records float prefunded at a provider (`funding`) or moved
 * out of it (`withdrawal`). Each names the signed-in user as the journal's author. The provider
 * reference is Finance's idempotency key: sending it again returns the original journal.
 */

export type FloatMovement = "funding" | "withdrawal";

const PATHS = {
  funding: "/holds/float-funding",
  withdrawal: "/holds/float-withdrawal",
} as const;

const floatResultSchema = z.object({ journalEntryId: z.number() });

export type FloatResult = z.infer<typeof floatResultSchema>;

export type SettlementBody = {
  reference: string;
  collectionAccountId: number;
  amount: string;
  providerFee?: string;
  currency: string;
} & (
  | { destination: "BANK"; bankAccountRef: string }
  | { destination: "PAYOUT_FLOAT"; payoutAccountId: number }
);

export const floatClient = (): ApiClient => createFinanceServiceClient();

export function recordFloatMovement(
  client: ApiClient,
  actorId: number,
  movement: FloatMovement,
  body: { reference: string; payoutAccountId: number; amount: string; currency: string }
): Promise<RefundWrite<FloatResult>> {
  const path = PATHS[movement];
  return write(client, path, path, actorId, body, floatResultSchema, "float");
}

/** Money moved out of a collection provider's paybill, to a bank account or a payout float. */
export function recordSettlement(
  client: ApiClient,
  actorId: number,
  body: SettlementBody
): Promise<RefundWrite<FloatResult>> {
  const path = "/holds/collection-settlement";
  return write(client, path, path, actorId, body, floatResultSchema, "float");
}
