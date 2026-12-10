"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleCheck, CircleOff, Hash, Store } from "lucide-react";
import { PeriodStatement } from "@/components/dashboard/period-statement";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { FilterSelect, ListToolbar, ToolbarInput } from "@/components/data-table/list-toolbar";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { RefreshButton } from "@/components/dashboard/dashboard-parts";
import { useClientSort } from "@/components/data-table/use-client-sort";
import { textSortValue } from "@/components/data-table/sorting";
import { StatusBadge } from "@/components/ui/status-badge";
import { ExportButton } from "@/components/ui/export-button";
import { statusLook } from "@/lib/status";
import { cn } from "@/lib/utils";
import { formatCount } from "../../service/model";
import {
  IDENTITY_STATUS_LOOKS,
  IDENTITY_STATUSES,
  MERCHANT_PAGE_SIZE,
  type ConfigMerchant,
  type MerchantPage,
  type MerchantQuery,
} from "../model";
import { dateColumns } from "./columns";
import { useConfigService } from "./config-service";
import { exportMerchantsAction } from "../export-actions";

/** Merchants per identity status across the whole register, not just this page. */
export interface MerchantCounts {
  total: number | null;
  active: number | null;
  suspended: number | null;
}

const show = (value: number | null) => (value === null ? "—" : formatCount(value));

const columns: DataColumn<ConfigMerchant>[] = [
  {
    id: "merchant",
    header: "Merchant",
    pinned: true,
    cell: (merchant) => (
      <span className="truncate font-semibold text-psp-ink">{merchant.tradingName}</span>
    ),
    sortValue: (merchant) => textSortValue(merchant.tradingName),
  },
  {
    id: "email",
    header: "Email",
    cell: (merchant) =>
      merchant.email ? (
        <span className="truncate text-psp-body">{merchant.email}</span>
      ) : (
        <span className="text-psp-muted">—</span>
      ),
    sortValue: (merchant) => textSortValue(merchant.email),
  },
  {
    id: "code",
    header: "Merchant code",
    cell: (merchant) =>
      merchant.merchantCode ? (
        <span className="font-mono text-note font-semibold">{merchant.merchantCode}</span>
      ) : (
        <span className="text-psp-muted">Not set</span>
      ),
    sortValue: (merchant) => textSortValue(merchant.merchantCode),
  },
  {
    id: "mcc",
    header: "Industry (MCC)",
    className: "figures",
    cell: (merchant) => merchant.industryMcc ?? "—",
    sortValue: (merchant) => textSortValue(merchant.industryMcc),
  },
  {
    id: "country",
    header: "Country",
    cell: (merchant) => merchant.countryName ?? "—",
    sortValue: (merchant) => textSortValue(merchant.countryName),
  },
  {
    id: "status",
    header: "Identity status",
    cell: (merchant) => {
      const look = statusLook(IDENTITY_STATUS_LOOKS, merchant.identityStatus);
      return <StatusBadge tone={look.tone}>{look.label}</StatusBadge>;
    },
    sortValue: (merchant) => merchant.identityStatus,
  },
  ...dateColumns<ConfigMerchant>(
    (merchant) => merchant.createdAt,
    (merchant) => merchant.updatedAt
  ),
];

/**
 * Every merchant collection-service holds (`GET /config/merchants`), laid out like Payment
 * requests. The service filters and pages, so the URL carries the filters and links can be
 * shared; sorting orders the page on screen.
 */
export function MerchantList({
  page,
  query,
  counts,
  canExport,
}: {
  page: MerchantPage;
  query: MerchantQuery;
  counts: MerchantCounts;
  canExport: boolean;
}) {
  const config = useConfigService();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [search, setSearch] = useState(query.search);
  const [code, setCode] = useState(query.merchantCode);
  const size = (query.size ?? MERCHANT_PAGE_SIZE) as PageSize;
  const sorted = useClientSort(page.records, columns);
  const nextSize = useRef<number | null>(null);
  const filtered = Boolean(query.search || query.merchantCode || query.identityStatus);

  const go = (change: Partial<MerchantQuery>) =>
    startTransition(() =>
      router.replace(config.merchantListHref({ ...query, page: 1, ...change }))
    );

  // Typing searches after a pause, like Payment requests; the service does the matching.
  const typing = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typed = (nextSearch: string, nextCode: string) => {
    setSearch(nextSearch);
    setCode(nextCode);
    if (typing.current) clearTimeout(typing.current);
    const merchantCode = nextCode.trim().toUpperCase();
    if (!/^[A-Z0-9]{0,8}$/.test(merchantCode)) return;
    typing.current = setTimeout(() => go({ search: nextSearch.trim(), merchantCode }), 400);
  };
  useEffect(
    () => () => {
      if (typing.current) clearTimeout(typing.current);
    },
    []
  );

  return (
    <div className="flex flex-col gap-4">
      <PeriodStatement
        compact
        label="Merchant figures"
        figures={[
          {
            id: "all",
            icon: Store,
            hue: "blue",
            label: "All merchants",
            value: show(counts.total),
            note: "Copied from identity",
          },
          {
            id: "active",
            icon: CircleCheck,
            hue: "teal",
            label: "Active",
            value: show(counts.active),
            note: "Identity status active",
          },
          {
            id: "suspended",
            icon: CircleOff,
            hue: "amber",
            label: "Suspended",
            value: show(counts.suspended),
            note: "Payments to these are refused",
            warn: Boolean(counts.suspended),
          },
          {
            id: "uncoded",
            icon: Hash,
            hue: "orange",
            label: "Without a code, this page",
            value: formatCount(page.records.filter((merchant) => !merchant.merchantCode).length),
            note: "Set one on the merchant's page",
          },
        ]}
      />
      <ListToolbar
        search={{
          value: search,
          onChange: (value) => typed(value, code),
          label: "Search merchants by trading name",
          placeholder: "Trading name",
        }}
        filters={
          <>
            <ToolbarInput
              label="Merchant code"
              value={code}
              onChange={(value) => typed(search, value)}
              maxLength={8}
              mono
              className="w-56"
            />
            <FilterSelect
              label="Identity status"
              value={query.identityStatus}
              onChange={(value) => go({ identityStatus: value })}
            >
              <option value="">Any identity status</option>
              {IDENTITY_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {IDENTITY_STATUS_LOOKS[value].label}
                </option>
              ))}
            </FilterSelect>
          </>
        }
        actions={
          <>
            <RefreshButton onClick={() => startTransition(() => router.refresh())} busy={pending} />
            <ExportButton
              exportAction={() => exportMerchantsAction(config.service, query)}
              disabled={!canExport}
              iconOnly
            />
          </>
        }
      />
      <section
        aria-label="Merchants"
        aria-busy={pending}
        className={cn(
          "overflow-hidden rounded-xl surface-paper transition-opacity",
          pending && "opacity-60"
        )}
      >
        <DataTable
          columns={columns}
          rows={sorted.rows}
          {...sorted.sorting}
          getRowId={(merchant) => merchant.id}
          label="Merchants"
          filtered={filtered}
          empty={{
            title: "No merchants",
            body: `Merchants appear here once onboarding sets them up in ${config.label}.`,
          }}
          onRowOpen={(merchant) => router.push(config.merchantHref(merchant.id))}
          rowOpenLabel={(merchant) => `Open ${merchant.tradingName}`}
          framed={false}
          look="modern"
        />
        <div className="border-t border-psp-divider px-5 py-3">
          <Pagination
            page={query.page}
            pageSize={size}
            totalItems={page.totalRecords}
            // A size change also asks for page 1: carry the new size into that navigation.
            onPageChange={(to) => {
              const next = { ...query, page: to, size: nextSize.current ?? query.size };
              nextSize.current = null;
              startTransition(() => router.replace(config.merchantListHref(next)));
            }}
            onPageSizeChange={(to) => {
              nextSize.current = to;
            }}
          />
        </div>
      </section>
    </div>
  );
}
