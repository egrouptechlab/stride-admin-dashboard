"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Wallet as WalletIcon } from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { FilterSelect, ListToolbar, ToolbarInput } from "@/components/data-table/list-toolbar";
import { Pagination, PAGE_SIZES, type PageSize } from "@/components/data-table/pagination";
import { StatTile } from "@/components/ui/stat-tile";
import { StateMessage } from "@/components/ui/state-message";
import { StatusBadge } from "@/components/ui/status-badge";
import { showTime } from "@/features/collections/service/components/parts";
import { formatCount } from "@/features/collections/service/model";
import { formatMoney } from "@/lib/money";
import {
  MAX_DEPARTMENT_ID,
  MAX_PURPOSE_CODE,
  WALLET_STATUS,
  WALLET_STATUSES,
  type Wallet,
  type WalletBalance,
  type WalletPage,
} from "../model";
import { OpenWalletButton } from "./open-wallet-dialog";

export type WalletFilters = {
  status?: string;
  /** The department's reference, exactly as Finance holds it. */
  department?: string;
  purpose?: string;
  currency?: string;
  page: number;
  pageSize: number;
};

/** The register's address for some filters; page 1 and the default size are left out. */
export function walletsHref(filters: WalletFilters): string {
  const query = new URLSearchParams();
  if (filters.status) query.set("status", filters.status);
  if (filters.department) query.set("department", filters.department);
  if (filters.purpose) query.set("purpose", filters.purpose);
  if (filters.currency) query.set("currency", filters.currency);
  if (filters.page > 1) query.set("page", String(filters.page));
  if (filters.pageSize !== 25) query.set("size", String(filters.pageSize));
  const text = query.toString();
  return text ? `/finance/wallets?${text}` : "/finance/wallets";
}

/**
 * A typed filter kept in the address: applied once typing pauses, and following the address when it
 * changes some other way (Back, or the menu's link to the whole list).
 */
function AddressFilter({
  value,
  onApply,
  clean = (text) => text,
  ...input
}: {
  label: string;
  value: string;
  onApply: (value: string) => void;
  clean?: (text: string) => string;
  maxLength: number;
  mono?: boolean;
  className: string;
}) {
  const [draft, setDraft] = useState(value);
  const [asked, setAsked] = useState(value);
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    if (value !== asked) {
      setAsked(value);
      setDraft(value);
    }
  }
  const apply = useRef(onApply);
  useEffect(() => {
    apply.current = onApply;
  });
  useEffect(() => {
    const next = draft.trim();
    if (next === asked) return;
    const timer = setTimeout(() => {
      setAsked(next);
      apply.current(next);
    }, 450);
    return () => clearTimeout(timer);
  }, [draft, asked]);
  return <ToolbarInput {...input} value={draft} onChange={(text) => setDraft(clean(text))} />;
}

/**
 * Department wallets, newest first, with each one's budget: what it can still spend and what is
 * reserved for payments in flight. A budget is Stride's own money set aside for a department, not a
 * bank account. Filters and paging live in the address, so a list can be shared and the server
 * renders it.
 */
export function WalletRegister({
  data,
  balances,
  filters,
  can,
}: {
  data: WalletPage<Wallet>;
  /** By wallet id; a wallet whose balance could not be read has none. */
  balances: Readonly<Record<string, WalletBalance | undefined>>;
  filters: WalletFilters;
  can: { open: boolean };
}) {
  const router = useRouter();
  // The newest filters asked for, so a second change made while a page loads keeps the first.
  const asked = useRef(filters);
  useEffect(() => {
    asked.current = filters;
  }, [filters]);
  const go = (next: Partial<WalletFilters>) => {
    asked.current = { ...asked.current, page: 1, ...next };
    router.push(walletsHref(asked.current));
  };
  // A size change also asks for page 1: carry the new size into that navigation.
  const nextSize = useRef<PageSize | null>(null);
  const filtered = Boolean(
    filters.status || filters.department || filters.purpose || filters.currency
  );
  const columns: DataColumn<Wallet>[] = [
    {
      id: "wallet",
      header: "Wallet",
      cell: (row) => (
        <span className="flex flex-col">
          <span className="font-semibold text-psp-ink">{row.displayName}</span>
          <span className="font-mono text-note text-psp-muted">{row.purposeCode}</span>
        </span>
      ),
    },
    { id: "department", header: "Department", cell: (row) => row.ownerId },
    {
      id: "available",
      header: "Available",
      className: "text-right",
      cell: (row) => {
        const balance = balances[row.walletId];
        return balance ? (
          <span className="figures whitespace-nowrap font-semibold">
            {formatMoney(balance.available, row.currency)}
          </span>
        ) : (
          <span className="text-psp-muted" title="The balance could not be read">
            —
          </span>
        );
      },
    },
    {
      id: "reserved",
      header: "Reserved",
      className: "text-right",
      cell: (row) => {
        const balance = balances[row.walletId];
        return balance ? (
          <span className="figures whitespace-nowrap">
            {formatMoney(balance.reserved, row.currency)}
          </span>
        ) : (
          "—"
        );
      },
    },
    {
      id: "status",
      header: "Status",
      cell: (row) => (
        <span className="flex flex-col items-start gap-1">
          <StatusBadge tone={WALLET_STATUS[row.status]?.tone ?? "neutral"}>
            {WALLET_STATUS[row.status]?.label ?? row.status}
          </StatusBadge>
          {row.statusDescription && (
            <span className="max-w-48 break-words text-note text-psp-muted">
              {row.statusDescription}
            </span>
          )}
        </span>
      ),
    },
    {
      id: "opened",
      header: "Opened",
      cell: (row) => <span className="whitespace-nowrap">{showTime(row.createdAt)}</span>,
    },
  ];

  const size = PAGE_SIZES.find((value) => value === filters.pageSize) ?? 25;
  return (
    <>
      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          icon={WalletIcon}
          label={
            filters.status
              ? `${WALLET_STATUS[filters.status]?.label ?? filters.status} wallets`
              : "Wallets"
          }
          value={formatCount(data.totalRecords)}
          note={filtered ? "Matching the filters" : "Every department"}
        />
      </div>
      <div className="mb-5">
        <ListToolbar
          filters={
            <>
              <FilterSelect
                label="Status"
                value={filters.status}
                onChange={(value) => go({ status: value || undefined })}
              >
                <option value="">All statuses</option>
                {WALLET_STATUSES.map((value) => (
                  <option key={value} value={value}>
                    {WALLET_STATUS[value].label}
                  </option>
                ))}
              </FilterSelect>
              <AddressFilter
                label="Department"
                value={filters.department ?? ""}
                onApply={(value) => go({ department: value || undefined })}
                maxLength={MAX_DEPARTMENT_ID}
                className="w-48"
              />
              <AddressFilter
                label="Purpose"
                value={filters.purpose ?? ""}
                onApply={(value) => go({ purpose: value || undefined })}
                clean={(text) => text.toUpperCase()}
                maxLength={MAX_PURPOSE_CODE}
                mono
                className="w-44"
              />
              <AddressFilter
                label="Currency"
                value={filters.currency ?? ""}
                onApply={(value) => go({ currency: value || undefined })}
                clean={(text) => text.replace(/[^a-z]/gi, "").toUpperCase()}
                maxLength={3}
                mono
                className="w-32"
              />
            </>
          }
          actions={can.open ? <OpenWalletButton /> : undefined}
        />
      </div>
      {data.totalRecords === 0 ? (
        <section className="rounded-xl border border-psp-line surface-card">
          <StateMessage
            title={filtered ? "No wallets match these filters." : "No wallets yet."}
            body={
              filtered
                ? "Clear the filters to see every wallet."
                : "A wallet is a department's budget. Open one, then allocate a budget to it."
            }
          />
        </section>
      ) : (
        <section
          aria-label="Department wallets"
          className="overflow-hidden rounded-xl border border-psp-line surface-card"
        >
          <DataTable
            columns={columns}
            rows={data.records}
            getRowId={(row) => row.walletId}
            label="Department wallets"
            framed={false}
            look="modern"
            onRowOpen={(row) => router.push(`/finance/wallets/${row.walletId}`)}
            rowOpenLabel={(row) => `Open ${row.displayName}`}
          />
          <div className="border-t border-psp-divider px-5">
            <Pagination
              layout="centered"
              page={filters.page}
              pageSize={size}
              totalItems={data.totalRecords}
              onPageChange={(page) => {
                go({ page, pageSize: nextSize.current ?? size });
                nextSize.current = null;
              }}
              onPageSizeChange={(next) => {
                nextSize.current = next;
              }}
            />
          </div>
        </section>
      )}
    </>
  );
}
