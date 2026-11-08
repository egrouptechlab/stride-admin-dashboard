import Link from "next/link";
import { ChevronRight, MapPin } from "lucide-react";
import type { LookupTable } from "../schemas";
import type { Option } from "./config";

const step =
  "font-medium text-creaw-body underline-offset-[3px] hover:text-primary hover:underline";
const here = "font-semibold text-creaw-ink";

/**
 * Kenya › county › sub-county trail for the geography tables. `parent` is the
 * county (on the sub-county list) or sub-county (on the ward list) being viewed.
 */
export function GeoBreadcrumb({
  table,
  parent,
  counties,
}: {
  table: LookupTable;
  parent: { id: number; name: string; parentId: number | null } | null;
  counties: Option[];
}) {
  const level = table === "ward" ? "Wards" : table === "sub_county" ? "Sub-counties" : "Counties";
  return (
    <nav
      aria-label="Geography breadcrumb"
      className="flex flex-wrap items-center gap-2 rounded-xl border border-creaw-line bg-white px-4 py-2.5 text-[13.5px]"
    >
      <MapPin aria-hidden="true" size={16} className="text-primary" />
      {table === "county" ? (
        <span className={here}>Kenya</span>
      ) : (
        <Link href="/admin/lookups/county" className={step}>
          Kenya
        </Link>
      )}
      {(table === "sub_county" || table === "ward") && (
        <>
          <ChevronRight aria-hidden="true" size={14} className="text-creaw-faint" />
          {table === "ward" && parent?.parentId ? (
            <Link href={`/admin/lookups/sub_county?countyId=${parent.parentId}`} className={step}>
              {counties.find((row) => row.id === parent.parentId)?.name ?? "County"}
            </Link>
          ) : (
            <span className={table === "sub_county" ? here : step}>
              {table === "sub_county" ? (parent?.name ?? "All counties") : "All counties"}
            </span>
          )}
        </>
      )}
      {table === "ward" && (
        <>
          <ChevronRight aria-hidden="true" size={14} className="text-creaw-faint" />
          <span className={here}>{parent?.name ?? "All sub-counties"}</span>
        </>
      )}
      <span className="ml-auto rounded-full bg-creaw-orange-soft px-2.5 py-0.5 text-[12px] font-semibold text-primary">
        {level}
      </span>
    </nav>
  );
}
