"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { TableCard } from "@/components/data-table/table-card";
import { usePagedList } from "@/components/data-table/use-paged-list";
import { Button } from "@/components/ui/button";
import { FormBanner } from "@/components/ui/form-banner";
import { filterSelectClass } from "@/components/ui/form-styles";
import { StatusBadge } from "@/components/ui/status-badge";
import type { PaginatedData } from "@/types/api";
import { statusLook } from "@/lib/status";
import { formatDateTime } from "@/lib/time";
import { loadStaffPageAction } from "../actions";
import {
  CHANNEL_LOOKS,
  STAFF_STATUS_LOOKS,
  type RoleOption,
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
        <span className="text-[12.5px] text-psp-muted">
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
              className="rounded-md bg-psp-neutral-soft px-2 py-0.5 text-[12px] font-semibold text-psp-body"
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
}: {
  initial: PaginatedData<StaffView>;
  initialQuery: StaffListQuery;
  roles: RoleOption[];
  selfId: number;
}) {
  const list = usePagedList(initial, initialQuery, loadStaffPageAction);
  const [opened, setOpened] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState("");
  const { query } = list;
  const changed = (message: string) => {
    setNotice(message);
    void list.refresh();
  };
  return (
    <>
      <FormBanner tone="success">{notice}</FormBanner>
      <TableCard
        title="Staff accounts"
        subtitle="Platform roles decide what each person can open. Nobody can change their own access."
        chips={STATUS_CHIPS.map((chip) => ({
          label: chip.label,
          active: query.status === chip.value,
          onSelect: () => list.filter({ status: chip.value }),
        }))}
        chipsLabel="Account status"
        search={{
          value: query.search ?? "",
          onChange: (search) => list.filter({ search }),
          label: "Search staff by name, username or email",
        }}
        filters={
          <label>
            <span className="sr-only">Role</span>
            <select
              value={query.roleCode ?? ""}
              onChange={(event) => list.filter({ roleCode: event.target.value || undefined })}
              className={filterSelectClass}
            >
              <option value="">All roles</option>
              {roles
                .filter((role) => role.audience === "STAFF")
                .map((role) => (
                  <option key={role.code} value={role.code}>
                    {role.name}
                  </option>
                ))}
            </select>
          </label>
        }
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus aria-hidden="true" />
            New staff account
          </Button>
        }
        footer={
          <Pagination
            page={list.data.page}
            pageSize={list.data.pageSize as PageSize}
            totalItems={list.data.totalItems}
            onPageChange={(page) => list.filter({ page }, false)}
            onPageSizeChange={(pageSize) => list.filter({ pageSize })}
            hint="Open a row to manage the account"
          />
        }
      >
        <DataTable
          framed={false}
          look="modern"
          label="Staff accounts"
          columns={columns}
          rows={list.data.items}
          getRowId={(row) => row.id}
          loading={list.loading}
          error={list.error || undefined}
          filtered={Boolean(query.search || query.status || query.roleCode)}
          onRetry={list.refresh}
          onRowOpen={(row) => setOpened(row.id)}
          rowOpenLabel={(row) => `Open ${row.name}`}
        />
      </TableCard>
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
