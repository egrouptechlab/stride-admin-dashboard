"use client";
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
import { BAND_LEGEND, bandAmountColumns, dateColumns } from "../../config/components/columns";
import { BandsPanel, EditFeePlan, NewFeePlan } from "../../config/components/fee-plan-editing";
import type { PlanBands } from "../../config/components/fee-bands";
import { Status } from "../../config/components/form-kit";
import { LocalList, optionsOf } from "../../config/components/list-kit";
import { feeBandsHref } from "../../config/model";
import { showTime } from "./parts";
import {
  FEE_PLAN_STATUS_LOOKS,
  formatCount,
  type Currency,
  type FeePlan,
  type FeePlanTier,
} from "../model";

const currencyOf = (plan: FeePlan) =>
  plan.currencyCode ?? (plan.currencyId === null ? "—" : `Currency ${plan.currencyId}`);

/** Every fee plan collection-service holds (`GET /config/fee-plans`). */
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
  const columns: DataColumn<FeePlan>[] = [
    {
      id: "code",
      header: "Fee plan",
      pinned: true,
      cell: (plan) => (
        <span className="flex min-w-0 flex-col">
          <span className="font-mono text-note font-semibold text-psp-ink">{plan.code}</span>
          <span className="truncate text-caption text-psp-muted">{plan.name}</span>
        </span>
      ),
      sortValue: (plan) => textSortValue(plan.code),
    },
    {
      id: "currency",
      header: "Currency",
      cell: currencyOf,
      sortValue: (plan) => textSortValue(currencyOf(plan)),
    },
    {
      id: "bands",
      header: "Number of bands",
      className: "text-right",
      cell: (plan) => {
        const read = bandsOf.get(plan.id);
        return <span className="figures">{read?.ok ? formatCount(read.data.length) : "—"}</span>;
      },
      sortValue: (plan) => {
        const read = bandsOf.get(plan.id);
        return read?.ok ? read.data.length : -1;
      },
    },
    ...bandAmountColumns<FeePlan>((plan) => bandsOf.get(plan.id)),
    {
      id: "status",
      header: "Status",
      cell: (plan) => (
        <span className="flex flex-col items-start gap-0.5">
          <Status value={plan.status} looks={FEE_PLAN_STATUS_LOOKS} />
          {plan.statusDescription && (
            <span className="text-caption text-psp-muted">{plan.statusDescription}</span>
          )}
        </span>
      ),
      sortValue: (plan) => plan.status,
    },
    ...dateColumns<FeePlan>(
      (plan) => plan.createdAt,
      (plan) => plan.updatedAt
    ),
  ];
  return (
    <div className="flex flex-col gap-4">
      <FormBanner tone="success">{notice}</FormBanner>
      <PeriodStatement
        label="Fee plan figures"
        figures={[
          {
            id: "plans",
            icon: BadgePercent,
            hue: "blue",
            label: "All plans",
            value: formatCount(plans.length),
            note: "Live from collection-service",
          },
          {
            id: "active",
            icon: CircleCheck,
            hue: "teal",
            label: "Active",
            value: formatCount(count("ACTIVE")),
            note: "Charging collections now",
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
        note={BAND_LEGEND}
        rows={plans}
        columns={columns}
        getRowId={(plan) => plan.id}
        search={{
          label: "Search fee plans",
          placeholder: "Code or name",
          text: (plan) => `${plan.code} ${plan.name}`,
        }}
        filters={[
          {
            id: "currency",
            label: "Currency",
            options: optionsOf(plans, currencyOf),
            value: currencyOf,
          },
          {
            id: "status",
            label: "Status",
            options: optionsOf(
              plans,
              (plan) => plan.status,
              (value) => statusLook(FEE_PLAN_STATUS_LOOKS, value).label
            ),
            value: (plan) => plan.status,
          },
        ]}
        actions={canManage && <NewFeePlan currencies={currencyChoices} onDone={setNotice} />}
        onRowOpen={(plan) => router.push(`/collections/fee-plans/${plan.id}`)}
        rowOpenLabel={(plan) => `Open fee plan ${plan.code}`}
        rowActions={(plan) => (
          <RowActions
            label={plan.code}
            actions={[
              {
                label: "Open plan and edit bands",
                icon: Layers,
                onSelect: () => router.push(`/collections/fee-plans/${plan.id}`),
              },
              {
                label: "See in fee bands report",
                icon: Rows3,
                onSelect: () => router.push(feeBandsHref(plan.code)),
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
