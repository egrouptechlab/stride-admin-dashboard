"use client";
import type { DataColumn } from "@/components/data-table/data-table";
import { dateSortValue } from "@/components/data-table/sorting";
import type { ServiceRead } from "../../service/api";
import { showTime } from "../../service/components/parts";
import { formatAmount, formatPercent, type FeePlanTier } from "../../service/model";
import { sortBands } from "../model";

/** "Created" and "Last updated" columns, in East Africa Time, sortable. */
export function dateColumns<T>(
  created: (row: T) => string | null | undefined,
  updated: (row: T) => string | null | undefined,
  /** Headers, when a row joins several records and plain "Created" would be ambiguous. */
  headers: { created: string; updated: string } = { created: "Created", updated: "Last updated" }
): DataColumn<T>[] {
  const cell = (value: string | null | undefined) => (
    <span className="whitespace-nowrap text-note text-psp-body">
      {value ? showTime(value) : "—"}
    </span>
  );
  return [
    {
      id: "created",
      header: headers.created,
      cell: (row) => cell(created(row)),
      sortValue: (row) => dateSortValue(created(row) ?? null),
    },
    {
      id: "updated",
      header: headers.updated,
      cell: (row) => cell(updated(row)),
      sortValue: (row) => dateSortValue(updated(row) ?? null),
    },
  ];
}

const LINE = "h-5 whitespace-nowrap leading-5";

/**
 * A fee plan's bands as amount columns: From, To, Fixed fee, Percent, Minimum and Maximum fee.
 * Each cell lists one line per band, lowest amounts first, so a band reads across the row. The
 * plan's currency shows in its own column; amounts here are whole units without it.
 */
export function bandAmountColumns<T>(
  bandsOf: (row: T) => ServiceRead<FeePlanTier[]> | undefined,
  idPrefix = "band"
): DataColumn<T>[] {
  const lines = (row: T) => {
    const read = bandsOf(row);
    return read?.ok ? sortBands(read.data) : [];
  };
  const column = (
    id: string,
    header: string,
    value: (tier: FeePlanTier) => string,
    sort: (tier: FeePlanTier) => string | null,
    first = false
  ): DataColumn<T> => ({
    id: `${idPrefix}-${id}`,
    header,
    className: "text-right",
    cell: (row) => {
      const read = bandsOf(row);
      if (!read) return <span className="text-psp-muted">—</span>;
      if (!read.ok)
        return first ? (
          <span className="text-note text-psp-danger">Couldn&apos;t read bands</span>
        ) : (
          <span className="text-psp-muted">—</span>
        );
      if (read.data.length === 0)
        return first ? (
          <span className="whitespace-nowrap text-note font-semibold text-psp-warning">
            No bands
          </span>
        ) : (
          <span className="text-psp-muted">—</span>
        );
      return (
        <ul className="figures flex flex-col gap-1 text-note tabular-nums">
          {lines(row).map((tier) => (
            <li key={tier.id} className={LINE}>
              {value(tier)}
            </li>
          ))}
        </ul>
      );
    },
    sortValue: (row) => {
      const first = lines(row)[0];
      const raw = first ? sort(first) : null;
      return raw === null ? null : Number(raw);
    },
  });
  const amount = (value: string | null, empty = "—") =>
    value === null ? empty : formatAmount(value);
  return [
    column(
      "from",
      "Payment from",
      (tier) => amount(tier.minAmount, "0"),
      (tier) => tier.minAmount,
      true
    ),
    column(
      "to",
      "Payment up to",
      (tier) => amount(tier.maxAmount, "and above"),
      (tier) => tier.maxAmount
    ),
    column(
      "fixed",
      "Fixed fee",
      (tier) => amount(tier.fixedFee),
      (tier) => tier.fixedFee
    ),
    column(
      "percent",
      "Percentage fee",
      (tier) => formatPercent(tier.feePercent),
      (tier) => tier.feePercent
    ),
    column(
      "minFee",
      "Minimum fee",
      (tier) => amount(tier.minFee),
      (tier) => tier.minFee
    ),
    column(
      "maxFee",
      "Maximum fee (cap)",
      (tier) => amount(tier.maxFee, "No cap"),
      (tier) => tier.maxFee
    ),
  ];
}

/** The line under a band table's toolbar that says how to read a band. */
export const BAND_LEGEND =
  "Each line is one band. A payment between “Payment from” and “Payment up to” is charged the fixed fee plus the percentage fee, never less than the minimum fee and never more than the cap. The service picks the band and works out the fee.";
