"use client";
import { useState } from "react";
import { ArrowDownToLine, ArrowUpFromLine, Lock, ListOrdered } from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { ListPeriodBar } from "@/components/dashboard/list-period-bar";
import { PeriodStatement } from "@/components/dashboard/period-statement";
import { ExportButton } from "@/components/ui/export-button";
import { Identifier } from "@/components/ui/identifier";
import { formatMoney } from "@/lib/money";
import { eatToday } from "@/lib/time";
import { cn } from "@/lib/utils";
import { formatCount } from "@/features/collections/service/model";
import { MAX_PERIOD_DAYS } from "../../service/model";
import { Amount, Plain, ReportProblem, showTime, TimeCell } from "../../service/components/cells";
import { useReportList } from "../../service/components/parts";
import { exportWalletStatementAction, loadWalletStatementAction } from "../statement-actions";
import {
  MOVEMENT_TYPES,
  type WalletStatement,
  type WalletStatementLine,
  type WalletStatementQuery,
} from "../model";
import type { ServiceError } from "../../service/model";

function columnsFor(currency: string, selfId: number): DataColumn<WalletStatementLine>[] {
  return [
    { id: "time", header: "Time", cell: (row) => <TimeCell value={row.effectiveAt} /> },
    {
      id: "movement",
      header: "Movement",
      cell: (row) => {
        const kind = MOVEMENT_TYPES[row.movementType];
        return (
          <span className="flex flex-col">
            <span className="text-psp-ink">{kind?.label ?? row.movementType}</span>
            {kind && <span className="text-note text-psp-muted">{kind.note}</span>}
          </span>
        );
      },
    },
    {
      id: "reference",
      header: "Reference",
      cell: (row) =>
        row.reference ? <Identifier value={row.reference} /> : <Plain value={null} />,
    },
    {
      id: "amount",
      header: "Amount",
      className: "text-right",
      cell: (row) => <Amount amount={row.amount} currency={currency} strong />,
    },
    {
      id: "available",
      header: "Available after",
      className: "text-right",
      cell: (row) => <Amount amount={row.availableAfter} currency={currency} />,
    },
    {
      id: "reserved",
      header: "Reserved after",
      className: "text-right",
      cell: (row) => <Amount amount={row.reservedAfter} currency={currency} />,
    },
    {
      id: "actor",
      header: "Done by",
      cell: (row) => (
        <Plain
          value={row.actorId === null ? null : row.actorId === selfId ? "You" : `#${row.actorId}`}
        />
      ),
    },
  ];
}

/**
 * One department wallet's statement for a period of EAT days: the budget before it and at its
 * end (the service's, whatever page is shown), then each movement that changed it, oldest first.
 */
export function WalletStatementView({
  initial,
  initialError,
  initialQuery,
  selfId,
  canExport,
}: {
  initial: WalletStatement | null;
  initialError: ServiceError | null;
  initialQuery: WalletStatementQuery;
  selfId: number;
  canExport: boolean;
}) {
  const list = useReportList(initialQuery, initial, initialError, loadWalletStatementAction);
  const { query } = list;
  // A failed reload keeps the last good statement on screen.
  const data = list.data ?? initial;
  const [today] = useState(() => eatToday());
  const currency = data?.currency ?? "KES";

  return (
    <div className="flex flex-col gap-5">
      <ListPeriodBar
        range={{ fromDay: query.fromDay, toDay: query.toDay }}
        today={today}
        onChange={(range) => list.update(range)}
        onRefresh={() => list.load(query)}
        busy={list.pending}
        all=""
        allowAll={false}
        caption="Live from Finance · EAT days, by when each movement took effect"
        hint="effective on, East Africa Time"
        maxDays={MAX_PERIOD_DAYS}
      />

      {data && (
        <PeriodStatement
          compact
          label="Statement figures"
          figures={[
            {
              id: "opening",
              icon: ArrowDownToLine,
              hue: "grey",
              label: "Available at the start",
              value: formatMoney(data.openingAvailable, currency),
              note: `Before ${showTime(data.from)}`,
            },
            {
              id: "closing",
              icon: ArrowUpFromLine,
              hue: "blue",
              label: "Available at the end",
              value: formatMoney(data.closingAvailable, currency),
              note: `At ${showTime(data.to)}`,
            },
            {
              id: "reserved",
              icon: Lock,
              hue: "violet",
              label: "Reserved at the end",
              value: formatMoney(data.closingReserved, currency),
              note: `${formatMoney(data.openingReserved, currency)} at the start`,
            },
            {
              id: "lines",
              icon: ListOrdered,
              hue: "grey",
              label: "Movements",
              value: formatCount(data.lines.totalRecords),
            },
          ]}
        />
      )}

      {list.error && <ReportProblem error={list.error} onRetry={() => list.load(query)} />}

      <div className="flex justify-end">
        <ExportButton
          exportAction={() => exportWalletStatementAction(query)}
          disabled={!canExport || !data}
          iconOnly
        />
      </div>

      <section
        aria-label="Wallet movements"
        aria-busy={list.pending}
        className={cn(
          "overflow-hidden rounded-xl surface-paper transition-opacity",
          list.pending && "opacity-60"
        )}
      >
        <DataTable
          framed={false}
          look="modern"
          label="Wallet movements"
          columns={columnsFor(currency, selfId)}
          rows={data?.lines.records ?? []}
          getRowId={(row) => row.movementId}
          loading={list.pending && !data}
          openButton={false}
          empty={{
            title: "No budget moved in this period",
            body: "Choose a longer period to see earlier movements.",
          }}
        />
        <div className="border-t border-psp-divider px-5 py-3">
          <Pagination
            page={query.page}
            pageSize={query.pageSize as PageSize}
            totalItems={data?.lines.totalRecords ?? 0}
            onPageChange={list.toPage}
            onPageSizeChange={(pageSize) => list.update({ pageSize })}
            hint="In the order they changed the budget"
          />
        </div>
      </section>
    </div>
  );
}
