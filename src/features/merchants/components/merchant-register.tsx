"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Building2,
  ExternalLink,
  FileCheck2,
  KanbanSquare,
  Plus,
  Rocket,
  Settings2,
  ShieldQuestion,
  Table2,
} from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { FilterSelect } from "@/components/data-table/list-toolbar";
import { RegisterLayout } from "@/components/data-table/register-layout";
import { RowActions } from "@/components/data-table/row-actions";
import { serverSortable } from "@/components/data-table/sorting";
import { TableState } from "@/components/data-table/table-state";
import { usePagedList } from "@/components/data-table/use-paged-list";
import { DateRangePicker } from "@/components/portal/date-range-picker";
import { buttonVariants } from "@/components/ui/button";
import { ExportButton } from "@/components/ui/export-button";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatDate } from "@/lib/format";
import { statusLook } from "@/lib/status";
import { cn } from "@/lib/utils";
import { loadBoardAction, loadMerchantsPageAction } from "../actions";
import { exportMerchantsAction } from "../export-actions";
import {
  FEATURE_NAMES,
  KYB_LOOKS,
  MERCHANT_SORT_FIELDS,
  STAGE_LOOKS,
  STAGE_ORDER,
  optionName,
  type BoardColumn,
  type MerchantListQuery,
  type MerchantOptions,
  type MerchantPage,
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
        <span className="text-note text-psp-muted">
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
                "rounded-md px-2 py-0.5 text-caption font-semibold",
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
  canExport,
}: {
  initial: MerchantPage;
  initialQuery: MerchantListQuery;
  options: MerchantOptions;
  canCapture: boolean;
  /** Whether the viewer may export the table (psp.report.view). */
  canExport: boolean;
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
            "flex h-9 items-center gap-1.5 rounded-[8px] px-3 text-note font-semibold",
            view === value
              ? "bg-psp-accent-soft text-psp-accent-strong"
              : "text-psp-body hover:bg-psp-canvas"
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

  const page = list.data as MerchantPage;
  const totals = page.totals ?? {};
  const select = (
    label: string,
    value: string | undefined,
    onChange: (value: string | undefined) => void,
    all: string,
    choices: readonly (readonly [string, string])[]
  ) => (
    <FilterSelect
      label={label}
      value={value ?? ""}
      onChange={(value) => onChange(value || undefined)}
    >
      <option value="">{all}</option>
      {choices.map(([code, name]) => (
        <option key={code} value={code}>
          {name}
        </option>
      ))}
    </FilterSelect>
  );
  return (
    <RegisterLayout
      stats={[
        {
          icon: Building2,
          value: Object.values(totals).reduce((a, b) => a + b, 0),
          label: "Merchants",
        },
        {
          icon: ShieldQuestion,
          value: totals.KYB_IN_REVIEW ?? 0,
          label: "KYB in review",
          tone: "warning",
          active: query.stage === "KYB_IN_REVIEW",
        },
        {
          icon: Settings2,
          value: (totals.APPROVED ?? 0) + (totals.CONFIGURING ?? 0),
          label: "Approved, setting up",
          tone: "warning",
        },
        {
          icon: Rocket,
          value: totals.LIVE ?? 0,
          label: "Live",
          tone: "success",
          active: query.stage === "LIVE",
        },
      ]}
      toolbar={{
        search: {
          value: query.search ?? "",
          onChange: (search) => list.filter({ search }),
          label: "Search merchants",
          placeholder: "Name, code or reg. number",
        },
        filters: (
          <>
            {viewSwitch}
            {view === "table" &&
              select(
                "Stage",
                query.stage,
                (stage) => list.filter({ stage }),
                "All stages",
                STAGE_ORDER.map((stage) => [stage, statusLook(STAGE_LOOKS, stage).label] as const)
              )}
            {view === "table" &&
              select(
                "KYB status",
                query.kybStatus,
                (kybStatus) => list.filter({ kybStatus }),
                "Any KYB status",
                Object.entries(KYB_LOOKS).map(([code, look]) => [code, look.label] as const)
              )}
            {select(
              "Country",
              query.countryCode,
              (countryCode) => list.filter({ countryCode }),
              "All countries",
              options.countries.map((country) => [country.code, country.name] as const)
            )}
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
        ),
        actions: (
          <>
            {capture}
            {view === "table" && (
              <ExportButton
                exportAction={() => exportMerchantsAction(query)}
                disabled={!canExport}
                iconOnly
              />
            )}
          </>
        ),
      }}
      table={
        view === "table" ? (
          <DataTable
            framed={false}
            look="modern"
            label="Merchants"
            columns={serverSortable(columns(options), Object.keys(MERCHANT_SORT_FIELDS))}
            sort={query.sort}
            onSortChange={(sort) => list.filter({ sort })}
            rows={page.items}
            getRowId={(row) => row.id}
            loading={list.loading}
            error={list.error || undefined}
            filtered={filtered}
            onRetry={list.refresh}
            onRowOpen={(row) => router.push(profileHref(row.id))}
            openButton={false}
            rowActions={(row) => (
              <RowActions
                label={row.tradingName}
                actions={[
                  {
                    label: "Open profile",
                    icon: ExternalLink,
                    onSelect: () => router.push(profileHref(row.id)),
                  },
                  {
                    label: "Documents and checks",
                    icon: FileCheck2,
                    onSelect: () => router.push(`${profileHref(row.id)}?tab=documents`),
                  },
                ]}
              />
            )}
          />
        ) : (
          <div className="p-4">
            <Board search={query.search} countryCode={query.countryCode} />
          </div>
        )
      }
      pagination={
        view === "table" ? (
          <Pagination
            layout="centered"
            page={page.page}
            pageSize={page.pageSize as PageSize}
            totalItems={page.totalItems}
            onPageChange={(next) => list.filter({ page: next }, false)}
            onPageSizeChange={(pageSize) => list.filter({ pageSize })}
            hint="Open a row to see the merchant's profile"
          />
        ) : undefined
      }
    />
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
              className="flex min-w-0 flex-col gap-2 rounded-xl bg-psp-canvas p-2.5"
            >
              <h3 className="flex items-center justify-between gap-2 px-1 text-note font-semibold text-psp-ink-soft">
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
                      <span className="text-body font-semibold text-psp-ink">
                        {merchant.tradingName}
                      </span>
                      <span className="truncate text-caption text-psp-muted">
                        {merchant.registrationNumber ?? "—"}
                      </span>
                      <span className="text-caption text-psp-faint">
                        Captured {formatDate(merchant.createdAt)}
                      </span>
                    </Link>
                  </li>
                ))}
                {column.total > column.items.length && (
                  <li className="px-1 text-caption text-psp-muted">
                    +{column.total - column.items.length} more: use the table to filter this stage
                  </li>
                )}
                {column.total === 0 && <li className="px-1 text-caption text-psp-faint">None</li>}
              </ul>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
