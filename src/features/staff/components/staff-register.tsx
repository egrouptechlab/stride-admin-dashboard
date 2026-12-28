"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { History, Mail, Plus, UserCheck, UserCog, UserX, Users } from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { FilterSelect } from "@/components/data-table/list-toolbar";
import { RegisterLayout } from "@/components/data-table/register-layout";
import { RowActions } from "@/components/data-table/row-actions";
import { dateSortValue, withSortValues, type SortValues } from "@/components/data-table/sorting";
import { useClientSort } from "@/components/data-table/use-client-sort";
import { usePagedList } from "@/components/data-table/use-paged-list";
import { DateRangePicker } from "@/components/portal/date-range-picker";
import { Button } from "@/components/ui/button";
import { FormBanner } from "@/components/ui/form-banner";
import { StatusBadge } from "@/components/ui/status-badge";
import { statusLook } from "@/lib/status";
import { formatDateTime } from "@/lib/time";
import { ExportButton } from "@/components/ui/export-button";
import { loadStaffPageAction } from "../actions";
import { exportStaffAction } from "../export-actions";
import {
  CHANNEL_LOOKS,
  STAFF_STATUS_LOOKS,
  type StaffPage,
  type StaffListQuery,
  type StaffView,
} from "../model";
import { StaffDrawer } from "./staff-drawer";
import { StaffFormDialog } from "./staff-form-dialog";

/** identity has no invitation step: its accounts are only active or suspended. */
const statusChoices = (identityMode: boolean) =>
  Object.entries(STAFF_STATUS_LOOKS).filter(([code]) => !identityMode || code !== "PENDING");

const columns: DataColumn<StaffView>[] = [
  {
    id: "name",
    header: "User",
    cell: (row) => (
      <span className="flex flex-col">
        <span className="font-semibold text-psp-ink">{row.name}</span>
        <span className="font-mono text-note text-psp-muted">@{row.username}</span>
      </span>
    ),
  },
  {
    id: "contact",
    header: "Contact",
    cell: (row) =>
      row.email || row.phoneMasked ? (
        <span className="flex flex-col">
          {row.email && <span className="text-note text-psp-ink">{row.email}</span>}
          {row.phoneMasked && (
            <span className="font-mono text-note whitespace-nowrap text-psp-body">
              {row.phoneMasked}
            </span>
          )}
        </span>
      ) : (
        <span className="text-psp-faint">—</span>
      ),
  },
  {
    id: "roles",
    header: "Roles",
    cell: (row) =>
      row.roles.length ? (
        <span className="flex flex-wrap gap-1">
          {row.roles.map((role) => (
            <span
              key={role.code}
              className="rounded-md bg-psp-neutral-soft px-2 py-0.5 text-caption font-semibold text-psp-body"
            >
              {role.name}
            </span>
          ))}
        </span>
      ) : (
        <span className="text-psp-faint">No roles</span>
      ),
  },
  {
    id: "backOffice",
    header: "Back office",
    cell: (row) => {
      const look = statusLook(CHANNEL_LOOKS, row.backOffice);
      return <StatusBadge tone={look.tone}>{look.label}</StatusBadge>;
    },
  },
  {
    id: "status",
    header: "Account",
    cell: (row) => {
      const look = statusLook(STAFF_STATUS_LOOKS, row.status);
      return (
        <span className="flex flex-wrap items-center gap-1">
          <StatusBadge tone={look.tone} dot>
            {look.label}
          </StatusBadge>
          {row.locked && <StatusBadge tone="danger">Locked</StatusBadge>}
          {row.passwordChangeRequired && <StatusBadge tone="info">New password due</StatusBadge>}
        </span>
      );
    },
  },
  {
    id: "created",
    header: "Created",
    cell: (row) => (
      <span className="flex flex-col whitespace-nowrap">
        <span>{formatDateTime(row.createdAt)}</span>
        {row.createdBy && <span className="text-note text-psp-body">by {row.createdBy.name}</span>}
      </span>
    ),
  },
  {
    id: "updated",
    header: "Last changed",
    cell: (row) => (
      <span className="whitespace-nowrap text-psp-body">{formatDateTime(row.updatedAt)}</span>
    ),
  },
];

/** Sorts the rows on screen; the API pages the list in its own order and takes no sort. */
const SORT_VALUES: SortValues<StaffView> = {
  name: (row) => row.name,
  status: (row) => statusLook(STAFF_STATUS_LOOKS, row.status).label,
  created: (row) => dateSortValue(row.createdAt),
  updated: (row) => dateSortValue(row.updatedAt),
};
const sortable = withSortValues(SORT_VALUES, columns);

/**
 * Staff accounts (`backoffice.staff.manage`): who can use the back office, with which platform roles, and
 * whether their access is suspended or blocked. Opening a row shows its details and actions.
 */
export function StaffRegister({
  initial,
  initialQuery,
  selfId,
  canExport,
  identityMode = false,
  showHistory = true,
}: {
  initial: StaffPage;
  initialQuery: StaffListQuery;
  selfId: number;
  /** Whether the viewer may export the list (backoffice.report.view). */
  canExport: boolean;
  identityMode?: boolean;
  /** Whether the drawer shows the account's History (audit rows). */
  showHistory?: boolean;
}) {
  const list = usePagedList(initial, initialQuery, loadStaffPageAction);
  const [opened, setOpened] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState("");
  const { query } = list;
  const page = list.data as StaffPage;
  const { rows, sorting } = useClientSort(page.items, sortable);
  const router = useRouter();
  const changed = (message: string) => {
    setNotice(message);
    void list.refresh();
  };
  return (
    <>
      <RegisterLayout
        stats={[
          {
            icon: Users,
            value: Object.values(page.totals ?? {}).reduce((a, b) => a + b, 0),
            label: "Users",
          },
          {
            icon: UserCheck,
            value: page.totals?.ACTIVE ?? 0,
            label: "Active",
            tone: "success",
            active: query.status === "ACTIVE",
          },
          ...(identityMode
            ? []
            : [
                {
                  icon: Mail,
                  value: page.totals?.PENDING ?? 0,
                  label: "Invited",
                  tone: "warning" as const,
                  active: query.status === "PENDING",
                },
              ]),
          {
            icon: UserX,
            value: page.totals?.SUSPENDED ?? 0,
            label: "Suspended",
            tone: "danger",
            active: query.status === "SUSPENDED",
          },
        ]}
        banner={<FormBanner tone="success">{notice}</FormBanner>}
        toolbar={{
          search: {
            value: query.search ?? "",
            onChange: (search) => list.filter({ search }),
            label: "Search users",
            // Identity matches the start of the username only (an indexed prefix search).
            placeholder: identityMode ? "Username starts with…" : "Name, username or email",
          },
          filters: (
            <>
              <FilterSelect
                label="Status"
                value={query.status ?? ""}
                onChange={(status) => list.filter({ status: status || undefined })}
              >
                <option value="">Any status</option>
                {statusChoices(identityMode).map(([code, look]) => (
                  <option key={code} value={code}>
                    {look.label}
                  </option>
                ))}
              </FilterSelect>
              <DateRangePicker
                compact
                clearable
                value={{ from: query.fromDay ?? "", to: query.toDay ?? "" }}
                hint="created on, East Africa Time"
                busy={list.loading}
                onChange={(range) =>
                  list.filter({ fromDay: range.from || undefined, toDay: range.to || undefined })
                }
              />
            </>
          ),
          actions: (
            <>
              <Button size="lg" className="h-11 px-4" onClick={() => setCreating(true)}>
                <Plus aria-hidden="true" />
                New user
              </Button>
              <ExportButton
                exportAction={() => exportStaffAction(query)}
                disabled={!canExport}
                iconOnly
              />
            </>
          ),
        }}
        table={
          <DataTable
            framed={false}
            look="modern"
            label="Users"
            columns={sortable}
            {...sorting}
            rows={rows}
            getRowId={(row) => row.id}
            loading={list.loading}
            error={list.error || undefined}
            filtered={Boolean(query.search || query.status || query.fromDay)}
            onRetry={list.refresh}
            onRowOpen={(row) => setOpened(row.id)}
            openButton={false}
            rowActions={(row) => (
              <RowActions
                label={row.name}
                actions={[
                  { label: "Open account", icon: UserCog, onSelect: () => setOpened(row.id) },
                  {
                    label: "See their audit trail",
                    icon: History,
                    onSelect: () => router.push(`/audit?user_account_id=${row.id}`),
                  },
                ]}
              />
            )}
          />
        }
        pagination={
          <Pagination
            layout="centered"
            page={page.page}
            pageSize={page.pageSize as PageSize}
            totalItems={page.totalItems}
            onPageChange={(next) => list.filter({ page: next }, false)}
            onPageSizeChange={(pageSize) => list.filter({ pageSize })}
            hint="Open a row to manage the account"
          />
        }
      />
      <StaffFormDialog
        open={creating}
        onClose={() => setCreating(false)}
        onSaved={(message) => {
          setCreating(false);
          changed(message);
        }}
      />
      <StaffDrawer
        identityMode={identityMode}
        showHistory={showHistory}
        staffId={opened}
        selfId={selfId}
        onClose={() => setOpened(null)}
        onChanged={changed}
      />
    </>
  );
}
