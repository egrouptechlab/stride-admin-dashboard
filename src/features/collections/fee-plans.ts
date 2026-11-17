/**
 * Fee plan band rules (spec COL-07; contract → Collection fee plans), shared by the form, its action
 * and the mock BFF. The portal checks a plan's shape; fees themselves are calculated only by the
 * collection service.
 */
import { formatMoney } from "@/lib/money";

/** A band as typed: whole-unit money strings; blank max amount or max fee means no upper end. */
export interface BandInput {
  minAmount: string;
  maxAmount: string;
  fixedFee: string;
  percentBps: string;
  minFee: string;
  maxFee: string;
}

export interface BandProblem {
  /** The band's position, or -1 for the plan as a whole. */
  index: number;
  field: keyof BandInput | "bands";
  message: string;
}

const WHOLE = /^\d+$/;
const MONEY_MESSAGE = "Whole units, e.g. 25";

/** Why a plan's bands can't be saved; empty when they can. */
export function bandProblems(bands: readonly BandInput[]): BandProblem[] {
  if (!bands.length) return [{ index: -1, field: "bands", message: "Add at least one band" }];
  const problems: BandProblem[] = [];
  bands.forEach((band, index) => {
    const add = (field: keyof BandInput, message: string) =>
      problems.push({ index, field, message });
    for (const field of ["minAmount", "fixedFee", "minFee"] as const)
      if (!WHOLE.test(band[field].trim())) add(field, MONEY_MESSAGE);
    for (const field of ["maxAmount", "maxFee"] as const)
      if (band[field].trim() && !WHOLE.test(band[field].trim())) add(field, MONEY_MESSAGE);
    const bps = band.percentBps.trim();
    if (!WHOLE.test(bps) || Number(bps) > 10000)
      add("percentBps", "0 to 10000 basis points (100%)");
    if (WHOLE.test(band.minAmount.trim()) && WHOLE.test(band.maxAmount.trim()))
      if (BigInt(band.maxAmount.trim()) < BigInt(band.minAmount.trim()))
        add("maxAmount", "At least the minimum amount");
    if (WHOLE.test(band.minFee.trim()) && WHOLE.test(band.maxFee.trim()))
      if (BigInt(band.maxFee.trim()) < BigInt(band.minFee.trim()))
        add("maxFee", "At least the minimum fee");
  });

  // One band per starting amount, and no overlapping ranges (blank max = no upper end).
  const ranges = bands
    .map((band, index) => ({ index, min: band.minAmount.trim(), max: band.maxAmount.trim() }))
    .filter((range) => WHOLE.test(range.min) && (!range.max || WHOLE.test(range.max)));
  ranges.forEach((range, position) => {
    for (const earlier of ranges.slice(0, position)) {
      if (BigInt(range.min) === BigInt(earlier.min)) {
        problems.push({
          index: range.index,
          field: "minAmount",
          message: "Another band starts at this amount",
        });
        return;
      }
      const startsBeforeEnd = (a: typeof range, b: typeof range) =>
        !b.max || BigInt(a.min) <= BigInt(b.max);
      if (startsBeforeEnd(range, earlier) && startsBeforeEnd(earlier, range)) {
        problems.push({ index: range.index, field: "minAmount", message: "Overlaps another band" });
        return;
      }
    }
  });
  return problems;
}

/** Basis points as a percentage: 150 → "1.50%". */
export const formatBps = (bps: number) => `${(bps / 100).toFixed(2)}%`;

/** A band's fee in words: "KES 50 + 1.50% · fee KES 20–KES 500", or "Free". */
export function bandSummary(
  band: { fixedFee: string; percentBps: number; minFee: string; maxFee: string | null },
  currency: string
) {
  const parts = [];
  if (band.fixedFee !== "0") parts.push(formatMoney(band.fixedFee, currency));
  if (band.percentBps) parts.push(formatBps(band.percentBps));
  const caps =
    band.minFee !== "0" || band.maxFee
      ? ` · fee ${formatMoney(band.minFee, currency)}–${band.maxFee ? formatMoney(band.maxFee, currency) : "no max"}`
      : "";
  return `${parts.join(" + ") || "Free"}${caps}`;
}
