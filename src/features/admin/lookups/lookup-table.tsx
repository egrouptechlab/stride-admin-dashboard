import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { DataColumn } from "@/components/data-table/data-table";
import { StatusBadge } from "@/components/ui/status-badge";
import { cn } from "@/lib/utils";
import type { LookupView } from "../api";
import type { LookupTable } from "../schemas";
import { isGeoTable, labelFor, lookupConfig, type Option } from "./config";

/** A row is active when it is neither deleted nor switched off. */
export const isActiveRow = (row: LookupView) => !row.is_deleted && row.status === "ACTIVE";

/** A row's state in words: Active, Inactive, or Deleted (restorable). */
export const rowState = (row: LookupView) =>
  row.is_deleted ? "Deleted" : row.status === "ACTIVE" ? "Active" : "Inactive";

/** Counties open their sub-counties and sub-counties their wards. */
export const isDrillable = (table: LookupTable) => isGeoTable(table) && table !== "ward";

/** Link from a county to its sub-counties, or a sub-county to its wards. */
export function drillHref(table: LookupTable, row: LookupView, parentId: number | undefined) {
  if (table === "county") return `/admin/lookups/sub_county?countyId=${row.id}`;
  return `/admin/lookups/ward?subCountyId=${row.id}&countyId=${parentId ?? row.county_id}`;
}

/**
 * The table's columns from its lookup config, in the users table's design: the first
 * column bold (a drill-down link for counties and sub-counties), then a status badge.
 * Every column sorts by the text it shows.
 */
export function lookupColumns(
  table: LookupTable,
  {
    parentId,
    hideParent = false,
    counties,
    subCounties,
    pillars,
    activityTypes,
  }: {
    parentId: number | undefined;
    /** Leave out the parent column (county or sub-county) when every row shares it. */
    hideParent?: boolean;
    counties: Option[];
    subCounties: Option[];
    pillars: Option[];
    activityTypes: Option[];
  }
): DataColumn<LookupView>[] {
  const label = (row: LookupView, key: string) =>
    labelFor(row, key, counties, subCounties, pillars, activityTypes);
  const muted = (row: LookupView) => (isActiveRow(row) ? "" : "text-[#A39A92]");
  const parentKey = table === "sub_county" ? "county_id" : table === "ward" ? "sub_county_id" : "";
  const columns = lookupConfig[table].columns.filter(
    (column) => column.key !== "status" && !(hideParent && column.key === parentKey)
  );
  return [
    ...columns.map<DataColumn<LookupView>>((column, index) => ({
      id: column.key,
      header: column.label,
      sortValue: (row) => {
        const text = label(row, column.key);
        return text === "—" ? null : text;
      },
      cell: (row) => {
        const text = label(row, column.key);
        if (column.key === "institution_type" && text !== "—")
          return (
            <span className="whitespace-nowrap rounded-md bg-creaw-orange-soft px-2 py-0.5 text-[12.5px] font-medium text-[#8A3F20]">
              {text}
            </span>
          );
        if (index > 0)
          return (
            <span
              className={cn(
                "block max-w-[340px] truncate text-[13.5px] text-creaw-ink-soft",
                muted(row)
              )}
              title={text}
            >
              {text}
            </span>
          );
        if (isDrillable(table))
          return (
            <Link
              href={drillHref(table, row, parentId)}
              className={cn(
                "inline-flex items-center gap-1 whitespace-nowrap font-semibold text-creaw-ink underline decoration-creaw-line-strong underline-offset-[3px] hover:text-primary hover:decoration-primary",
                muted(row)
              )}
            >
              {text}
              <ChevronRight aria-hidden="true" size={15} className="text-creaw-faint" />
            </Link>
          );
        return <span className={cn("whitespace-nowrap font-semibold", muted(row))}>{text}</span>;
      },
    })),
    {
      id: "active",
      header: "Status",
      sortValue: (row) => (row.is_deleted ? 2 : row.status === "ACTIVE" ? 0 : 1),
      cell: (row) => (
        <StatusBadge
          dot
          tone={isActiveRow(row) ? "success" : row.is_deleted ? "warning" : "neutral"}
        >
          {rowState(row)}
        </StatusBadge>
      ),
    },
  ];
}
