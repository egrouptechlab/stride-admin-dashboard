"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Building2,
  ExternalLink,
  FileCheck2,
  Plus,
  Rocket,
  Settings2,
  ShieldQuestion,
} from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { FilterSelect } from "@/components/data-table/list-toolbar";
import { RegisterLayout } from "@/components/data-table/register-layout";
import { RowActions } from "@/components/data-table/row-actions";
import { dateSortValue, withSortValues, type SortValues } from "@/components/data-table/sorting";
import { useClientSort } from "@/components/data-table/use-client-sort";
import { usePagedList } from "@/components/data-table/use-paged-list";
import { DateRangePicker } from "@/components/portal/date-range-picker";
import { buttonVariants } from "@/components/ui/button";
import { ExportButton } from "@/components/ui/export-button";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatDate } from "@/lib/format";
import { statusLook } from "@/lib/status";
import { cn } from "@/lib/utils";
import { loadMerchantsPageAction } from "../actions";
import { exportMerchantsAction } from "../export-actions";
import {
  EFFECTIVE_LOOKS,
  FEATURE_NAMES,
  KYB_LOOKS,
  STAGE_LOOKS,
  STAGE_ORDER,
  optionName,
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

const count = (value: number | null, one: string, many: string) =>
  value === null ? null : `${value} ${value === 1 ? one : many}`;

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
  {
    id: "code",
    header: "Code · type",
    cell: (row) => (
      <span className="flex flex-col">
        {row.merchantCode ? (
          <span className="font-mono text-note whitespace-nowrap">{row.merchantCode}</span>
        ) : (
          <span className="text-note text-psp-faint">No code yet</span>
        )}
        <span className="text-note whitespace-nowrap text-psp-body">
          {optionName(options.organisationTypes, row.organisationType)}
        </span>
      </span>
    ),
  },
  {
    id: "country",
    header: "Country",
    cell: (row) => (
      <span className="whitespace-nowrap">{optionName(options.countries, row.countryCode)}</span>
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
    id: "account",
    header: "Account",
    cell: (row) => {
      const look = statusLook(EFFECTIVE_LOOKS, row.effectiveStatus);
      return (
        <StatusBadge tone={look.tone} dot>
          {look.label}
        </StatusBadge>
      );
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
    id: "documents",
    header: "Documents",
    cell: (row) => (
      <span className="flex flex-col whitespace-nowrap">
        <span className="tabular-nums">{count(row.documentCount, "file", "files")}</span>
        {row.documentsAwaitingReview ? (
          <span className="text-note font-semibold text-psp-warning">
            {row.documentsAwaitingReview} to review
          </span>
        ) : null}
      </span>
    ),
  },
  {
    id: "people",
    header: "People · users",
    cell: (row) =>
      row.peopleCount === null && row.userCount === null ? (
        <span className="text-psp-faint">—</span>
      ) : (
        <span className="flex flex-col whitespace-nowrap tabular-nums">
          <span>{count(row.peopleCount, "person", "people") ?? "—"}</span>
          <span className="text-note text-psp-body">
            {count(row.userCount, "portal user", "portal users") ?? "—"}
          </span>
        </span>
      ),
  },
  {
    id: "created",
    header: "Captured",
    cell: (row) => (
      <span className="flex flex-col whitespace-nowrap">
        <span>{formatDate(row.createdAt)}</span>
        {row.createdBy && <span className="text-note text-psp-body">by {row.createdBy.name}</span>}
      </span>
    ),
  },
];

/** Sorts the rows on screen; the API pages the list in its own order and takes no sort. */
const SORT_VALUES: SortValues<MerchantSummary> = {
  merchant: (row) => row.tradingName,
  // Pipeline order, not alphabetical; a stage the portal does not know sorts last.
  stage: (row) => {
    const position = STAGE_ORDER.findIndex((stage) => stage === row.stage);
    return position < 0 ? null : position;
  },
  created: (row) => dateSortValue(row.createdAt),
};

/**
 * Merchants (spec ONB-01): every merchant as a table, filtered and paged by the BFF
 * (the stage is derived by the BFF, never stored).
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
  /** Whether the viewer may export the table (backoffice.report.view). */
  canExport: boolean;
}) {
  const router = useRouter();
  const list = usePagedList(initial, initialQuery, loadMerchantsPageAction);
  const { query } = list;
  const filtered = Boolean(
    query.search ||
    query.stage ||
    query.kybStatus ||
    query.countryCode ||
    query.feature ||
    query.fromDay
  );

  const capture = canCapture ? (
    <Link href="/onboarding/merchants/new" className={buttonVariants()}>
      <Plus aria-hidden="true" />
      Capture merchant
    </Link>
  ) : null;

  const page = list.data as MerchantPage;
  const sortable = withSortValues(SORT_VALUES, columns(options));
  const { rows, sorting } = useClientSort(page.items, sortable);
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
            {select(
              "Stage",
              query.stage,
              (stage) => list.filter({ stage }),
              "All stages",
              STAGE_ORDER.map((stage) => [stage, statusLook(STAGE_LOOKS, stage).label] as const)
            )}
            {select(
              "KYB status",
              query.kybStatus,
              (kybStatus) => list.filter({ kybStatus }),
              "Any KYB status",
              Object.entries(KYB_LOOKS).map(([code, look]) => [code, look.label] as const)
            )}
            {select(
              "Feature",
              query.feature,
              (feature) => list.filter({ feature }),
              "Any feature",
              Object.entries(FEATURE_NAMES)
            )}
            {select(
              "Country",
              query.countryCode,
              (countryCode) => list.filter({ countryCode }),
              "All countries",
              options.countries.map((country) => [country.code, country.name] as const)
            )}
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
          </>
        ),
        actions: (
          <>
            {capture}
            <ExportButton
              exportAction={() => exportMerchantsAction(query)}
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
          label="Merchants"
          columns={sortable}
          {...sorting}
          rows={rows}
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
      }
      pagination={
        <Pagination
          layout="centered"
          page={page.page}
          pageSize={page.pageSize as PageSize}
          totalItems={page.totalItems}
          onPageChange={(next) => list.filter({ page: next }, false)}
          onPageSizeChange={(pageSize) => list.filter({ pageSize })}
          hint="Open a row to see the merchant's profile"
        />
      }
    />
  );
}
