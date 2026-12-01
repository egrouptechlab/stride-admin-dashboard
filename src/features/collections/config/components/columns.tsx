"use client";
import type { DataColumn } from "@/components/data-table/data-table";
import { dateSortValue } from "@/components/data-table/sorting";
import { showTime } from "../../service/components/parts";
import { formatAmount, formatPercent, type FeePlanTier } from "../../service/model";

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

/**
 * A band's amounts as plain columns, one value per cell, for tables that give each band its own
 * row: From, To, Fixed fee, Percent, Minimum and Maximum fee. Rows without a band show a dash.
 */
export function singleBandColumns<T>(
  tierOf: (row: T) => FeePlanTier | null,
  idPrefix = "band",
  /** Column ids (without the prefix) that start hidden behind a "Columns" menu. */
  optional: readonly string[] = []
): DataColumn<T>[] {
  const amount = (value: string | null, empty = "—") =>
    value === null ? empty : formatAmount(value);
  const column = (
    id: string,
    header: string,
    value: (tier: FeePlanTier) => string,
    sort: (tier: FeePlanTier) => string | null
  ): DataColumn<T> => ({
    id: `${idPrefix}-${id}`,
    header,
    optional: optional.includes(id),
    className: "figures text-right tabular-nums whitespace-nowrap",
    cell: (row) => {
      const tier = tierOf(row);
      return tier ? value(tier) : <span className="text-psp-muted">—</span>;
    },
    sortValue: (row) => {
      const tier = tierOf(row);
      const raw = tier ? sort(tier) : null;
      return raw === null ? null : Number(raw);
    },
  });
  return [
    column(
      "from",
      "Payment from",
      (tier) => amount(tier.minAmount, "0"),
      (tier) => tier.minAmount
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

/** How to read a band table, behind its "How bands work" note. */
export const BAND_LEGEND =
  "Each row is one band. A payment in its range pays the fixed fee plus the percentage, between the minimum fee and the cap. The service works out the fee.";

/** The same, for tables that give each band of a plan its own row. */
export const BAND_ROW_LEGEND = BAND_LEGEND;
