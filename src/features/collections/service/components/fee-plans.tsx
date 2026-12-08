"use client";
import { InfoNote } from "@/components/ui/info-note";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  BadgePercent,
  CircleAlert,
  CircleCheck,
  CirclePause,
  Coins,
  Layers,
  Rows3,
} from "lucide-react";
import { PeriodStatement } from "@/components/dashboard/period-statement";
import type { DataColumn } from "@/components/data-table/data-table";
import { RowActions } from "@/components/data-table/row-actions";
import { textSortValue } from "@/components/data-table/sorting";
import { FormBanner } from "@/components/ui/form-banner";
import { statusLook } from "@/lib/status";
import { BAND_ROW_LEGEND, dateColumns, singleBandColumns } from "../../config/components/columns";
import { sortBands } from "../../config/model";
import { BandsPanel, EditFeePlan, NewFeePlan } from "../../config/components/fee-plan-editing";
import type { PlanBands } from "../../config/components/fee-bands";
import { Status } from "../../config/components/form-kit";
import { LocalList, optionsOf } from "../../config/components/list-kit";
import { showTime } from "./parts";
import {
  FEE_PLAN_STATUS_LOOKS,
  formatCount,
  type Currency,
  type FeePlan,
  type FeePlanTier,
} from "../model";
import { useConfigService } from "../../config/components/config-service";

const currencyOf = (plan: FeePlan) =>
  plan.currencyCode ?? (plan.currencyId === null ? "—" : `Currency ${plan.currencyId}`);

/** One row of the fee plans table: a plan and one of its bands, or the plan alone without any. */
interface PlanRow {
  key: string;
  plan: FeePlan;
  tier: FeePlanTier | null;
  /** The band's place among the plan's bands, lowest amounts first; 0 without a band. */
  band: number;
  of: number;
  state: "band" | "none" | "failed" | "unread";
}

/**
 * Every fee plan the service holds (`GET /config/fee-plans`), one row per band so each cell holds
 * one value; a plan with no bands keeps one row that says so.
 */
export function FeePlanList({
  plans,
  bands,
  currencies: currencyChoices,
  canManage,
}: {
  plans: FeePlan[];
  bands: PlanBands[];
  /** For the create dialog's currency choice. */
  currencies: Currency[];
  canManage: boolean;
}) {
  const config = useConfigService();
  const [notice, setNotice] = useState("");
  const count = (status: string) => plans.filter((plan) => plan.status === status).length;
  const bandsOf = new Map(bands.map((item) => [item.feePlanId, item.bands]));
  const unpriced = plans.filter((plan) => {
    const read = bandsOf.get(plan.id);
    return read?.ok && read.data.length === 0;
  });
  const paused = count("INACTIVE") + count("SUSPENDED");
  const currencies = new Set(plans.map(currencyOf).filter((code) => code !== "—"));
  const router = useRouter();
  // One row per band, so every cell holds one value; a plan without bands still gets its row.
  const rows: PlanRow[] = plans.flatMap((plan): PlanRow[] => {
    const read = bandsOf.get(plan.id);
    if (!read) return [{ key: `${plan.id}`, plan, tier: null, band: 0, of: 0, state: "unread" }];
    if (!read.ok) return [{ key: `${plan.id}`, plan, tier: null, band: 0, of: 0, state: "failed" }];
    if (read.data.length === 0)
      return [{ key: `${plan.id}`, plan, tier: null, band: 0, of: 0, state: "none" }];
    const sorted = sortBands(read.data);
    return sorted.map((tier, index) => ({
      key: `${plan.id}-${tier.id}`,
      plan,
      tier,
      band: index + 1,
      of: sorted.length,
      state: "band" as const,
    }));
  });
  const columns: DataColumn<PlanRow>[] = [
    {
      id: "code",
      header: "Fee plan",
      pinned: true,
      cell: ({ plan }) => (
        <span className="flex min-w-0 flex-col">
          <span className="font-mono text-note font-semibold text-psp-ink">{plan.code}</span>
          <span className="truncate text-caption text-psp-muted">{plan.name}</span>
        </span>
      ),
      sortValue: ({ plan }) => textSortValue(plan.code),
    },
    {
      id: "currency",
      header: "Currency",
      cell: ({ plan }) => currencyOf(plan),
      sortValue: ({ plan }) => textSortValue(currencyOf(plan)),
    },
    {
      id: "band",
      header: "Band",
      cell: (row) =>
        row.state === "band" ? (
          <span className="figures whitespace-nowrap text-note text-psp-body">
            {row.band} of {row.of}
          </span>
        ) : row.state === "none" ? (
          <span className="whitespace-nowrap text-note font-semibold text-psp-warning">
            No bands
          </span>
        ) : row.state === "failed" ? (
          <span className="whitespace-nowrap text-note text-psp-danger">
            Couldn&apos;t read bands
          </span>
        ) : (
          <span className="text-psp-muted">—</span>
        ),
      sortValue: (row) => row.band,
    },
    ...singleBandColumns<PlanRow>((row) => row.tier),
    {
      id: "status",
      header: "Status",
      cell: ({ plan }) => <Status value={plan.status} looks={FEE_PLAN_STATUS_LOOKS} />,
      sortValue: ({ plan }) => plan.status,
    },
    {
      id: "statusNote",
      optional: true,
      header: "Status note",
      cell: ({ plan }) => (
        <span className="text-note text-psp-muted">{plan.statusDescription || "—"}</span>
      ),
      sortValue: ({ plan }) => textSortValue(plan.statusDescription),
    },
    ...dateColumns<PlanRow>(
      ({ plan }) => plan.createdAt,
      ({ plan }) => plan.updatedAt,
      { created: "Plan created", updated: "Plan last updated" }
    ),
  ];
  return (
    <div className="flex flex-col gap-4">
      <FormBanner tone="success">{notice}</FormBanner>
      <PeriodStatement
        compact
        label="Fee plan figures"
        figures={[
          {
            id: "plans",
            icon: BadgePercent,
            hue: "blue",
            label: "All plans",
            value: formatCount(plans.length),
            note: `Live from ${config.label}`,
          },
          {
            id: "active",
            icon: CircleCheck,
            hue: "teal",
            label: "Active",
            value: formatCount(count("ACTIVE")),
            note: config.payout ? "Charging payouts now" : "Charging collections now",
          },
          {
            id: "paused",
            icon: CirclePause,
            hue: "orange",
            label: "Inactive or suspended",
            value: formatCount(paused),
            note: "Not charging until reactivated",
          },
          {
            id: "currencies",
            icon: Coins,
            hue: "violet",
            label: "Currencies",
            value: formatCount(currencies.size),
            note: currencies.size ? [...currencies].sort().join(", ") : "None set",
          },
          {
            id: "unpriced",
            icon: CircleAlert,
            hue: "amber",
            label: "Plans with no bands",
            value: formatCount(unpriced.length),
            note: unpriced.length
              ? `${unpriced.map((plan) => plan.code).join(", ")}: charges come to nothing`
              : "Every plan is priced",
            warn: unpriced.length > 0,
          },
        ]}
      />
      <LocalList
        label="Fee plans"
        empty={{ title: "No fee plans", body: "Create one, then add its bands." }}
        note={<InfoNote label="How bands work">{BAND_ROW_LEGEND}</InfoNote>}
        rows={rows}
        columns={columns}
        getRowId={(row) => row.key}
        search={{
          label: "Search fee plans",
          placeholder: "Code or name",
          text: ({ plan }) => `${plan.code} ${plan.name}`,
        }}
        filters={[
          {
            id: "currency",
            label: "Currency",
            options: optionsOf(plans, currencyOf),
            value: ({ plan }) => currencyOf(plan),
          },
          {
            id: "status",
            label: "Status",
            options: optionsOf(
              plans,
              (plan) => plan.status,
              (value) => statusLook(FEE_PLAN_STATUS_LOOKS, value).label
            ),
            value: ({ plan }) => plan.status,
          },
        ]}
        actions={canManage && <NewFeePlan currencies={currencyChoices} onDone={setNotice} />}
        onRowOpen={({ plan }) => router.push(config.feePlanHref(plan.id))}
        rowOpenLabel={({ plan }) => `Open fee plan ${plan.code}`}
        rowActions={({ plan }) => (
          <RowActions
            label={plan.code}
            actions={[
              {
                label: "Open plan and edit bands",
                icon: Layers,
                onSelect: () => router.push(config.feePlanHref(plan.id)),
              },
              {
                label: "See in fee bands report",
                icon: Rows3,
                onSelect: () => router.push(config.feeBandsHref(plan.code)),
              },
            ]}
          />
        )}
      />
    </div>
  );
}

/** One plan and its bands (`GET /config/fee-plans/{id}` and `/tiers`). */
export function FeePlanDetail({
  plan,
  tiers,
  canManage,
  currencies,
}: {
  plan: FeePlan;
  tiers: FeePlanTier[];
  canManage: boolean;
  /** For the edit dialog's currency choice. */
  currencies: Currency[];
}) {
  const [notice, setNotice] = useState("");
  return (
    <div className="flex flex-col gap-5">
      <FormBanner tone="success">{notice}</FormBanner>
      <section
        aria-label="Plan"
        className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-psp-line surface-card px-5 py-4"
      >
        <span className="font-mono text-title font-bold text-psp-ink">{plan.code}</span>
        <span className="text-body text-psp-ink">{plan.name}</span>
        <span className="text-body text-psp-body">{currencyOf(plan)}</span>
        <Status value={plan.status} looks={FEE_PLAN_STATUS_LOOKS} />
        {plan.statusDescription && (
          <span className="text-note text-psp-muted">{plan.statusDescription}</span>
        )}
        {plan.createdAt && (
          <span className="text-note text-psp-muted">Created {showTime(plan.createdAt)}</span>
        )}
        {plan.updatedAt && (
          <span className="text-note text-psp-muted">Last updated {showTime(plan.updatedAt)}</span>
        )}
        {canManage && (
          <span className="ml-auto">
            <EditFeePlan plan={plan} currencies={currencies} onDone={setNotice} />
          </span>
        )}
      </section>
      <BandsPanel plan={plan} tiers={tiers} canManage={canManage} />
    </div>
  );
}
