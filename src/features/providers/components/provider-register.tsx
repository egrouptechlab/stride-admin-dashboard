"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BadgeCheck,
  Briefcase,
  Building2,
  Eye,
  Pencil,
  Power,
  PowerOff,
  UserPlus,
  Users,
} from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { ListStats } from "@/components/data-table/list-stats";
import { ListToolbar, toolbarSelectClass } from "@/components/data-table/list-toolbar";
import { Pagination } from "@/components/data-table/pagination";
import { RowActions } from "@/components/data-table/row-actions";
import { useClientPaging } from "@/components/data-table/use-client-paging";
import { useClientSort } from "@/components/data-table/use-client-sort";
import { Button } from "@/components/ui/button";
import { ExportButton, type ExportResult } from "@/components/ui/export-button";
import { FormBanner } from "@/components/ui/form-banner";
import { SegmentedFilter } from "@/components/ui/segmented-filter";
import { StatusBadge } from "@/components/ui/status-badge";
import { useRecordDetail } from "@/components/ui/use-record-detail";
import { toCsv } from "@/lib/csv";
import { formatPhoneInput } from "@/lib/phone";
import { loadProviderWorkloadAction, setProviderActiveAction } from "../actions";
import {
  providerTypeLabel,
  providerTypes,
  type ProviderDirectory,
  type ProviderView,
} from "../model";
import { DeactivateProviderDialog, ProviderFormDialog } from "./provider-dialogs";
import { ProviderDrawer, type ProviderPermissions } from "./provider-drawer";

const muted = "whitespace-nowrap text-[13.5px] text-creaw-ink-soft";
const mono = "whitespace-nowrap font-mono text-[13px] text-creaw-ink-soft";

/** A Kenyan number as "0712 345 678"; anything else as stored. */
const displayPhone = (phone: string | null) =>
  !phone ? "—" : /^0\d{9}$/.test(phone.replace(/\s/g, "")) ? formatPhoneInput(phone, "KE") : phone;

const initials = (provider: ProviderView) =>
  `${provider.firstName.charAt(0)}${provider.lastName.charAt(0)}`.toUpperCase();

/** Directory columns in the users table's design; the name opens the provider's record. */
function providerColumns(onOpen: (provider: ProviderView) => void): DataColumn<ProviderView>[] {
  return [
    {
      id: "name",
      header: "Name",
      sortValue: (row) => row.name,
      cell: (row) => (
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#FDEFD9] text-[11.5px] font-bold text-[#8C4A0E]"
          >
            {initials(row)}
          </span>
          <button
            type="button"
            onClick={() => onOpen(row)}
            aria-label={`Open ${row.name}`}
            className="whitespace-nowrap text-left font-semibold text-creaw-ink underline decoration-creaw-line-strong underline-offset-[3px] hover:text-primary hover:decoration-primary focus-visible:outline-2 focus-visible:outline-primary"
          >
            {row.name}
          </button>
        </div>
      ),
    },
    {
      id: "type",
      header: "Profession",
      sortValue: (row) => row.type,
      cell: (row) => (
        <span className="whitespace-nowrap rounded-md bg-creaw-orange-soft px-2 py-0.5 text-[12.5px] font-medium text-[#8A3F20]">
          {providerTypeLabel(row.type)}
        </span>
      ),
    },
    {
      id: "institution",
      header: "Institution",
      sortValue: (row) => row.institution,
      cell: (row) => (
        <span
          className="block max-w-[200px] truncate text-[13.5px] text-creaw-ink-soft"
          title={row.institution}
        >
          {row.institution}
        </span>
      ),
    },
    {
      id: "phone",
      header: "Phone number",
      sortValue: (row) => row.phone ?? "",
      cell: (row) => <span className={mono}>{displayPhone(row.phone)}</span>,
    },
    {
      id: "email",
      header: "Email",
      sortValue: (row) => row.email ?? "",
      cell: (row) => (
        <span className={`block max-w-[200px] truncate ${muted}`} title={row.email ?? undefined}>
          {row.email ?? "—"}
        </span>
      ),
    },
    {
      id: "status",
      header: "Status",
      sortValue: (row) => (row.active ? 0 : 1),
      cell: (row) => (
        <StatusBadge dot tone={row.active ? "success" : "neutral"}>
          {row.active ? "Active" : "Inactive"}
        </StatusBadge>
      ),
    },
  ];
}

/** The rows as a CSV file, built in the browser (the API has no export for this list). */
function exportProviders(rows: readonly ProviderView[]): ExportResult {
  if (!rows.length) return { success: false, error: "There are no providers to export." };
  const content = toCsv<ProviderView>(
    [
      { label: "ID", value: (row) => row.id },
      { label: "Name", value: (row) => row.name },
      { label: "Profession", value: (row) => providerTypeLabel(row.type) },
      { label: "Service", value: (row) => row.service },
      { label: "Institution", value: (row) => row.institution },
      { label: "Phone number", value: (row) => row.phone },
      { label: "Email", value: (row) => row.email },
      { label: "Status", value: (row) => (row.active ? "Active" : "Inactive") },
      { label: "Notes", value: (row) => row.notes },
    ],
    rows
  );
  const date = new Date().toISOString().slice(0, 10);
  return { success: true, filename: `partner-professionals-${date}.csv`, content };
}

/** The partner professional directory. A provider's name opens their record panel. */
export function ProviderRegister({
  directory,
  can,
}: {
  directory: ProviderDirectory;
  can: ProviderPermissions;
}) {
  const router = useRouter();
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [checked, setChecked] = useState<ReadonlySet<string | number>>(new Set());
  const [modal, setModal] = useState<"add" | "edit" | "deactivate" | null>(null);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [reactivating, setReactivating] = useState(false);
  // A dialog opened from a table row returns to the table, not to the drawer.
  const [fromTable, setFromTable] = useState(false);
  const detail = useRecordDetail(selectedId, loadProviderWorkloadAction);
  const row = directory.providers.find((item) => item.id === selectedId) ?? null;
  // The drawer shows each group's recent items once they have loaded.
  const selected = row && detail.data ? { ...row, workload: detail.data } : row;
  const needle = search.trim().toLocaleLowerCase();
  const filtered = useMemo(
    () =>
      directory.providers.filter(
        (row) =>
          (!type || row.type === type) &&
          (!status || row.active === (status === "active")) &&
          (!needle ||
            [row.name, row.service ?? "", row.institution, row.email ?? "", row.phone ?? ""]
              .join(" ")
              .toLocaleLowerCase()
              .includes(needle))
      ),
    [directory.providers, type, status, needle]
  );
  const columns = useMemo(() => providerColumns((provider) => setSelectedId(provider.id)), []);
  const { rows, sorting } = useClientSort(filtered, columns);
  const { pageRows, pager, resetPage } = useClientPaging(rows);
  const refilter = (setter: (value: string) => void) => (value: string) => {
    setter(value);
    setChecked(new Set());
    resetPage();
  };

  const providers = directory.providers;
  const stats = [
    { icon: Users, value: providers.length, label: "Partner professionals" },
    { icon: BadgeCheck, value: providers.filter((row) => row.active).length, label: "Active" },
    {
      icon: Briefcase,
      value: new Set(providers.map((row) => row.type)).size,
      label: "Professions",
    },
    { icon: Building2, value: directory.institutions.length, label: "Partner institutions" },
  ];

  const closeModal = () => {
    setModal(null);
    if (fromTable) setSelectedId(null);
    setFromTable(false);
  };
  const done = (message: string) => {
    closeModal();
    setError("");
    setFeedback(message);
    router.refresh();
  };
  async function reactivate(provider: ProviderView) {
    if (reactivating) return;
    setFeedback("");
    setError("");
    setReactivating(true);
    // A failure closes the drawer so the banner is not hidden behind it.
    const fail = (message: string) => {
      setSelectedId(null);
      setError(message);
    };
    try {
      const result = await setProviderActiveAction({ id: provider.id, active: true });
      if (result.success) done(`${provider.name} reactivated`);
      else fail(result.message);
    } catch {
      fail("Could not update the provider. Please try again.");
    } finally {
      setReactivating(false);
    }
  }
  /** Opens a dialog for a provider chosen from the table rather than the drawer. */
  const act = (provider: ProviderView, next: "edit" | "deactivate") => {
    setSelectedId(provider.id);
    setFromTable(true);
    setModal(next);
  };
  const exportRows = checked.size ? rows.filter((row) => checked.has(row.id)) : rows;

  return (
    <div className="space-y-5">
      <ListStats items={stats} />
      <FormBanner tone="success">{feedback}</FormBanner>
      <FormBanner tone="error">{error}</FormBanner>
      <SegmentedFilter
        label="Profession"
        value={type}
        onChange={refilter(setType)}
        options={[
          { value: "", label: "All", count: providers.length },
          // Only professions someone holds, so the tray stays short.
          ...providerTypes
            .map((value) => ({
              value,
              label: providerTypeLabel(value),
              count: providers.filter((row) => row.type === value).length,
            }))
            .filter((option) => option.count > 0 || option.value === type),
        ]}
      />
      <ListToolbar
        search={{
          value: search,
          label: "Search providers",
          placeholder: "Search by name, service, institution or contact",
          onChange: refilter(setSearch),
        }}
        filters={
          <label>
            <span className="sr-only">Status</span>
            <select
              value={status}
              onChange={(event) => refilter(setStatus)(event.target.value)}
              className={toolbarSelectClass}
            >
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </label>
        }
        actions={
          <>
            {can.export && (
              <ExportButton
                label={checked.size ? `Export ${checked.size} selected` : "Export CSV"}
                exportAction={async () => exportProviders(exportRows)}
              />
            )}
            {can.manage && (
              <Button onClick={() => setModal("add")}>
                <UserPlus />
                Add provider
              </Button>
            )}
          </>
        }
      />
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
          label="Partner professionals"
          columns={columns}
          rows={pageRows}
          getRowId={(row) => row.id}
          selectedIds={checked}
          onSelectionChange={setChecked}
          rowLabel={(row) => row.name}
          filtered={filtered.length === 0 && Boolean(type || status || needle)}
          sort={sorting.sort}
          onSortChange={(sort) => {
            sorting.onSortChange(sort);
            resetPage();
          }}
          rowActions={(provider) => (
            <RowActions
              label={provider.name}
              actions={[
                { label: "View details", icon: Eye, onSelect: () => setSelectedId(provider.id) },
                ...(can.manage
                  ? [
                      { label: "Edit", icon: Pencil, onSelect: () => act(provider, "edit") },
                      provider.active
                        ? {
                            label: "Deactivate",
                            icon: PowerOff,
                            destructive: true,
                            onSelect: () => act(provider, "deactivate"),
                          }
                        : {
                            label: "Reactivate",
                            icon: Power,
                            disabled: reactivating,
                            onSelect: () => void reactivate(provider),
                          },
                    ]
                  : []),
              ]}
            />
          )}
        />
        <div className="border-t border-creaw-divider px-5">
          <Pagination
            layout="centered"
            {...pager}
            hint="Open a provider's name to see their profile, contacts and linked work"
          />
        </div>
      </section>
      <ProviderDrawer
        provider={modal === null ? selected : null}
        can={can}
        busy={reactivating}
        onClose={() => setSelectedId(null)}
        onEdit={() => setModal("edit")}
        onDeactivate={() => setModal("deactivate")}
        onReactivate={() => selected && void reactivate(selected)}
      />
      <ProviderFormDialog
        key={modal === "edit" ? `edit-${selectedId}` : modal === "add" ? "add" : "closed"}
        open={modal === "add" || modal === "edit"}
        institutions={directory.institutions}
        provider={modal === "edit" ? selected : null}
        onClose={closeModal}
        onDone={done}
      />
      <DeactivateProviderDialog
        provider={modal === "deactivate" ? selected : null}
        onClose={closeModal}
        onDone={done}
      />
    </div>
  );
}
