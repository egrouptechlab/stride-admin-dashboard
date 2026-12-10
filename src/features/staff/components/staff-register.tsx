"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { History, Mail, Plus, UserCheck, UserCog, UserX, Users } from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { FilterSelect } from "@/components/data-table/list-toolbar";
import { RegisterLayout } from "@/components/data-table/register-layout";
import { RowActions } from "@/components/data-table/row-actions";
import { serverSortable } from "@/components/data-table/sorting";
import { SegmentedFilter } from "@/components/ui/segmented-filter";
import { usePagedList } from "@/components/data-table/use-paged-list";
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
  STAFF_SORT_FIELDS,
  STAFF_STATUS_LOOKS,
  type RoleOption,
  type StaffPage,
  type StaffListQuery,
  type StaffView,
} from "../model";
import { StaffDrawer } from "./staff-drawer";
import { StaffFormDialog } from "./staff-form-dialog";

const STATUS_CHIPS = [
  { label: "All", value: undefined },
  { label: "Active", value: "ACTIVE" },
  { label: "Invited", value: "PENDING" },
  { label: "Suspended", value: "SUSPENDED" },
] as const;

const columns: DataColumn<StaffView>[] = [
  {
    id: "name",
    header: "Staff member",
    cell: (row) => (
      <span className="flex flex-col">
        <span className="font-semibold text-psp-ink">{row.name}</span>
        <span className="text-note text-psp-muted">
          <span className="font-mono">@{row.username}</span>
          {row.email ? ` · ${row.email}` : ""}
        </span>
      </span>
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
        <StatusBadge tone={look.tone} dot>
          {look.label}
        </StatusBadge>
      );
    },
  },
  {
    id: "updated",
    header: "Last changed",
    cell: (row) => (
      <span className="whitespace-nowrap text-psp-body">{formatDateTime(row.updatedAt)}</span>
    ),
  },
];

/**
 * Staff accounts (`psp.staff.manage`): who can use the back office, with which platform roles, and
 * whether their access is suspended or blocked. Opening a row shows its details and actions.
 */
export function StaffRegister({
  initial,
  initialQuery,
  roles,
  selfId,
  canExport,
}: {
  initial: StaffPage;
  initialQuery: StaffListQuery;
  roles: RoleOption[];
  selfId: number;
  /** Whether the viewer may export the list (psp.report.view). */
  canExport: boolean;
}) {
  const list = usePagedList(initial, initialQuery, loadStaffPageAction);
  const [opened, setOpened] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState("");
  const { query } = list;
  const page = list.data as StaffPage;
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
            label: "Staff accounts",
          },
          {
            icon: UserCheck,
            value: page.totals?.ACTIVE ?? 0,
            label: "Active",
            tone: "success",
            active: query.status === "ACTIVE",
          },
          {
            icon: Mail,
            value: page.totals?.PENDING ?? 0,
            label: "Invited",
            tone: "warning",
            active: query.status === "PENDING",
          },
          {
            icon: UserX,
            value: page.totals?.SUSPENDED ?? 0,
            label: "Suspended",
            tone: "danger",
            active: query.status === "SUSPENDED",
          },
        ]}
        banner={<FormBanner tone="success">{notice}</FormBanner>}
        tabs={
          <SegmentedFilter
            label="Account status"
            value={query.status ?? ""}
            onChange={(status) => list.filter({ status: status || undefined })}
            options={STATUS_CHIPS.map((chip) => ({ value: chip.value ?? "", label: chip.label }))}
          />
        }
        toolbar={{
          search: {
            value: query.search ?? "",
            onChange: (search) => list.filter({ search }),
            label: "Search staff",
            placeholder: "Name, username or email",
          },
          filters: (
            <FilterSelect
              label="Role"
              value={query.roleCode ?? ""}
              onChange={(value) => list.filter({ roleCode: value || undefined })}
            >
              <option value="">All roles</option>
              {roles
                .filter((role) => role.audience === "STAFF")
                .map((role) => (
                  <option key={role.code} value={role.code}>
                    {role.name}
                  </option>
                ))}
            </FilterSelect>
          ),
          actions: (
            <>
              <Button size="lg" className="h-11 px-4" onClick={() => setCreating(true)}>
                <Plus aria-hidden="true" />
                New staff account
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
            label="Staff accounts"
            columns={serverSortable(columns, Object.keys(STAFF_SORT_FIELDS))}
            sort={query.sort}
            onSortChange={(sort) => list.filter({ sort })}
            rows={page.items}
            getRowId={(row) => row.id}
            loading={list.loading}
            error={list.error || undefined}
            filtered={Boolean(query.search || query.status || query.roleCode)}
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
        staffId={opened}
        selfId={selfId}
        onClose={() => setOpened(null)}
        onChanged={changed}
      />
    </>
  );
}
