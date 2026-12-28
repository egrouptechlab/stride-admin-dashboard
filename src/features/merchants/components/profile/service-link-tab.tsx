import Link from "next/link";
import { ArrowUpRight, CircleAlert, Clock } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { IDENTITY_STATUS_LOOKS } from "@/features/collections/config/model";
import { statusLook } from "@/lib/status";
import type { MerchantProfile } from "../../model";
import type { ServiceLink } from "../../service-links";
import { SetupCard, SettingRow } from "./setup-parts";

const SERVICE = {
  collection: {
    name: "Collection",
    owner: "collection-service",
    href: (id: number) => `/collections/merchants/${id}`,
    setup: "Merchant code, services, charges, paybills and webhooks",
  },
  payout: {
    name: "Payout",
    owner: "payout-service",
    href: (id: number) => `/payouts/merchants/${id}`,
    setup: "Merchant code, payout services, charges and webhooks",
  },
} as const;

/**
 * A service's setup for an identity merchant (ONB-07/08). Collection and Payout own the setup, so
 * this shows where the merchant stands there and opens the service's own merchant screen. It never
 * claims a merchant the service hasn't got (rule 4).
 */
export function ServiceLinkTab({
  profile,
  link,
  canOpen,
  canResync,
}: {
  profile: MerchantProfile;
  /** null when the viewer may not read this service. */
  link: ServiceLink | null;
  /** Whether the viewer may open the service's merchant screen. */
  canOpen: boolean;
  /** backoffice.merchant.sync: whether the Resync button above is there to point at. */
  canResync: boolean;
}) {
  if (!link)
    return (
      <Notice icon="alert" title="Not available to you">
        You don&apos;t have access to this service&apos;s setup. Ask an administrator if you need
        it.
      </Notice>
    );
  const service = SERVICE[link.service];
  if (link.state === "unavailable")
    return (
      <Notice icon="alert" title={`${service.owner} couldn't be reached`}>
        {link.message} Refresh the page to try again.
      </Notice>
    );
  if (link.state === "missing")
    return (
      <Notice icon="wait" title={`Not in ${service.owner} yet`}>
        {profile.status === "PENDING" ? (
          <>
            {profile.tradingName} hasn&apos;t been copied to {service.owner} yet: Identity only
            sends a merchant once its KYB is approved. Resync won&apos;t help until then.
          </>
        ) : canResync ? (
          <>
            {profile.tradingName} hasn&apos;t been copied to {service.owner} yet. Identity sends new
            and updated merchants automatically; if this doesn&apos;t change after a moment, try
            Resync above, or ask the platform team if it still doesn&apos;t.
          </>
        ) : (
          <>
            {profile.tradingName} hasn&apos;t been copied to {service.owner} yet, so its{" "}
            {service.name.toLowerCase()} setup can&apos;t start. Ask the platform team to provision
            it.
          </>
        )}
      </Notice>
    );
  const status = statusLook(IDENTITY_STATUS_LOOKS, link.identityStatus);
  return (
    <SetupCard
      title={`${service.name} setup`}
      description={`${service.setup} are managed in ${service.owner}.`}
      actions={
        canOpen ? (
          <Link href={service.href(link.merchantId)} className={buttonVariants({ size: "sm" })}>
            Open {service.name.toLowerCase()} setup
            <ArrowUpRight aria-hidden="true" />
          </Link>
        ) : undefined
      }
    >
      <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
        <SettingRow label="Merchant code">
          {link.merchantCode ?? <span className="text-psp-muted">Not set</span>}
        </SettingRow>
        <SettingRow label={`Status in ${service.owner}`}>
          <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
        </SettingRow>
      </dl>
    </SetupCard>
  );
}

function Notice({
  icon,
  title,
  children,
}: {
  icon: "alert" | "wait";
  title: string;
  children: React.ReactNode;
}) {
  const Icon = icon === "wait" ? Clock : CircleAlert;
  return (
    <div className="flex items-start gap-3 rounded-xl border border-psp-line bg-psp-surface px-4 py-4 text-body text-psp-body">
      <Icon size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-psp-faint" />
      <div className="flex flex-col gap-1">
        <p className="font-semibold text-psp-ink">{title}</p>
        <p>{children}</p>
      </div>
    </div>
  );
}
