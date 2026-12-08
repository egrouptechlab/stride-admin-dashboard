"use client";
import { InfoNote } from "@/components/ui/info-note";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  BadgePercent,
  CircleAlert,
  Coins,
  Layers,
  Receipt,
  Rows3,
  Store,
  UserRound,
} from "lucide-react";
import { PeriodStatement } from "@/components/dashboard/period-statement";
import type { DataColumn } from "@/components/data-table/data-table";
import { RowActions, type RowAction } from "@/components/data-table/row-actions";
import { dateSortValue, textSortValue } from "@/components/data-table/sorting";
import { AlertBanner } from "@/components/ui/alert-banner";
import { FormBanner } from "@/components/ui/form-banner";
import { StatusBadge } from "@/components/ui/status-badge";
import { statusLook } from "@/lib/status";
import type { ServiceRead } from "../../service/api";
import {
  FEE_PLAN_STATUS_LOOKS,
  formatAmount,
  formatCount,
  type ChargeType,
  type FeePlanTier,
} from "../../service/model";
import {
  CALCULATION_BASE_LABELS,
  CHARGE_CATEGORY_LABELS,
  PAID_BY_LABELS,
  type ConfigMerchant,
  sortBands,
  type MerchantService,
  type ServiceCharge,
} from "../model";
import { BAND_ROW_LEGEND, dateColumns, singleBandColumns } from "./columns";
import type { PlanBands } from "./fee-bands";
import { Status } from "./form-kit";
import { LocalList, optionsOf } from "./list-kit";
import { ChargeDialog, type MerchantOptions, type ServiceWithCharges } from "./merchant-detail";
import { useConfigService } from "./config-service";

export interface MerchantCharges {
  merchant: ConfigMerchant;
  services: ServiceRead<ServiceWithCharges[]>;
}

/** One line of the list: a charge in force, or a service with none (or whose charges failed). */
interface ChargeRow {
  key: string;
  merchant: ConfigMerchant;
  service: MerchantService;
  charge: ServiceCharge | null;
  /** Why the service's charges couldn't be read. */
  problem: string | null;
}

/** A line of the table: a charge line and one band of its fee plan, or the line alone. */
interface BandLine extends ChargeRow {
  tier: FeePlanTier | null;
  /** The band's place among the plan's bands, lowest amounts first; 0 without a band. */
  band: number;
  of: number;
  bands: "band" | "empty" | "failed" | "none";
}

/**
 * Every merchant service and the charges in force on it now, one row per band of the charge's
 * fee plan so each cell holds one value: the charge type and how it's booked,
 * the fee plan and its bands (what the charge costs at which amounts), who pays, and from when.
 * The portal shows the bands as configured and never works out a fee: the service does.
 * The service lists only current charges, not past or future ones. Serves collection-service
 * and, under Payouts, payout-service.
 */
export function ServiceCharges({
  rows,
  truncated,
  options,
  chargeTypes,
  bands,
  canAssign,
}: {
  rows: MerchantCharges[];
  /** More merchants exist than one read returns. */
  truncated: { shown: number; total: number } | null;
  options: MerchantOptions;
  /** Charge types in full, for how each charge is calculated and booked. */
  chargeTypes: ChargeType[];
  /** Each fee plan's bands. */
  bands: PlanBands[];
  canAssign: boolean;
}) {
  const config = useConfigService();
  const router = useRouter();
  const [assigning, setAssigning] = useState<{
    merchantId: number;
    service: MerchantService;
  } | null>(null);
  const [notice, setNotice] = useState("");
  const chargeType = new Map(chargeTypes.map((item) => [item.id, item]));
  const feePlan = new Map(options.feePlans.map((item) => [item.id, item]));
  const bandsOf = new Map(bands.map((item) => [item.feePlanId, item.bands]));

  const failed = rows.filter((row) => !row.services.ok);
  const lines: ChargeRow[] = rows.flatMap(({ merchant, services }) =>
    services.ok
      ? services.data.flatMap((service): ChargeRow[] => {
          if (!service.charges.ok)
            return [
              {
                key: `s${service.id}`,
                merchant,
                service,
                charge: null,
                problem: service.charges.error.message,
              },
            ];
          if (service.charges.data.length === 0)
            return [{ key: `s${service.id}`, merchant, service, charge: null, problem: null }];
          return service.charges.data.map((charge) => ({
            key: `c${charge.id}`,
            merchant,
            service,
            charge,
            problem: null,
          }));
        })
      : []
  );
  const charges = lines.filter((line) => line.charge);
  const services = new Set(lines.map((line) => line.service.id));
  const uncharged = lines.filter((line) => !line.charge && !line.problem).length;
  const planBands = (line: ChargeRow): ServiceRead<FeePlanTier[]> | undefined =>
    line.charge ? bandsOf.get(line.charge.feePlanId) : undefined;
  const unpriced = charges.filter((line) => {
    const read = planBands(line);
    return read?.ok && read.data.length === 0;
  });

  const typeCode = (line: ChargeRow) =>
    line.charge
      ? (chargeType.get(line.charge.chargeTypeId)?.code ??
        `Charge type ${line.charge.chargeTypeId}`)
      : "";
  const planCode = (line: ChargeRow) =>
    line.charge
      ? (feePlan.get(line.charge.feePlanId)?.code ?? `Plan ${line.charge.feePlanId}`)
      : "";
  const none = <span className="text-psp-muted">—</span>;
  const mono = (value: string) => (
    <span className="font-mono text-note font-semibold text-psp-ink">{value}</span>
  );

  // One row per band of each charge's fee plan, so every cell holds one value. A charge whose plan
  // has no bands (or whose bands couldn't be read), and a service with no charge, keep one row.
  const bandLines: BandLine[] = lines.flatMap((line): BandLine[] => {
    const read = planBands(line);
    if (!line.charge || !read) return [{ ...line, tier: null, band: 0, of: 0, bands: "none" }];
    if (!read.ok) return [{ ...line, tier: null, band: 0, of: 0, bands: "failed" }];
    if (read.data.length === 0) return [{ ...line, tier: null, band: 0, of: 0, bands: "empty" }];
    const sorted = sortBands(read.data);
    return sorted.map((tier, index) => ({
      ...line,
      key: `${line.key}-b${tier.id}`,
      tier,
      band: index + 1,
      of: sorted.length,
      bands: "band" as const,
    }));
  });

  const typeOf = (line: ChargeRow) =>
    line.charge ? chargeType.get(line.charge.chargeTypeId) : undefined;
  const planOf = (line: ChargeRow) =>
    line.charge ? feePlan.get(line.charge.feePlanId) : undefined;
  const basisOf = (line: ChargeRow) => {
    const type = typeOf(line);
    if (!type) return "";
    return type.baseChargeTypeId !== null
      ? `The ${chargeType.get(type.baseChargeTypeId)?.code ?? "other"} charge`
      : (CALCULATION_BASE_LABELS[type.calculationBase ?? ""] ?? type.calculationBase ?? "");
  };

  const columns: DataColumn<BandLine>[] = [
    {
      id: "merchant",
      header: "Merchant",
      pinned: true,
      cell: (line) => (
        <span className="truncate font-semibold text-psp-ink">{line.merchant.tradingName}</span>
      ),
      sortValue: (line) => textSortValue(line.merchant.tradingName),
    },
    {
      id: "service",
      header: "Service",
      cell: (line) => mono(line.service.serviceCode),
      sortValue: (line) => textSortValue(line.service.serviceCode),
    },
    {
      id: "serviceMin",
      optional: true,
      header: "Service takes from",
      className: "figures text-right tabular-nums whitespace-nowrap",
      cell: (line) => formatAmount(line.service.minAmount),
      sortValue: (line) => Number(line.service.minAmount),
    },
    {
      id: "serviceMax",
      optional: true,
      header: "Service takes up to",
      className: "figures text-right tabular-nums whitespace-nowrap",
      cell: (line) => formatAmount(line.service.maxAmount),
      sortValue: (line) => Number(line.service.maxAmount),
    },
    {
      id: "type",
      header: "Charge type",
      cell: (line) => {
        if (line.problem)
          return (
            <span className="text-note text-psp-danger">
              Couldn&apos;t read charges: {line.problem}
            </span>
          );
        if (!line.charge) return <span className="text-psp-muted">No charge in force now</span>;
        return mono(typeCode(line));
      },
      sortValue: (line) => textSortValue(typeCode(line)),
    },
    {
      id: "category",
      optional: true,
      header: "Category",
      cell: (line) => {
        const category = typeOf(line)?.category;
        return category ? (CHARGE_CATEGORY_LABELS[category] ?? category) : none;
      },
      sortValue: (line) => textSortValue(typeOf(line)?.category),
    },
    {
      id: "basis",
      optional: true,
      header: "Calculated on",
      cell: (line) => basisOf(line) || none,
      sortValue: (line) => textSortValue(basisOf(line)),
    },
    {
      id: "required",
      optional: true,
      header: "Required",
      cell: (line) => {
        const type = typeOf(line);
        return type ? (type.mandatory ? "Yes" : "No") : none;
      },
      sortValue: (line) => textSortValue(typeOf(line)?.mandatory ? "Yes" : "No"),
    },
    {
      id: "plan",
      header: "Fee plan",
      cell: (line) => (line.charge ? mono(planCode(line)) : none),
      sortValue: (line) => textSortValue(planCode(line)),
    },
    {
      id: "planCurrency",
      optional: true,
      header: "Plan currency",
      cell: (line) => planOf(line)?.currencyCode ?? none,
      sortValue: (line) => textSortValue(planOf(line)?.currencyCode),
    },
    {
      id: "planStatus",
      optional: true,
      header: "Plan status",
      cell: (line) => {
        const plan = planOf(line);
        if (!plan) return none;
        const look = statusLook(FEE_PLAN_STATUS_LOOKS, plan.status);
        return <StatusBadge tone={look.tone}>{look.label}</StatusBadge>;
      },
      sortValue: (line) => textSortValue(planOf(line)?.status),
    },
    {
      id: "band",
      header: "Band",
      cell: (line) =>
        line.bands === "band" ? (
          <span className="figures whitespace-nowrap text-note text-psp-body">
            {line.band} of {line.of}
          </span>
        ) : line.bands === "empty" ? (
          <span className="whitespace-nowrap text-note font-semibold text-psp-warning">
            No bands
          </span>
        ) : line.bands === "failed" ? (
          <span className="whitespace-nowrap text-note text-psp-danger">
            Couldn&apos;t read bands
          </span>
        ) : (
          none
        ),
      sortValue: (line) => line.band,
    },
    ...singleBandColumns<BandLine>((line) => line.tier, "band", ["minFee", "maxFee"]),
    {
      id: "paidBy",
      header: "Paid by",
      cell: (line) =>
        line.charge ? (PAID_BY_LABELS[line.charge.paidBy] ?? line.charge.paidBy) : none,
      sortValue: (line) => textSortValue(line.charge?.paidBy),
    },
    {
      id: "payee",
      optional: true,
      header: "Payee",
      cell: (line) => (line.charge?.payeeRef ? mono(line.charge.payeeRef) : none),
      sortValue: (line) => textSortValue(line.charge?.payeeRef),
    },
    {
      id: "from",
      header: "In force from",
      className: "whitespace-nowrap",
      cell: (line) => (line.charge ? config.showTime(line.charge.effectiveFrom) : none),
      sortValue: (line) => dateSortValue(config.readTime(line.charge?.effectiveFrom)),
    },
    {
      id: "to",
      optional: true,
      header: "In force until",
      className: "whitespace-nowrap",
      cell: (line) =>
        line.charge
          ? line.charge.effectiveTo
            ? config.showTime(line.charge.effectiveTo)
            : "No end"
          : none,
      sortValue: (line) => dateSortValue(config.readTime(line.charge?.effectiveTo)),
    },
    {
      id: "status",
      header: "Service status",
      cell: (line) => <Status value={line.service.status} />,
      sortValue: (line) => line.service.status,
    },
    ...dateColumns<BandLine>(
      (line) => line.charge?.createdAt,
      (line) => line.charge?.updatedAt,
      { created: "Charge added", updated: "Charge last updated" }
    ),
  ];

  const actionsFor = (line: ChargeRow): RowAction[] => [
    ...(canAssign
      ? [
          {
            label: "Assign a charge",
            icon: BadgePercent,
            onSelect: () => setAssigning({ merchantId: line.merchant.id, service: line.service }),
          },
        ]
      : []),
    {
      label: "Open merchant",
      icon: Store,
      onSelect: () => router.push(config.merchantHref(line.merchant.id)),
    },
    ...(line.charge
      ? [
          {
            label: "Open fee plan and its bands",
            icon: Layers,
            onSelect: () => router.push(config.feePlanHref(line.charge!.feePlanId)),
          },
          {
            label: "See in fee bands report",
            icon: Rows3,
            onSelect: () => router.push(config.feeBandsHref(planCode(line))),
          },
        ]
      : []),
  ];

  return (
    <div className="flex flex-col gap-4">
      <FormBanner tone="success">{notice}</FormBanner>
      {truncated && (
        <AlertBanner tone="warning">
          Showing the first {formatCount(truncated.shown)} of {formatCount(truncated.total)}{" "}
          merchants. Open a merchant from {config.payout ? "Payouts" : "Collections"} → Merchants to
          see the rest.
        </AlertBanner>
      )}
      {failed.length > 0 && (
        <AlertBanner tone="warning">
          Couldn&apos;t read the services of{" "}
          {failed.map((row) => row.merchant.tradingName).join(", ")}.
        </AlertBanner>
      )}
      <PeriodStatement
        compact
        label="Service charge figures"
        figures={[
          {
            id: "charges",
            icon: Coins,
            hue: "blue",
            label: "Charges in force",
            value: formatCount(charges.length),
            note: "Current charges only",
          },
          {
            id: "services",
            icon: Receipt,
            hue: "teal",
            label: "Services",
            value: formatCount(services.size),
            note: `Across ${formatCount(rows.length)} merchants`,
          },
          {
            id: "customer",
            icon: UserRound,
            hue: "violet",
            label: "Paid by the customer",
            value: formatCount(charges.filter((line) => line.charge?.paidBy === "CUSTOMER").length),
            note: config.payout ? "Not borne by the merchant" : "Added on top of the amount",
          },
          {
            id: "uncharged",
            icon: BadgePercent,
            hue: "orange",
            label: "Services with no charge",
            value: formatCount(uncharged),
            note: "Nothing in force now",
            warn: uncharged > 0,
          },
          {
            id: "unpriced",
            icon: CircleAlert,
            hue: "amber",
            label: "Charges priced at nothing",
            value: formatCount(unpriced.length),
            note: unpriced.length ? "Their fee plan has no bands" : "Every plan has bands",
            warn: unpriced.length > 0,
          },
        ]}
      />
      <LocalList
        label="Service charges"
        empty={{ title: "No merchant services", body: "Services are added on a merchant’s page." }}
        note={<InfoNote label="How bands work">{BAND_ROW_LEGEND}</InfoNote>}
        rows={bandLines}
        columns={columns}
        getRowId={(line) => line.key}
        search={{
          label: "Search service charges",
          placeholder: "Merchant, service, charge type or fee plan",
          text: (line) =>
            [
              line.merchant.tradingName,
              line.merchant.merchantCode,
              line.service.serviceCode,
              typeCode(line),
              typeOf(line)?.name ?? "",
              planCode(line),
              planOf(line)?.name ?? "",
            ].join(" "),
        }}
        filters={[
          {
            id: "type",
            label: "Charge type",
            options: optionsOf(charges, typeCode),
            value: typeCode,
          },
          {
            id: "plan",
            label: "Fee plan",
            options: optionsOf(charges, planCode),
            value: planCode,
          },
          {
            id: "paidBy",
            label: "Paid by",
            options: optionsOf(
              charges,
              (line) => line.charge?.paidBy ?? "",
              (value) => PAID_BY_LABELS[value] ?? value
            ),
            value: (line) => line.charge?.paidBy ?? "",
          },
        ]}
        onRowOpen={(line) => router.push(config.merchantHref(line.merchant.id))}
        rowOpenLabel={(line) => `Open ${line.merchant.tradingName}`}
        rowActions={(line) => (
          <RowActions
            label={`${line.merchant.tradingName} ${line.service.serviceCode}`}
            actions={actionsFor(line)}
          />
        )}
      />

      <ChargeDialog
        service={assigning?.service ?? null}
        merchantId={assigning?.merchantId ?? 0}
        options={options}
        onClose={() => setAssigning(null)}
        onDone={(message) => {
          setAssigning(null);
          setNotice(message);
          router.refresh();
        }}
      />
    </div>
  );
}
