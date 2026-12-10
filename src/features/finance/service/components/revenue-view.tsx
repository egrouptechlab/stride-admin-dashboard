"use client";
import { Handshake, Landmark, Receipt, Stamp, Wallet } from "lucide-react";
import { PeriodStatement } from "@/components/dashboard/period-statement";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import {
  DashboardError,
  PeriodBar,
  PeriodControls,
  periodLabel,
  presetFor,
  useDashboardPeriod,
  type DashboardPeriod,
} from "@/components/dashboard/dashboard-parts";
import { Panel } from "@/components/ui/panel";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { loadRevenueAction } from "../actions";
import {
  ACCOUNT_TYPE_LABELS,
  isNegativeAmount,
  label,
  type ChargeTypeRevenue,
  type RevenueReport,
  type RevenueTotals,
} from "../model";
import { Amount, NamedRef, showTime } from "./cells";

const currencyColumns: DataColumn<RevenueTotals>[] = [
  {
    id: "currency",
    header: "Currency",
    cell: (row) => <span className="font-mono font-semibold">{row.currency}</span>,
  },
  {
    id: "feeRevenue",
    header: "Fee revenue",
    className: "text-right",
    cell: (row) => <Amount amount={row.feeRevenue} currency={row.currency} />,
  },
  {
    id: "providerFees",
    header: "Provider fees",
    className: "text-right",
    cell: (row) => <Amount amount={row.providerFeeExpense} currency={row.currency} />,
  },
  {
    id: "netRevenue",
    header: "Net revenue",
    className: "text-right",
    cell: (row) => <Amount amount={row.netRevenue} currency={row.currency} strong problem />,
  },
  {
    id: "exciseDuty",
    header: "Excise duty",
    className: "text-right",
    cell: (row) => <Amount amount={row.exciseDuty} currency={row.currency} />,
  },
  {
    id: "partnerCommission",
    header: "Partner commission",
    className: "text-right",
    cell: (row) => <Amount amount={row.partnerCommission} currency={row.currency} />,
  },
];

const chargeTypeColumns: DataColumn<ChargeTypeRevenue>[] = [
  {
    id: "chargeType",
    header: "Charge type",
    cell: (row) =>
      row.chargeTypeName ? (
        <NamedRef name={row.chargeTypeName} reference={row.chargeTypeId} />
      ) : (
        <span className="font-semibold text-psp-ink">#{row.chargeTypeId}</span>
      ),
  },
  {
    id: "service",
    header: "Service",
    cell: (row) => row.sourceSystem ?? "—",
  },
  {
    id: "ledgerAccount",
    header: "Ledger account",
    cell: (row) => label(ACCOUNT_TYPE_LABELS, row.ledgerAccountCode),
  },
  {
    id: "charges",
    header: "Charges",
    className: "text-right",
    cell: (row) => <span className="figures">{row.count.toLocaleString("en-GB")}</span>,
  },
  {
    id: "amount",
    header: "Amount",
    className: "text-right",
    cell: (row) => <Amount amount={row.amount} currency={row.currency} strong />,
  },
];

async function loadPeriod(period: DashboardPeriod) {
  const reply = await loadRevenueAction(period);
  return reply.success
    ? { success: true, message: "OK", data: reply.data }
    : { success: false, message: reply.message, data: null };
}

/**
 * Revenue from the ledger for a period of EAT days: what the fee accounts earned less what
 * providers charged, the excise duty and partner commission accrued beside it, per currency,
 * and the same split by charge type. Every figure is the service's.
 */
export function RevenueView({
  initial,
  initialPeriod,
  initialError,
  today,
}: {
  initial: RevenueReport | null;
  initialPeriod: DashboardPeriod;
  initialError: string | null;
  today: string;
}) {
  const { preset, setPreset, period, setPeriod, data, error, loading } = useDashboardPeriod(
    initial,
    initialPeriod,
    loadPeriod,
    presetFor(initialPeriod, today),
    initialError
  );
  const showing = periodLabel(preset, period);
  const main = data?.totals[0];
  const others = data?.totals.slice(1).map((row) => row.currency) ?? [];
  const also = others.length ? ` · ${others.join(", ")} below` : "";

  return (
    <div aria-busy={loading} className="flex flex-col gap-5">
      <PeriodBar
        label={showing}
        against=""
        caption="Days in East Africa Time"
        groupLabel="Revenue period"
        controls={
          <PeriodControls
            today={today}
            preset={preset}
            setPreset={setPreset}
            period={period}
            setPeriod={setPeriod}
            loading={loading}
          />
        }
      />
      {error && <DashboardError message={error} />}

      {data && (
        <div className={cn("flex flex-col gap-5 transition-opacity", loading && "opacity-60")}>
          <PeriodStatement
            compact
            label="Revenue figures"
            figures={[
              {
                id: "net",
                icon: Wallet,
                hue: main && isNegativeAmount(main.netRevenue) ? "red" : "blue",
                label: "Net revenue",
                value: main ? formatMoney(main.netRevenue, main.currency) : "—",
                note: also ? also.replace(/^ · /, "") : undefined,
                warn: Boolean(main && isNegativeAmount(main.netRevenue)),
              },
              {
                id: "fees",
                icon: Receipt,
                hue: "teal",
                label: "Fee revenue",
                value: main ? formatMoney(main.feeRevenue, main.currency) : "—",
              },
              {
                id: "provider",
                icon: Landmark,
                hue: "amber",
                label: "Provider fees",
                value: main ? formatMoney(main.providerFeeExpense, main.currency) : "—",
              },
              {
                id: "excise",
                icon: Stamp,
                hue: "grey",
                label: "Excise duty accrued",
                value: main ? formatMoney(main.exciseDuty, main.currency) : "—",
              },
              {
                id: "commission",
                icon: Handshake,
                hue: "violet",
                label: "Partner commission",
                value: main ? formatMoney(main.partnerCommission, main.currency) : "—",
              },
            ]}
          />

          <Panel
            level={2}
            flush
            title="By currency"
            note={`${showTime(data.from)} to ${showTime(data.to)}`}
          >
            {data.totals.length ? (
              <DataTable
                columns={currencyColumns}
                rows={data.totals}
                getRowId={(row) => row.currency}
                label="Revenue by currency"
                framed={false}
                look="modern"
              />
            ) : (
              <p className="px-5 py-4 text-body text-psp-muted">
                No fee, provider, excise or commission account moved in the period.
              </p>
            )}
          </Panel>

          <Panel
            level={2}
            flush
            title="By charge type"
            note="Charges collected and paid out, by the service that priced them"
          >
            {data.byChargeType.length ? (
              <DataTable
                columns={chargeTypeColumns}
                rows={data.byChargeType}
                getRowId={(row) =>
                  `${row.currency}-${row.sourceSystem}-${row.chargeTypeId}-${row.ledgerAccountCode}`
                }
                label="Revenue by charge type"
                framed={false}
                look="modern"
              />
            ) : (
              <p className="px-5 py-4 text-body text-psp-muted">No charges in the period.</p>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}
