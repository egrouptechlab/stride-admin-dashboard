import "server-only";
import { z } from "zod";
import type { ApiClient } from "@/lib/api/client";
import { createEnvelopeSchema } from "@/lib/api/contracts";
import type { ReferenceKind } from "./model";

const outcomes = z
  .record(z.string(), z.string())
  .nullish()
  .transform((value) => value ?? {});
const deliveryReply = createEnvelopeSchema(
  z.union([
    z.object({
      kind: z.enum(["COUNTRY", "CURRENCY"]),
      code: z.string(),
      currency: outcomes,
      country: outcomes,
    }),
    z.null(),
  ])
);
export type DeliveryReply = z.infer<typeof deliveryReply>;

/** identity-service's reference delivery (`POST /identity/reference/{kind}/{code}/deliver`). */
export function createReferenceApi(client: ApiClient, token: string) {
  return {
    deliver: (kind: ReferenceKind, code: string, idempotencyKey: string) =>
      client.request(
        {
          method: "POST",
          path: `/reference/${kind}/${encodeURIComponent(code)}/deliver`,
          routeTemplate:
            kind === "countries"
              ? "/reference/countries/:code/deliver"
              : "/reference/currencies/:code/deliver",
          token,
          idempotencyKey,
        },
        deliveryReply
      ),
  };
}
