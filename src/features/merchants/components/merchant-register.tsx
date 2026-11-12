"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { KanbanSquare, Plus, Table2 } from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { TableCard } from "@/components/data-table/table-card";
import { TableState } from "@/components/data-table/table-state";
import { usePagedList } from "@/components/data-table/use-paged-list";
import { DateRangePicker } from "@/components/portal/date-range-picker";
import { buttonVariants } from "@/components/ui/button";
import { filterSelectClass } from "@/components/ui/form-styles";
import { StatusBadge } from "@/components/ui/status-badge";
import type { PaginatedData } from "@/types/api";
import { formatDate } from "@/lib/format";
import { statusLook } from "@/lib/status";
import { cn } from "@/lib/utils";
import { loadBoardAction, loadMerchantsPageAction } from "../actions";
import {
  FEATURE_NAMES,
  KYB_LOOKS,
  STAGE_LOOKS,
  STAGE_ORDER,
  optionName,
  type BoardColumn,
  type MerchantListQuery,
  type MerchantOptions,
  type MerchantSummary,
} from "../model";

const profileHref = (id: number) => `/onboarding/merchants/${id}`;

function Stage({ stage }: { stage: string }) {
  const look = statusLook(STAGE_LOOKS, stage);
  return <StatusBadge tone={look.tone}>{look.label}</StatusBadge>;
}

const columns = (options: MerchantOptions): DataColumn<MerchantSummary>[] => [
  {
    id: "merchant",
    header: "Merchant",
    cell: (row) => (
      <span className="flex flex-col">
        <span className="font-semibold text-psp-ink">{row.tradingName}</span>
        <span className="text-[12.5px] text-psp-muted">
          {row.legalName}
          {row.registrationNumber ? ` · ${row.registrationNumber}` : ""}
        </span>
      </span>
    ),
  },
  { id: "stage", header: "Stage", cell: (row) => <Stage stage={row.stage} /> },
  {
    id: "kyb",
    header: "KYB",
    cell: (row) => {
      const look = statusLook(KYB_LOOKS, row.kybStatus);
      return <StatusBadge tone={look.tone}>{look.label}</StatusBadge>;
    },
  },
  {
    id: "features",
    header: "Features",
    cell: (row) =>
      row.features.length ? (
        <span className="flex flex-wrap gap-1">
          {row.features.map((feature) => (
            <span
              key={feature.feature}
              className={cn(
                "rounded-md px-2 py-0.5 text-[12px] font-semibold",
                feature.status === "ACTIVE"
                  ? "bg-psp-success-soft text-psp-success"
                  : "bg-psp-danger-soft text-psp-danger"
              )}
            >
              {FEATURE_NAMES[feature.feature] ?? feature.feature}
            </span>
          ))}
        </span>
      ) : (
        <span className="text-psp-faint">None</span>
      ),
  },
  {
    id: "country",
    header: "Country",
    cell: (row) => optionName(options.countries, row.countryCode),
  },
  { id: "documents", header: "Documents", cell: (row) => row.documentCount },
  {
    id: "created",
    header: "Captured",
    cell: (row) => <span className="whitespace-nowrap">{formatDate(row.createdAt)}</span>,
  },
];

/**
 * Merchants (spec ONB-01): every merchant as a table, filtered and paged by the BFF, or as a board
 * of onboarding stages. The stage is derived by the BFF, never stored.
 */
export function MerchantRegister({
  initial,
  initialQuery,
  options,
  canCapture,
}: {
  initial: PaginatedData<MerchantSummary>;
  initialQuery: MerchantListQuery;
  options: MerchantOptions;
  canCapture: boolean;
}) {
  const router = useRouter();
  const list = usePagedList(initial, initialQuery, loadMerchantsPageAction);
  const [view, setView] = useState<"table" | "board">("table");
  const { query } = list;
  const filtered = Boolean(
    query.search || query.stage || query.kybStatus || query.countryCode || query.fromDay
  );

  const viewSwitch = (
    <div
      role="group"
      aria-label="View"
      className="flex rounded-[10px] border border-psp-line-strong bg-white p-0.5"
    >
      {(
        [
          ["table", "Table", Table2],
          ["board", "Board", KanbanSquare],
        ] as const
      ).map(([value, label, Icon]) => (
        <button
          key={value}
          type="button"
          aria-pressed={view === value}
          onClick={() => setView(value)}
          className={cn(
            "flex h-9 items-center gap-1.5 rounded-[8px] px-3 text-[13px] font-semibold",
            view === value ? "bg-psp-brand-soft text-primary" : "text-psp-body hover:bg-psp-canvas"
          )}
        >
          <Icon size={15} aria-hidden="true" />
          {label}
        </button>
      ))}
    </div>
  );
  const capture = canCapture ? (
    <Link href="/onboarding/merchants/new" className={buttonVariants()}>
      <Plus aria-hidden="true" />
      Capture merchant
    </Link>
  ) : null;

  return (
    <TableCard
      title="Merchants"
      subtitle="From first capture to live on collection and payout."
      search={{
        value: query.search ?? "",
        onChange: (search) => list.filter({ search }),
        label: "Search by name, merchant code or registration number",
      }}
      filters={
        <>
          {viewSwitch}
          {view === "table" && (
            <>
              <label>
                <span className="sr-only">Stage</span>
                <select
                  value={query.stage ?? ""}
                  onChange={(event) => list.filter({ stage: event.target.value || undefined })}
                  className={filterSelectClass}
                >
                  <option value="">All stages</option>
                  {STAGE_ORDER.map((stage) => (
                    <option key={stage} value={stage}>
                      {statusLook(STAGE_LOOKS, stage).label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className="sr-only">KYB status</span>
                <select
                  value={query.kybStatus ?? ""}
                  onChange={(event) => list.filter({ kybStatus: event.target.value || undefined })}
                  className={filterSelectClass}
                >
                  <option value="">Any KYB status</option>
                  {Object.entries(KYB_LOOKS).map(([code, look]) => (
                    <option key={code} value={code}>
                      {look.label}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
          <label>
            <span className="sr-only">Country</span>
            <select
              value={query.countryCode ?? ""}
              onChange={(event) => list.filter({ countryCode: event.target.value || undefined })}
              className={filterSelectClass}
            >
              <option value="">All countries</option>
              {options.countries.map((country) => (
                <option key={country.code} value={country.code}>
                  {country.name}
                </option>
              ))}
            </select>
          </label>
          {view === "table" && (
            <DateRangePicker
              compact
              clearable
              value={{ from: query.fromDay ?? "", to: query.toDay ?? "" }}
              hint="captured on, East Africa Time"
              busy={list.loading}
              onChange={(range) =>
                list.filter({ fromDay: range.from || undefined, toDay: range.to || undefined })
              }
            />
          )}
        </>
      }
      actions={capture}
      footer={
        view === "table" ? (
          <Pagination
            page={list.data.page}
            pageSize={list.data.pageSize as PageSize}
            totalItems={list.data.totalItems}
            onPageChange={(page) => list.filter({ page }, false)}
            onPageSizeChange={(pageSize) => list.filter({ pageSize })}
            hint="Open a row to see the merchant's profile"
          />
        ) : undefined
      }
    >
      {view === "table" ? (
        <DataTable
          framed={false}
          look="modern"
          label="Merchants"
          columns={columns(options)}
          rows={list.data.items}
          getRowId={(row) => row.id}
          loading={list.loading}
          error={list.error || undefined}
          filtered={filtered}
          onRetry={list.refresh}
          onRowOpen={(row) => router.push(profileHref(row.id))}
          rowOpenLabel={(row) => `Open ${row.tradingName}`}
        />
      ) : (
        <Board search={query.search} countryCode={query.countryCode} />
      )}
    </TableCard>
  );
}

/** The onboarding board: a column per stage, newest first. Stages change only through actions. */
function Board({ search, countryCode }: { search?: string; countryCode?: string }) {
  const [state, setState] = useState<{ columns: BoardColumn[] | null; error: string }>({
    columns: null,
    error: "",
  });
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    const timer = setTimeout(
      () =>
        loadBoardAction({ search, countryCode })
          .then((reply) => {
            if (active)
              setState({ columns: reply.data, error: reply.success ? "" : reply.message });
          })
          .catch(() => {
            if (active) setState({ columns: null, error: "Could not load the board" });
          }),
      search ? 250 : 0
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [search, countryCode, version]);

  if (!state.columns)
    return (
      <TableState
        loading={!state.error}
        error={state.error || undefined}
        onRetry={() => setVersion((value) => value + 1)}
      />
    );
  return (
    <div className="overflow-x-auto p-4">
      <ol className="grid min-w-[1080px] grid-cols-6 gap-3">
        {state.columns.map((column) => {
          const look = statusLook(STAGE_LOOKS, column.stage);
          return (
            <li
              key={column.stage}
              className="flex min-w-0 flex-col gap-2 rounded-[14px] bg-psp-canvas p-2.5"
            >
              <h3 className="flex items-center justify-between gap-2 px-1 text-[13px] font-semibold text-psp-ink-soft">
                <StatusBadge tone={look.tone}>{look.label}</StatusBadge>
                <span className="tabular-nums text-psp-muted">{column.total}</span>
              </h3>
              <ul className="flex flex-col gap-2">
                {column.items.map((merchant) => (
                  <li key={merchant.id}>
                    <Link
                      href={profileHref(merchant.id)}
                      className="flex flex-col gap-1 rounded-[10px] border border-psp-line bg-white p-3 hover:border-psp-brand-line focus-visible:outline-2 focus-visible:outline-primary"
                    >
                      <span className="text-[13.5px] font-semibold text-psp-ink">
                        {merchant.tradingName}
                      </span>
                      <span className="truncate text-[12px] text-psp-muted">
                        {merchant.registrationNumber ?? "—"}
                      </span>
                      <span className="text-[12px] text-psp-faint">
                        Captured {formatDate(merchant.createdAt)}
                      </span>
                    </Link>
                  </li>
                ))}
                {column.total > column.items.length && (
                  <li className="px-1 text-[12px] text-psp-muted">
                    +{column.total - column.items.length} more: use the table to filter this stage
                  </li>
                )}
                {column.total === 0 && <li className="px-1 text-[12px] text-psp-faint">None</li>}
              </ul>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
