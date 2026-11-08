"use client";
import { isPillarShown } from "@/components/portal/pillars";
import { useClientPaging } from "@/components/data-table/use-client-paging";
import { useClientSort } from "@/components/data-table/use-client-sort";
import { useActionSubmit } from "@/components/ui/use-action-submit";
import { FormBanner } from "@/components/ui/form-banner";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BadgeCheck,
  Briefcase,
  Building2,
  CalendarClock,
  ChevronRight,
  CircleOff,
  Database,
  HandCoins,
  History,
  Layers,
  ListOrdered,
  MapPin,
  Pencil,
  Plus,
  Power,
  PowerOff,
  Scale,
  Shapes,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/data-table/data-table";
import { ListStats } from "@/components/data-table/list-stats";
import { ListToolbar, toolbarSelectClass } from "@/components/data-table/list-toolbar";
import { Pagination } from "@/components/data-table/pagination";
import { RowActions, type RowAction } from "@/components/data-table/row-actions";
import { ExportButton } from "@/components/ui/export-button";
import { SegmentedNav } from "@/components/ui/segmented-filter";
import { formatDate } from "@/lib/format";
import type { LookupView } from "./api";
import type { LookupTable } from "./schemas";
import {
  createLookupAction,
  exportLookupAction,
  setLookupActiveAction,
  updateLookupAction,
} from "./lookup-actions";
import { isGeoTable, labelFor, lookupConfig, lookupTabs, type Option } from "./lookups/config";
import { GeoBreadcrumb } from "./lookups/geo-breadcrumb";
import { LookupEntryDialog, ToggleActiveDialog } from "./lookups/lookup-dialogs";
import { drillHref, isActiveRow, isDrillable, lookupColumns } from "./lookups/lookup-table";

type Modal = { kind: "add" } | { kind: "edit" | "toggle"; row: LookupView } | null;

/** Each category's icon in the tray. */
const tabIcons: Partial<Record<LookupTable, LucideIcon>> = {
  county: MapPin,
  pillar: Layers,
  donor: HandCoins,
  business_sector: Briefcase,
  case_type: Scale,
  partner_institution: Building2,
  activity_type_definition: Shapes,
  activity_topic: ListOrdered,
};

/**
 * The reference-data screen for one lookup table: categories, the table's figures, then
 * the list with search, a status filter, selection for export and a menu per row. Search,
 * filters and paging run in the browser over the rows the page loaded; every change goes
 * through a Server Action and then refreshes the route.
 */
export function LookupContent({
  table,
  rows,
  parent,
  counties,
  subCounties,
  pillars,
  activityTypes = [],
  canViewAudit = false,
  canExport = false,
}: {
  table: LookupTable;
  rows: LookupView[];
  /** The county or sub-county whose children are listed, for geography drill-down. */
  parent: { id: number; name: string; parentId: number | null } | null;
  counties: Option[];
  subCounties: Option[];
  pillars: Option[];
  activityTypes?: Option[];
  canViewAudit?: boolean;
  canExport?: boolean;
}) {
  const router = useRouter();
  const config = lookupConfig[table];
  const isGeo = isGeoTable(table);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [checked, setChecked] = useState<ReadonlySet<string | number>>(new Set());
  const [modal, setModal] = useState<Modal>(null);
  const [feedback, setFeedback] = useState("");
  const { busy, error, run, clearError } = useActionSubmit((message) => {
    setFeedback(message);
    setModal(null);
    router.refresh();
  });

  const parentId = parent?.id;
  const columns = useMemo(
    () =>
      lookupColumns(table, {
        parentId,
        // Inside one county or sub-county, every row shares it; the trail already names it.
        hideParent: parentId !== undefined,
        counties,
        subCounties,
        pillars,
        activityTypes,
      }),
    [table, parentId, counties, subCounties, pillars, activityTypes]
  );
  const needle = query.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      rows.filter(
        (row) =>
          (!needle ||
            config.columns.some((column) =>
              labelFor(row, column.key, counties, subCounties, pillars, activityTypes)
                .toLowerCase()
                .includes(needle)
            )) &&
          (status === "all" ||
            (status === "active" && isActiveRow(row)) ||
            (status === "inactive" && !row.is_deleted && row.status !== "ACTIVE") ||
            (status === "deleted" && row.is_deleted))
      ),
    [rows, needle, status, config.columns, counties, subCounties, pillars, activityTypes]
  );
  const { rows: sorted, sorting } = useClientSort(filtered, columns);
  // Reference lists are short, so a page holds 25 rows.
  const { pageRows, pager, resetPage } = useClientPaging(sorted, 25);

  const active = rows.filter(isActiveRow).length;
  const lastUpdated = rows.reduce<string | null>(
    (latest, row) =>
      row.updated_at && (!latest || row.updated_at > latest) ? row.updated_at : latest,
    null
  );
  const stats = [
    { icon: Database, value: rows.length, label: `${config.label} in total` },
    { icon: BadgeCheck, value: active, label: "Active" },
    { icon: CircleOff, value: rows.length - active, label: "Inactive or deleted" },
    {
      icon: CalendarClock,
      value: lastUpdated ? formatDate(lastUpdated) : "—",
      label: "Last updated",
    },
  ];

  const open = (next: Modal) => {
    clearError();
    setModal(next);
  };
  function saveEntry(values: Record<string, unknown>) {
    if (modal?.kind === "edit") {
      void run(updateLookupAction({ table, id: modal.row.id, values }), "Entry saved.");
      return;
    }
    // New geographic children always belong to the parent being viewed.
    if (table === "sub_county" && parent) values.county_id = parent.id;
    if (table === "ward" && parent) values.sub_county_id = parent.id;
    void run(createLookupAction({ table, values }), `${config.singular} added.`);
  }
  /** Filter changes clear the selection and start again from the first page. */
  const refilter =
    <T,>(setter: (value: T) => void) =>
    (value: T) => {
      setter(value);
      setChecked(new Set());
      resetPage();
    };

  const needsParent = (table === "sub_county" || table === "ward") && !parent;
  const exportIds = checked.size
    ? filtered.filter((row) => checked.has(row.id)).map((row) => row.id)
    : filtered.map((row) => row.id);
  const rowActions = (row: LookupView): RowAction[] => [
    { label: "Edit", icon: Pencil, disabled: busy, onSelect: () => open({ kind: "edit", row }) },
    ...(isDrillable(table)
      ? [
          {
            label: table === "county" ? "Open sub-counties" : "Open wards",
            icon: ChevronRight,
            onSelect: () => router.push(drillHref(table, row, parent?.id)),
          },
        ]
      : []),
    {
      label: "View history",
      icon: History,
      disabled: !canViewAudit,
      onSelect: () => router.push(`/audit?module=${table}&targetId=${row.id}`),
    },
    isActiveRow(row)
      ? {
          label: "Deactivate",
          icon: PowerOff,
          destructive: true,
          disabled: busy,
          onSelect: () => open({ kind: "toggle", row }),
        }
      : {
          label: row.is_deleted ? "Restore" : "Reactivate",
          icon: Power,
          disabled: busy,
          onSelect: () => open({ kind: "toggle", row }),
        },
  ];

  return (
    <div className="space-y-5">
      <SegmentedNav
        label="Lookup categories"
        items={lookupTabs.map((tab) => ({
          href: `/admin/lookups/${tab.table}`,
          label: tab.label,
          icon: tabIcons[tab.table],
          current: table === tab.table || (isGeo && tab.table === "county"),
        }))}
      />
      <div className="flex flex-col gap-1">
        <h2 className="font-heading text-[26px] font-bold leading-tight">
          {parent ? `${parent.name} · ${config.label.toLowerCase()}` : config.label}
        </h2>
        <p className="text-[14.5px] text-creaw-body">{config.subtitle}</p>
      </div>
      {isGeo && <GeoBreadcrumb table={table} parent={parent} counties={counties} />}
      <ListStats items={stats} />
      <FormBanner tone="success">{feedback}</FormBanner>
      <ListToolbar
        search={{
          value: query,
          label: `Search ${config.label.toLowerCase()}`,
          placeholder: `Search ${config.label.toLowerCase()}`,
          onChange: refilter(setQuery),
        }}
        filters={
          <label>
            <span className="sr-only">Status</span>
            <select
              value={status}
              onChange={(event) => refilter(setStatus)(event.target.value)}
              className={toolbarSelectClass}
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="deleted">Deleted</option>
            </select>
          </label>
        }
        actions={
          <>
            {canExport && (
              <ExportButton
                label={checked.size ? `Export ${checked.size} selected` : "Export CSV"}
                exportAction={() =>
                  exportLookupAction({ table, parentId: parent?.id, ids: exportIds })
                }
              />
            )}
            <Button
              disabled={busy || needsParent}
              title={
                needsParent
                  ? `Open a ${table === "ward" ? "sub-county" : "county"} first to add to it`
                  : undefined
              }
              onClick={() => open({ kind: "add" })}
            >
              <Plus />
              Add {config.singular}
            </Button>
          </>
        }
      />
      {needsParent && (
        <p className="text-[13.5px] text-creaw-faint">
          Showing every {config.singular}. Open a {table === "ward" ? "sub-county" : "county"} to
          add one under it.
        </p>
      )}
      <section className="overflow-hidden rounded-2xl border border-creaw-line bg-white">
        {checked.size > 0 && (
          <div
            role="status"
            className="flex items-center gap-3 border-b border-[#F0CDBB] bg-creaw-orange-soft px-5 py-2.5 text-[13.5px]"
          >
            <span className="font-semibold text-primary">{checked.size} selected</span>
            <button
              type="button"
              onClick={() => setChecked(new Set())}
              className="font-semibold text-creaw-body underline-offset-2 hover:underline"
            >
              Clear selection
            </button>
          </div>
        )}
        <DataTable
          framed={false}
          look="modern"
          label={config.label}
          columns={columns}
          rows={pageRows}
          getRowId={(row) => row.id}
          selectedIds={checked}
          onSelectionChange={setChecked}
          rowLabel={(row) => row.name}
          filtered={rows.length > 0 && filtered.length === 0}
          sort={sorting.sort}
          onSortChange={refilter(sorting.onSortChange)}
          rowActions={(row) => <RowActions label={row.name} actions={rowActions(row)} />}
        />
        <div className="border-t border-creaw-divider px-5">
          <Pagination layout="centered" {...pager} />
        </div>
      </section>
      {table === "pillar" && isPillarShown("leadership") && (
        <p className="rounded-xl border border-creaw-line bg-white p-4 text-sm text-creaw-body">
          Leadership has a pillar row but no pipeline yet. Configure its pathway under Pipeline
          config.
        </p>
      )}
      <LookupEntryDialog
        open={modal?.kind === "add" || modal?.kind === "edit"}
        table={table}
        entry={modal?.kind === "edit" ? modal.row : null}
        parentName={parent?.name}
        counties={counties}
        pillars={pillars}
        activityTypes={activityTypes}
        busy={busy}
        error={error}
        onClose={() => setModal(null)}
        onSubmit={saveEntry}
      />
      <ToggleActiveDialog
        entry={modal?.kind === "toggle" ? modal.row : null}
        busy={busy}
        error={error}
        onClose={() => setModal(null)}
        onConfirm={(row) =>
          void run(
            setLookupActiveAction({
              table,
              id: row.id,
              active: !isActiveRow(row),
              deleted: row.is_deleted,
            }),
            isActiveRow(row) ? "Entry deactivated." : "Entry reactivated."
          )
        }
      />
    </div>
  );
}
