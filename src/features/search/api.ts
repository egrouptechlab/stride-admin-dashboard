import "server-only";
import { z } from "zod";
import type { ApiClient } from "@/lib/api/client";
import { createEnvelopeSchema } from "@/lib/api/contracts";
import { RESULT_PAGES, type ResultKind, type SearchResultView } from "./model";

const resultSchema = z.object({
  kind: z.string(),
  id: z.string(),
  title: z.string(),
  subtitle: z.string(),
  status: z.string().nullable(),
  amount: z.string().nullable(),
  currency: z.string().nullable(),
  occurred_at: z.string().nullable(),
});
const searchSchema = createEnvelopeSchema(
  z.union([z.object({ detected: z.array(z.string()), results: z.array(resultSchema) }), z.null()])
);

/** Typed client for `POST /search` (contract → Search). */
export function createSearchApi(client: ApiClient, token: string) {
  return {
    /** The query goes in the body, never the URL: it may be a phone number (spec rule 11). */
    async search(query: string) {
      const reply = await client.request(
        { method: "POST", path: "/search", routeTemplate: "/search", token, body: { query } },
        searchSchema
      );
      return {
        ...reply,
        results: (reply.data?.results ?? []).map<SearchResultView>((row) => ({
          kind: row.kind,
          id: row.id,
          title: row.title,
          subtitle: row.subtitle,
          status: row.status,
          amount: row.amount,
          currency: row.currency,
          occurredAt: row.occurred_at,
          href: RESULT_PAGES[row.kind as ResultKind]?.(row.id),
        })),
      };
    },
  };
}
