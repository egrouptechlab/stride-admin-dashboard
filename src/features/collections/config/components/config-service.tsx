"use client";
import { createContext, useContext, type ReactNode } from "react";
import {
  CONFIG_BASE,
  feeBandsHref,
  feePlanHref,
  merchantHref,
  merchantListHref,
  SERVICE_LABEL,
  type ConfigService,
  type MerchantQuery,
} from "../model";
import { readPayoutTime, showPayoutTime } from "@/features/payouts/service/model";
import { readServiceTime } from "../../service/model";
import { showTime } from "../../service/components/parts";

const ConfigServiceContext = createContext<ConfigService>("collection");

/**
 * Which service the configuration screens inside talk to: collection-service (the default) or
 * payout-service. Their links stay under that service's section and their saves go to it.
 */
export function ConfigServiceProvider({
  service,
  children,
}: {
  service: ConfigService;
  children: ReactNode;
}) {
  return <ConfigServiceContext.Provider value={service}>{children}</ConfigServiceContext.Provider>;
}

/** The current service, its section's links, and the tag every save sends with its input. */
export function useConfigService() {
  const service = useContext(ConfigServiceContext);
  return {
    service,
    label: SERVICE_LABEL[service],
    base: CONFIG_BASE[service],
    payout: service === "payout",
    /** Spread into an action's input so the save reaches the right service. */
    tag: { service },
    feePlanHref: (id: number) => feePlanHref(id, service),
    merchantHref: (id: number) => merchantHref(id, service),
    merchantListHref: (query: Partial<MerchantQuery>) => merchantListHref(query, service),
    feeBandsHref: (code?: string) => feeBandsHref(code, service),
    /**
     * A zoneless service time on screen in EAT: collection-service writes UTC, payout-service
     * Nairobi time (its TimeConfig).
     */
    showTime: (value: string | null | undefined) =>
      service === "payout" ? showPayoutTime(value) : showTime(value ?? null),
    /** The same time as a UTC instant, for sorting. */
    readTime: (value: string | null | undefined) =>
      service === "payout" ? readPayoutTime(value) : readServiceTime(value),
  };
}
