"use client";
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
import { showTime } from "../../service/components/parts";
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
  feeBandsHref,
  merchantHref,
  PAID_BY_LABELS,
  type ConfigMerchant,
  type MerchantService,
  type ServiceCharge,
} from "../model";
import { BAND_LEGEND, bandAmountColumns, dateColumns } from "./columns";
import type { PlanBands } from "./fee-bands";
import { Status } from "./form-kit";
import { LocalList, optionsOf } from "./list-kit";
import { ChargeDialog, type MerchantOptions, type ServiceWithCharges } from "./merchant-detail";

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

/**
 * Every merchant service and the charges in force on it now: the charge type and how it's booked,
 * the fee plan and its bands (what the charge costs at which amounts), who pays, and from when.
 * The portal shows the bands as configured and never works out a fee: the service does.
 * collection-service lists only current charges, not past or future ones.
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

  const columns: DataColumn<ChargeRow>[] = [
    {
      id: "merchant",
      header: "Merchant · service",
      pinned: true,
      cell: (line) => (
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-semibold text-psp-ink">{line.merchant.tradingName}</span>
          <span className="font-mono text-note font-semibold text-psp-body">
            {line.service.serviceCode}
          </span>
          <span className="text-caption text-psp-muted">
            Takes {formatAmount(line.service.minAmount)} – {formatAmount(line.service.maxAmount)}
          </span>
        </span>
      ),
      sortValue: (line) =>
        textSortValue(`${line.merchant.tradingName} ${line.service.serviceCode}`),
    },
    {
      id: "type",
      header: "Charge",
      cell: (line) => {
        if (line.problem)
          return (
            <span className="text-note text-psp-danger">
              Couldn&apos;t read charges: {line.problem}
            </span>
          );
        if (!line.charge) return <span className="text-psp-muted">No charge in force now</span>;
        const type = chargeType.get(line.charge.chargeTypeId);
        const basis =
          type &&
          (type.baseChargeTypeId !== null
            ? `on the ${chargeType.get(type.baseChargeTypeId)?.code ?? "other"} charge`
            : (CALCULATION_BASE_LABELS[type.calculationBase ?? ""] ?? type.calculationBase));
        return (
          <span className="flex min-w-0 flex-col">
            <span className="font-mono text-note font-semibold text-psp-ink">{typeCode(line)}</span>
            {type?.name && <span className="text-caption text-psp-body">{type.name}</span>}
            {type && (
              <span className="text-caption text-psp-muted">
                {[
                  CHARGE_CATEGORY_LABELS[type.category ?? ""] ?? type.category,
                  basis,
                  type.mandatory ? "required" : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            )}
          </span>
        );
      },
      sortValue: (line) => textSortValue(typeCode(line)),
    },
    {
      id: "plan",
      header: "Fee plan",
      cell: (line) => {
        if (!line.charge) return none;
        const plan = feePlan.get(line.charge.feePlanId);
        const look = plan && statusLook(FEE_PLAN_STATUS_LOOKS, plan.status);
        return (
          <span className="flex min-w-0 flex-col items-start gap-0.5">
            <span className="font-mono text-note font-semibold text-psp-ink">{planCode(line)}</span>
            {plan?.name && <span className="text-caption text-psp-muted">{plan.name}</span>}
            {plan?.currencyCode && (
              <span className="text-caption text-psp-muted">Amounts in {plan.currencyCode}</span>
            )}
            {plan && plan.status !== "ACTIVE" && look && (
              <StatusBadge tone={look.tone}>{look.label}</StatusBadge>
            )}
          </span>
        );
      },
      sortValue: (line) => textSortValue(planCode(line)),
    },
    ...bandAmountColumns<ChargeRow>(planBands),
    {
      id: "paidBy",
      header: "Paid by",
      cell: (line) =>
        line.charge ? (
          <span className="flex flex-col">
            <span>{PAID_BY_LABELS[line.charge.paidBy] ?? line.charge.paidBy}</span>
            <span className="text-caption text-psp-muted">
              {line.charge.paidBy === "CUSTOMER" ? "Customer pays on top" : "Merchant bears it"}
            </span>
            {line.charge.payeeRef && (
              <span className="text-caption text-psp-muted">Payee {line.charge.payeeRef}</span>
            )}
          </span>
        ) : (
          none
        ),
      sortValue: (line) => textSortValue(line.charge?.paidBy),
    },
    {
      id: "from",
      header: "In force",
      className: "whitespace-nowrap",
      cell: (line) =>
        line.charge ? (
          <span className="flex flex-col">
            <span>From {showTime(line.charge.effectiveFrom)}</span>
            <span className="text-caption text-psp-muted">
              {line.charge.effectiveTo ? `Until ${showTime(line.charge.effectiveTo)}` : "No end"}
            </span>
          </span>
        ) : (
          none
        ),
      sortValue: (line) => dateSortValue(line.charge?.effectiveFrom),
    },
    {
      id: "status",
      header: "Service status",
      cell: (line) => <Status value={line.service.status} />,
      sortValue: (line) => line.service.status,
    },
    ...dateColumns<ChargeRow>(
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
      onSelect: () => router.push(merchantHref(line.merchant.id)),
    },
    ...(line.charge
      ? [
          {
            label: "Open fee plan and its bands",
            icon: Layers,
            onSelect: () => router.push(`/collections/fee-plans/${line.charge!.feePlanId}`),
          },
          {
            label: "See in fee bands report",
            icon: Rows3,
            onSelect: () => router.push(feeBandsHref(planCode(line))),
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
          merchants. Open a merchant from Collections → Merchants to see the rest.
        </AlertBanner>
      )}
      {failed.length > 0 && (
        <AlertBanner tone="warning">
          Couldn&apos;t read the services of{" "}
          {failed.map((row) => row.merchant.tradingName).join(", ")}.
        </AlertBanner>
      )}
      <PeriodStatement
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
            note: "Added on top of the amount",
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
        note={BAND_LEGEND}
        rows={lines}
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
              planCode(line),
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
        onRowOpen={(line) => router.push(merchantHref(line.merchant.id))}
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
