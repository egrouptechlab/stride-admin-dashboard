import { PERMISSIONS as P } from "../../auth/catalog";
import { hasPermission } from "../../auth/grants";
import { type MockContext } from "../context";
import {
  envelope,
  idempotent,
  invalid,
  isCurrentVersion,
  nowIso,
  refused,
  writeAudit,
} from "../core";
import { type ApiEnvelope } from "@/types/api";
import type { CollectionAccount, MockStore, PaymentProviderRow } from "@/types/db";

// `/collections/providers` and the status routes (contract → Providers and paybills, COL-06).
// Credentials, endpoints and limits are configuration and never appear here.

export function handleProviders(ctx: MockContext): ApiEnvelope<unknown> | undefined {
  const { parts, request, store, grants, userId } = ctx;
  if (parts[0] !== "collections") return undefined;
  const providers = parts[1] === "providers";
  const paybillStatus = parts[1] === "paybills" && parts[3] === "status";
  if (!providers && !paybillStatus) return undefined;
  if (!hasPermission(grants, P.collectionView)) return envelope(403);

  if (providers && parts.length === 2) {
    if (request.method !== "GET") return envelope(422);
    return envelope(
      200,
      store.payment_provider.map((provider) => providerView(store, provider))
    );
  }
  if (request.method !== "POST" || parts.length !== 4 || parts[3] !== "status")
    return envelope(404);
  if (!hasPermission(grants, P.providerManage)) return envelope(403);
  const target: PaymentProviderRow | CollectionAccount | undefined = providers
    ? store.payment_provider.find((row) => row.id === Number(parts[2]))
    : store.collection_account.find((row) => row.id === Number(parts[2]));
  if (!target) return envelope(404);
  const body = (request.body ?? {}) as { status?: unknown; reason?: unknown; updated_at?: unknown };

  return idempotent(store, userId, request.idempotencyKey, { path: request.path, body }, () => {
    if (body.status !== "ACTIVE" && body.status !== "DISABLED")
      return invalid([{ field: "status", message: "Choose ACTIVE or DISABLED" }]);
    const reason = typeof body.reason === "string" ? body.reason.trim() : "";
    if (reason.length < 3 || reason.length > 255)
      return invalid([{ field: "reason", message: "Use 3 to 255 characters" }]);
    if (!isCurrentVersion(body.updated_at, target.updated_at))
      return envelope(409, null, "Changed by someone else", { errorCode: "STALE_VERSION" });
    if (target.status === body.status)
      return refused(
        422,
        "NO_CHANGE",
        `Already ${body.status === "ACTIVE" ? "active" : "disabled"}`
      );
    const before = { status: target.status, status_description: target.status_description };
    Object.assign(target, {
      status: body.status,
      status_description: reason,
      updated_at: nowIso(),
    });
    writeAudit(store, {
      user_account_id: userId,
      action: providers ? "PROVIDER_STATUS_CHANGED" : "PAYBILL_STATUS_CHANGED",
      entity_type: providers ? "payment_provider" : "collection_account",
      entity_id: target.id,
      old_values: before,
      new_values: { status: target.status, status_description: target.status_description },
    });
    return envelope(200, null, body.status === "ACTIVE" ? "Re-enabled" : "Disabled");
  });
}

function providerView(store: MockStore, provider: PaymentProviderRow) {
  return {
    id: provider.id,
    code: provider.code,
    name: provider.name,
    provider_type: provider.provider_type,
    country_code: provider.country_code,
    status: provider.status,
    status_description: provider.status_description,
    updated_at: provider.updated_at,
    paybills: store.collection_account
      .filter((account) => account.provider_code === provider.code)
      .map((account) => ({
        id: account.id,
        account_type: account.account_type,
        shortcode: account.shortcode,
        name: account.name,
        currency: account.currency,
        status: account.status,
        status_description: account.status_description,
        linked_merchants: new Set(
          store.merchant_collection_account
            .filter(
              (link) =>
                link.collection_account_id === account.id &&
                link.status === "ACTIVE" &&
                !link.is_deleted
            )
            .map((link) => link.organisation_id)
        ).size,
        reference_code_length: account.reference_code_length,
        updated_at: account.updated_at,
      })),
  };
}
