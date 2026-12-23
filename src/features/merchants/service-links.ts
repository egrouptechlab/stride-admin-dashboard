import type {
  ConfigMerchant,
  MerchantPage,
  MerchantQuery,
} from "@/features/collections/config/model";
import type { ServiceRead } from "@/features/collections/service/api";
import type { DeliveryTarget } from "@/features/reference/model";

export type LinkedService = "collection" | "payout";

/** One on-demand resync's outcome per service (identity MerchantSyncService), for that visit only. */
export interface MerchantSyncResult {
  organisationId: number;
  results: Partial<Record<DeliveryTarget, string>>;
}

/**
 * Where an identity merchant stands in a service that copies it: found (with the service's own
 * merchant id and status), not there yet, or the service couldn't say. Identity owns the merchant;
 * Collection and Payout own its setup (ONB-07/08) on their own merchant screens.
 */
export type ServiceLink =
  | {
      service: LinkedService;
      state: "linked";
      merchantId: number;
      merchantCode: string | null;
      identityStatus: string;
    }
  | { service: LinkedService; state: "missing" }
  | { service: LinkedService; state: "unavailable"; message: string };

/** The page size the services allow at most. */
const SEARCH_SIZE = 100;

/**
 * Finds the service's copy of an identity merchant. The services filter by trading name only, so
 * this searches by name and matches the organisation id, which is the only reliable link.
 */
export async function findServiceLink(
  service: LinkedService,
  organisationId: number,
  tradingName: string,
  merchants: (query: MerchantQuery, size: number) => Promise<ServiceRead<MerchantPage>>
): Promise<ServiceLink> {
  const read = await merchants(
    { search: tradingName, merchantCode: "", identityStatus: "", page: 1 },
    SEARCH_SIZE
  );
  if (!read.ok) return { service, state: "unavailable", message: read.error.message };
  const match: ConfigMerchant | undefined = read.data.records.find(
    (merchant) => merchant.organisationId === organisationId && !merchant.deleted
  );
  if (!match) return { service, state: "missing" };
  return {
    service,
    state: "linked",
    merchantId: match.id,
    merchantCode: match.merchantCode,
    identityStatus: match.identityStatus,
  };
}
