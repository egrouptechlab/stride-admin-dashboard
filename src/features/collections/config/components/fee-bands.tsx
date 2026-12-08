"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, Layers, Percent, Pencil, Plus, Rows3, Trash2 } from "lucide-react";
import { PeriodStatement } from "@/components/dashboard/period-statement";
import { RowActions } from "@/components/data-table/row-actions";
import { AlertBanner } from "@/components/ui/alert-banner";
import { Button } from "@/components/ui/button";
import { FormBanner } from "@/components/ui/form-banner";
import type { ServiceRead } from "../../service/api";
import { FEE_TYPE_LABELS, formatCount, type FeePlan, type FeePlanTier } from "../../service/model";
import { bandRange, sortBands } from "../model";
import { BandDialogs, bandColumns, type BandEdit, type BandRemoval } from "./fee-plan-editing";
import { BAND_LEGEND } from "./columns";
import { LocalList, optionsOf } from "./list-kit";
import { useConfigService } from "./config-service";
import { InfoNote } from "@/components/ui/info-note";

/** One plan's bands as read, keyed by plan. */
export interface PlanBands {
  feePlanId: number;
  bands: ServiceRead<FeePlanTier[]>;
}

/**
 * Every band of every collection fee plan in one list: what each plan charges for which payment
 * amounts. Plans with no band price their charges at nothing, so they are counted and named.
 */
export function FeeBandsReport({
  plans,
  bands,
  canManage,
  initialPlan,
}: {
  plans: FeePlan[];
  bands: PlanBands[];
  canManage: boolean;
  /** Plan code to filter by first, from the link that opened the report. */
  initialPlan: string;
}) {
  const config = useConfigService();
  const router = useRouter();
  const [editing, setEditing] = useState<BandEdit | null>(null);
  const [removing, setRemoving] = useState<BandRemoval | null>(null);
  const [notice, setNotice] = useState("");
  const close = () => {
    setEditing(null);
    setRemoving(null);
  };
  const done = (message: string) => {
    close();
    setNotice(message);
    router.refresh();
  };

  const planById = new Map(plans.map((plan) => [plan.id, plan]));
  const planOf = (tier: FeePlanTier) => planById.get(tier.feePlanId) ?? null;
  const rows = bands.flatMap((item) => (item.bands.ok ? sortBands(item.bands.data) : []));
  const failed = bands.filter((item) => !item.bands.ok);
  const empty = plans.filter((plan) =>
    bands.some((item) => item.feePlanId === plan.id && item.bands.ok && !item.bands.data.length)
  );
  const planLabel = (tier: FeePlanTier) => planOf(tier)?.code ?? `Plan ${tier.feePlanId}`;

  return (
    <div className="flex flex-col gap-4">
      <FormBanner tone="success">{notice}</FormBanner>
      {failed.length > 0 && (
        <AlertBanner tone="warning">
          Couldn&apos;t read the bands of{" "}
          {failed.map((item) => planById.get(item.feePlanId)?.code ?? item.feePlanId).join(", ")}.
        </AlertBanner>
      )}
      {empty.length > 0 && (
        <AlertBanner tone="warning">
          {empty.map((plan) => plan.code).join(", ")} {empty.length === 1 ? "has" : "have"} no
          bands, so charges on {empty.length === 1 ? "it are" : "them are"} priced at nothing.
        </AlertBanner>
      )}
      <PeriodStatement
        compact
        label="Fee band figures"
        figures={[
          {
            id: "bands",
            icon: Rows3,
            hue: "blue",
            label: "Bands",
            value: formatCount(rows.length),
            note: `Across ${formatCount(plans.length)} fee plans`,
          },
          {
            id: "priced",
            icon: Layers,
            hue: "teal",
            label: "Plans with bands",
            value: formatCount(plans.length - empty.length - failed.length),
            note: "Charging by these bands",
          },
          {
            id: "percent",
            icon: Percent,
            hue: "violet",
            label: "Percentage bands",
            value: formatCount(rows.filter((tier) => tier.feeType === "PERCENT").length),
            note: "The rest are flat fees",
          },
          {
            id: "empty",
            icon: CircleAlert,
            hue: "amber",
            label: "Plans with no bands",
            value: formatCount(empty.length),
            note: empty.length ? "Their charges come to nothing" : "Every plan is priced",
            warn: empty.length > 0,
          },
        ]}
      />
      <LocalList
        label="Fee bands"
        empty={{ title: "No bands yet", body: "Add a band to a fee plan to start charging." }}
        note={<InfoNote label="How bands work">{BAND_LEGEND}</InfoNote>}
        rows={rows}
        columns={bandColumns(planOf, true)}
        getRowId={(tier) => tier.id}
        search={{
          label: "Search fee bands",
          placeholder: "Plan code or name",
          text: (tier) => `${planLabel(tier)} ${planOf(tier)?.name ?? ""}`,
        }}
        filters={[
          {
            id: "plan",
            label: "Fee plan",
            options: optionsOf(rows, planLabel),
            value: planLabel,
          },
          {
            id: "type",
            label: "Fee type",
            options: optionsOf(
              rows,
              (tier) => tier.feeType,
              (value) => FEE_TYPE_LABELS[value] ?? value
            ),
            value: (tier) => tier.feeType,
          },
          {
            id: "currency",
            label: "Currency",
            options: optionsOf(rows, (tier) => planOf(tier)?.currencyCode ?? ""),
            value: (tier) => planOf(tier)?.currencyCode ?? "",
          },
        ]}
        initialFilters={initialPlan ? { plan: initialPlan } : {}}
        actions={
          canManage && (
            <Button onClick={() => setEditing({ plan: null, tier: null })}>
              <Plus aria-hidden="true" />
              Add a band
            </Button>
          )
        }
        onRowOpen={(tier) => router.push(config.feePlanHref(tier.feePlanId))}
        rowOpenLabel={(tier) => `Open fee plan ${planLabel(tier)}`}
        rowActions={(tier) => {
          const plan = planOf(tier);
          return (
            <RowActions
              label={`${planLabel(tier)} band ${bandRange(tier, plan?.currencyCode ?? null)}`}
              actions={[
                {
                  label: "Open fee plan",
                  icon: Layers,
                  onSelect: () => router.push(config.feePlanHref(tier.feePlanId)),
                },
                ...(canManage && plan
                  ? [
                      {
                        label: "Edit",
                        icon: Pencil,
                        onSelect: () => setEditing({ plan, tier }),
                      },
                      {
                        label: "Remove",
                        icon: Trash2,
                        destructive: true,
                        onSelect: () => setRemoving({ plan, tier }),
                      },
                    ]
                  : []),
              ]}
            />
          );
        }}
      />
      <BandDialogs
        plans={plans}
        editing={editing}
        removing={removing}
        onClose={close}
        onDone={done}
      />
    </div>
  );
}
