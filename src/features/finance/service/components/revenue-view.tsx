"use client";
import { Handshake, Landmark, Receipt, Stamp, Wallet } from "lucide-react";
import { PeriodStatement } from "@/components/dashboard/period-statement";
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
import { TABLE } from "@/components/ui/table-styles";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { loadRevenueAction } from "../actions";
import { ACCOUNT_TYPE_LABELS, isNegativeAmount, label, type RevenueReport } from "../model";
import { Amount, showTime } from "./cells";

const { head, cell } = TABLE;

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
              <div className="overflow-x-auto">
                <table className="w-full text-body">
                  <thead className={head}>
                    <tr>
                      <th className={cell}>Currency</th>
                      <th className={cn(cell, "text-right")}>Fee revenue</th>
                      <th className={cn(cell, "text-right")}>Provider fees</th>
                      <th className={cn(cell, "text-right")}>Net revenue</th>
                      <th className={cn(cell, "text-right")}>Excise duty</th>
                      <th className={cn(cell, "text-right")}>Partner commission</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.totals.map((row) => (
                      <tr key={row.currency} className="border-t border-psp-divider">
                        <td className={cn(cell, "font-mono font-semibold")}>{row.currency}</td>
                        <td className={cn(cell, "text-right")}>
                          <Amount amount={row.feeRevenue} currency={row.currency} />
                        </td>
                        <td className={cn(cell, "text-right")}>
                          <Amount amount={row.providerFeeExpense} currency={row.currency} />
                        </td>
                        <td className={cn(cell, "text-right")}>
                          <Amount amount={row.netRevenue} currency={row.currency} strong problem />
                        </td>
                        <td className={cn(cell, "text-right")}>
                          <Amount amount={row.exciseDuty} currency={row.currency} />
                        </td>
                        <td className={cn(cell, "text-right")}>
                          <Amount amount={row.partnerCommission} currency={row.currency} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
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
              <div className="overflow-x-auto">
                <table className="w-full text-body">
                  <thead className={head}>
                    <tr>
                      <th className={cell}>Charge type</th>
                      <th className={cell}>Service</th>
                      <th className={cell}>Ledger account</th>
                      <th className={cn(cell, "text-right")}>Charges</th>
                      <th className={cn(cell, "text-right")}>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.byChargeType.map((row) => (
                      <tr
                        key={`${row.currency}-${row.sourceSystem}-${row.chargeTypeId}-${row.ledgerAccountCode}`}
                        className="border-t border-psp-divider"
                      >
                        <td className={cn(cell, "font-semibold text-psp-ink")}>
                          #{row.chargeTypeId}
                        </td>
                        <td className={cell}>{row.sourceSystem ?? "—"}</td>
                        <td className={cell}>
                          {label(ACCOUNT_TYPE_LABELS, row.ledgerAccountCode)}
                        </td>
                        <td className={cn(cell, "figures text-right")}>
                          {row.count.toLocaleString("en-GB")}
                        </td>
                        <td className={cn(cell, "text-right")}>
                          <Amount amount={row.amount} currency={row.currency} strong />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="px-5 py-4 text-body text-psp-muted">No charges in the period.</p>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}
