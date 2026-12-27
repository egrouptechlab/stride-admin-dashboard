import { Wallet } from "lucide-react";
import { PeriodStatement, type StatementFigure } from "@/components/dashboard/period-statement";
import type { ServiceRead } from "@/features/collections/service/api";
import { ServiceErrorNotice } from "@/features/collections/service/components/parts";
import { addMoney, formatMoney } from "@/lib/money";
import type { MerchantBalance } from "../model";

const amount = (value: string | null, currency: string) =>
  value === null ? "—" : formatMoney(value, currency);

/** `available` plus `reserved`: the ledger's true balance, not just what the merchant can draw on now. */
function actualAmount(balance: MerchantBalance): string {
  if (balance.available === null || balance.reserved === null) return "—";
  const total = addMoney(balance.available, balance.reserved);
  return total === null ? "—" : formatMoney(total, balance.currencyCode);
}

function figures(balances: readonly MerchantBalance[]): StatementFigure[] {
  return balances.map((balance) => ({
    id: balance.currencyCode,
    icon: Wallet,
    hue: "blue",
    label: `${balance.currencyCode} available balance`,
    value: amount(balance.available, balance.currencyCode),
    note: `${actualAmount(balance)} actual balance`,
  }));
}

/**
 * The merchant's balance by currency (MER-01), as the design's period-figure cards: the available
 * balance they can draw on now leads each card, the actual balance behind it (available plus
 * reserved) sits in the note, exactly as Finance's own balance cards show available and reserved.
 */
export function BalanceCards({ balances }: { balances: ServiceRead<MerchantBalance[]> }) {
  if (!balances.ok) return <ServiceErrorNotice error={balances.error} />;
  if (balances.data.length === 0)
    return <p className="text-body text-psp-muted">No balance yet: nothing has settled.</p>;
  return <PeriodStatement compact label="Balance" figures={figures(balances.data)} />;
}
