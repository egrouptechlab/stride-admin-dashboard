import "server-only";
import { configApi } from "@/features/collections/config/api";
import { configLookupApi, type ServiceRead } from "@/features/collections/service/api";
import type { PayoutLookupApi } from "./api";
import { PAID_BY, type ChargeQuery, type ChargeReport, type FilterOption } from "./model";

/** payout-service's page-size ceiling: the most a filter's options can list in one read. */
const MAX_OPTIONS = 100;

/**
 * One page of the payout charge report plus each payer's totals. The service totals whatever the
 * filters match, so each payer's totals come from its own one-row read with "Paid by" set to that
 * payer; a payer the filter leaves out is not read.
 */
export async function loadChargeReport(
  api: PayoutLookupApi,
  query: ChargeQuery
): Promise<ServiceRead<ChargeReport>> {
  const payers = PAID_BY.filter((payer) => !query.paidBy || query.paidBy === payer);
  const [report, ...perPayer] = await Promise.all([
    api.charges(query),
    ...payers.map((payer) => api.charges({ ...query, paidBy: payer, page: 1, size: 1 })),
  ]);
  if (!report.ok) return report;
  const byPayer: ChargeReport["byPayer"] = {};
  for (const payer of PAID_BY) {
    const index = payers.indexOf(payer);
    const read = index < 0 ? undefined : perPayer[index];
    byPayer[payer] = read === undefined ? undefined : read.ok ? read.data.totals : null;
  }
  return { ok: true, data: { ...report.data, byPayer } };
}

/** payout-service's merchants, by name, for the merchant filter; null when they can't be read. */
export async function loadPayoutMerchantOptions(): Promise<FilterOption[] | null> {
  const merchants = await (
    await configApi("payout")
  ).merchants({ search: "", merchantCode: "", identityStatus: "", page: 1 }, MAX_OPTIONS);
  return merchants.ok
    ? merchants.data.records.map((merchant) => ({
        id: merchant.id,
        label: merchant.merchantCode
          ? `${merchant.tradingName} · ${merchant.merchantCode}`
          : merchant.tradingName,
      }))
    : null;
}

/** payout-service's charge types, by name, for the charge type filter; null when unreadable. */
export async function loadPayoutChargeTypeOptions(): Promise<FilterOption[] | null> {
  const { chargeTypes } = await (await configLookupApi("payout")).configuration();
  return chargeTypes.ok
    ? chargeTypes.data.map((type) => ({
        id: type.id,
        label: type.name ? `${type.name} · ${type.code}` : type.code,
      }))
    : null;
}
