import type { ReactNode } from "react";
import Link from "next/link";
import { Money } from "@/components/ui/money";
import { StatusBadge } from "@/components/ui/status-badge";
import { ServiceErrorNotice } from "@/features/collections/service/components/parts";
import { AlertBanner } from "@/components/ui/alert-banner";
import { statusLook, type StatusLooks } from "@/lib/status";
import { formatDateTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { entryHref, isNegativeAmount, statementHref, type ServiceError } from "../model";

/*
 * The finance reports' cells and notices: plain components and helpers, usable from server and
 * client screens alike.
 */

/** A service time on screen, in EAT with its zone; a dash when there is none. */
export const showTime = (value: string | null | undefined) => (value ? formatDateTime(value) : "—");

/** One value in a cell, in the table's ink; a dash when there is none. */
export function Plain({ value, mono = false }: { value: ReactNode; mono?: boolean }) {
  if (value === null || value === undefined || value === "")
    return <span className="text-psp-faint">—</span>;
  return (
    <span className={cn("truncate text-psp-ink", mono && "font-mono text-note")}>{value}</span>
  );
}

/**
 * A name with the reference it stands for underneath (`Acme Stores` over `#900001`). Without a name,
 * only the reference shows, as before finance-service sent names.
 */
export function NamedRef({
  name,
  reference,
}: {
  name: string | null | undefined;
  reference: string | number | null | undefined;
}) {
  const ref =
    reference === null || reference === undefined || reference === "" ? null : `#${reference}`;
  if (!name) return <Plain value={ref} mono />;
  return (
    <span className="flex min-w-0 flex-col">
      <span className="truncate text-psp-ink">{name}</span>
      {ref && <span className="font-mono text-note text-psp-muted">{ref}</span>}
    </span>
  );
}

/** A time in its own cell: EAT with its zone, on one line. */
export function TimeCell({ value }: { value: string | null | undefined }) {
  if (!value) return <span className="text-psp-faint">—</span>;
  return <span className="whitespace-nowrap text-note text-psp-body">{formatDateTime(value)}</span>;
}

/** A status as a badge, through the module's look map; an unknown value shows as sent. */
export function Status({ looks, value }: { looks: StatusLooks; value: string }) {
  const look = statusLook(looks, value);
  return <StatusBadge tone={look.tone}>{look.label}</StatusBadge>;
}

/**
 * An amount with tabular figures. `problem` turns a negative red where negative means something
 * is wrong (a break, a shortfall); elsewhere it stays neutral.
 */
export function Amount({
  amount,
  currency,
  problem = false,
  strong = false,
}: {
  amount: string | null | undefined;
  currency: string;
  problem?: boolean;
  strong?: boolean;
}) {
  return (
    <Money
      amount={amount}
      currency={currency}
      problem={problem && isNegativeAmount(amount)}
      className={cn(strong && "font-semibold text-psp-ink")}
    />
  );
}

/** A ledger account's name, linking to its statement: one value for its own cell. */
export function AccountLink({
  accountId,
  accountName,
}: {
  accountId: number;
  accountName: string;
}) {
  return (
    <Link
      href={statementHref(accountId)}
      className="truncate font-semibold text-primary hover:underline"
    >
      {accountName}
    </Link>
  );
}

/** A journal entry's number, linking to the entry. */
export function EntryLink({ id }: { id: number | null }) {
  if (id === null) return <span className="text-psp-muted">—</span>;
  return (
    <Link href={entryHref(id)} className="font-mono font-semibold text-primary hover:underline">
      JE-{id}
    </Link>
  );
}

/** What a failed load said, as a banner (with a retry when given); plain words otherwise. */
export function ReportProblem({
  error,
  onRetry,
}: {
  error: ServiceError | string;
  onRetry?: () => void;
}) {
  return typeof error === "string" ? (
    <AlertBanner tone="danger">{error}</AlertBanner>
  ) : (
    <ServiceErrorNotice error={error} onRetry={onRetry} />
  );
}
