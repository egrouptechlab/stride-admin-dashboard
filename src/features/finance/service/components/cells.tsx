import Link from "next/link";
import { Money } from "@/components/ui/money";
import { StatusBadge } from "@/components/ui/status-badge";
import { ServiceErrorNotice } from "@/features/collections/service/components/parts";
import { AlertBanner } from "@/components/ui/alert-banner";
import { statusLook, type StatusLooks } from "@/lib/status";
import { formatDateTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import {
  ACCOUNT_TYPE_LABELS,
  entryHref,
  isNegativeAmount,
  label,
  OWNER_TYPE_LABELS,
  statementHref,
  type ServiceError,
} from "../model";

/*
 * The finance reports' cells and notices: plain components and helpers, usable from server and
 * client screens alike.
 */

/** A service time on screen, in EAT with its zone; a dash when there is none. */
export const showTime = (value: string | null | undefined) => (value ? formatDateTime(value) : "—");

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

/** A ledger account: its name linking to its statement, its type and number underneath. */
export function AccountCell({
  accountId,
  accountName,
  accountType,
}: {
  accountId: number;
  accountName: string;
  accountType: string;
}) {
  return (
    <span className="flex min-w-0 flex-col">
      <Link
        href={statementHref(accountId)}
        className="truncate font-semibold text-primary hover:underline"
      >
        {accountName}
      </Link>
      <span className="text-note text-psp-muted">
        {label(ACCOUNT_TYPE_LABELS, accountType)} · #{accountId}
      </span>
    </span>
  );
}

/** Who owns an account: the owner kind and its reference (the service sends no names). */
export function OwnerCell({
  ownerType,
  ownerRef,
}: {
  ownerType: string | null;
  ownerRef: string | null;
}) {
  return (
    <span className="flex flex-col">
      <span className="text-psp-ink">{label(OWNER_TYPE_LABELS, ownerType)}</span>
      {ownerRef && <span className="font-mono text-note text-psp-muted">{ownerRef}</span>}
    </span>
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
