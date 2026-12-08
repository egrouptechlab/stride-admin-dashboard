"use client";
import { useRouter } from "next/navigation";
import { Landmark, Radio } from "lucide-react";
import { FilterSelect, ListToolbar } from "@/components/data-table/list-toolbar";
import { PeriodStatement } from "@/components/dashboard/period-statement";
import type { DataColumn } from "@/components/data-table/data-table";
import { textSortValue } from "@/components/data-table/sorting";
import { formatCount } from "@/features/collections/service/model";
import { Status } from "@/features/collections/config/components/form-kit";
import { LocalList, optionsOf } from "@/features/collections/config/components/list-kit";
import type { FilterOption, ServiceFields } from "../model";

/** The first of `keys` that holds text, as text; the service's names have varied. */
const pick = (fields: ServiceFields, keys: string[]) => {
  const key = keys.find((name) => typeof fields[name] === "string" && fields[name]);
  return key ? String(fields[key]) : "";
};

/** One account as the table reads it (`GET /ops/payouts/accounts`), every field one value. */
interface AccountRow {
  key: string;
  identifier: string;
  name: string;
  accountType: string;
  currency: string;
  providerName: string;
  providerCode: string;
  accountStatus: string;
  assignmentStatus: string;
}

const toRow = (fields: ServiceFields, index: number): AccountRow => {
  const identifier = pick(fields, ["identifier", "payoutAccountIdentifier", "shortcode"]);
  return {
    key: `${identifier || "account"}-${index}`,
    identifier,
    name: pick(fields, ["name", "payoutAccountName", "accountName"]),
    accountType: pick(fields, ["accountType", "type"]),
    currency: pick(fields, ["currencyCode", "currency"]),
    providerName: pick(fields, ["providerName"]),
    providerCode: pick(fields, ["providerCode"]),
    accountStatus: pick(fields, ["accountStatus", "status"]),
    assignmentStatus: pick(fields, ["assignmentStatus"]),
  };
};

/** "B2C_SHORTCODE" → "B2C shortcode": the service's value, readable. */
const words = (value: string) =>
  value ? value.charAt(0) + value.slice(1).toLowerCase().replace(/_/g, " ") : "—";

const STATUS_LOOKS = {
  ACTIVE: { label: "Active", tone: "success" },
  INACTIVE: { label: "Inactive", tone: "neutral" },
  SUSPENDED: { label: "Suspended", tone: "warning" },
  CLOSED: { label: "Closed", tone: "neutral" },
} as const;

const text = (value: string, mono = false) =>
  value ? (
    <span className={mono ? "font-mono text-note font-semibold text-psp-ink" : "text-psp-ink"}>
      {value}
    </span>
  ) : (
    <span className="text-psp-muted">—</span>
  );

const status = (value: string) =>
  value ? <Status value={value} looks={STATUS_LOOKS} /> : <span className="text-psp-muted">—</span>;

const columns: DataColumn<AccountRow>[] = [
  {
    id: "identifier",
    header: "Shortcode / account",
    pinned: true,
    cell: (row) => text(row.identifier, true),
    sortValue: (row) => textSortValue(row.identifier),
  },
  {
    id: "name",
    header: "Account name",
    cell: (row) => text(row.name),
    sortValue: (row) => textSortValue(row.name),
  },
  {
    id: "type",
    header: "Account type",
    cell: (row) => words(row.accountType),
    sortValue: (row) => textSortValue(row.accountType),
  },
  {
    id: "currency",
    header: "Currency",
    cell: (row) => text(row.currency),
    sortValue: (row) => textSortValue(row.currency),
  },
  {
    id: "provider",
    header: "Provider",
    cell: (row) => text(row.providerName),
    sortValue: (row) => textSortValue(row.providerName),
  },
  {
    id: "providerCode",
    header: "Provider code",
    cell: (row) => text(row.providerCode, true),
    sortValue: (row) => textSortValue(row.providerCode),
  },
  {
    id: "accountStatus",
    header: "Account status",
    cell: (row) => status(row.accountStatus),
    sortValue: (row) => row.accountStatus,
  },
  {
    id: "assignmentStatus",
    header: "Assignment status",
    cell: (row) => status(row.assignmentStatus),
    sortValue: (row) => row.assignmentStatus,
  },
];

/** Payouts go out from an account only when both the account and its assignment are active. */
const usable = (row: AccountRow) =>
  row.accountStatus === "ACTIVE" && (!row.assignmentStatus || row.assignmentStatus === "ACTIVE");

/** Which merchant's accounts to show: the choice goes in the address, so the page reads it. */
export function MerchantPicker({
  merchants,
  merchantId,
}: {
  /** payout-service's merchants; null when they couldn't be loaded. */
  merchants: FilterOption[] | null;
  merchantId: string;
}) {
  const router = useRouter();
  return (
    <ListToolbar
      filters={
        <FilterSelect
          label="Merchant"
          value={merchantId}
          onChange={(value) =>
            router.push(
              value
                ? `/payouts/accounts?merchant=${encodeURIComponent(value)}`
                : "/payouts/accounts"
            )
          }
        >
          <option value="">
            {merchants === null ? "Merchants unavailable" : "Choose a merchant"}
          </option>
          {(merchants ?? []).map((merchant) => (
            <option key={merchant.id} value={String(merchant.id)}>
              {merchant.label}
            </option>
          ))}
        </FilterSelect>
      }
    />
  );
}

/**
 * The payout sources assigned to one merchant (`GET /ops/payouts/accounts`), as a table: account,
 * type, currency, provider, and the account's and assignment's status.
 */
export function PayoutAccounts({
  accounts,
  merchantName,
}: {
  accounts: ServiceFields[];
  merchantName: string;
}) {
  const rows = accounts.map(toRow);
  const active = rows.filter(usable).length;
  const providers = new Set(
    rows.map((row) => row.providerName || row.providerCode).filter(Boolean)
  );
  return (
    <div className="flex flex-col gap-4">
      <PeriodStatement
        compact
        label="Payout account figures"
        figures={[
          {
            id: "all",
            icon: Landmark,
            hue: "blue",
            label: "Payout accounts",
            value: formatCount(rows.length),
            note: `Assigned to ${merchantName}`,
          },
          {
            id: "active",
            icon: Landmark,
            hue: "teal",
            label: "Active",
            value: formatCount(active),
            note: active
              ? "Account and assignment both active"
              : rows.length
                ? "No payouts can go out"
                : "No account assigned",
            warn: rows.length > 0 && active === 0,
          },
          {
            id: "providers",
            icon: Radio,
            hue: "violet",
            label: "Providers",
            value: formatCount(providers.size),
            note: providers.size ? [...providers].sort().join(", ") : "None",
          },
        ]}
      />
      <LocalList
        label="Payout accounts"
        rows={rows}
        columns={columns}
        getRowId={(row) => row.key}
        search={{
          label: "Search payout accounts",
          placeholder: "Shortcode or name",
          text: (row) => `${row.identifier} ${row.name}`,
        }}
        filters={[
          {
            id: "currency",
            label: "Currency",
            options: optionsOf(rows, (row) => row.currency),
            value: (row) => row.currency,
          },
          {
            id: "provider",
            label: "Provider",
            options: optionsOf(rows, (row) => row.providerName),
            value: (row) => row.providerName,
          },
          {
            id: "status",
            label: "Account status",
            options: optionsOf(rows, (row) => row.accountStatus, words),
            value: (row) => row.accountStatus,
          },
        ]}
        empty={{
          title: "No payout accounts",
          body: `No payout account is assigned to ${merchantName}.`,
        }}
      />
    </div>
  );
}
