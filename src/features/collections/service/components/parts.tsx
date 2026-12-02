"use client";
import { fieldLabel } from "@/lib/field-label";
import { type DataColumn } from "@/components/data-table/data-table";
import { dateSortValue, textSortValue } from "@/components/data-table/sorting";
import { AlertBanner } from "@/components/ui/alert-banner";
import { Button } from "@/components/ui/button";
import { Identifier } from "@/components/ui/identifier";
import { StatusBadge } from "@/components/ui/status-badge";
import { statusLook } from "@/lib/status";
import { cn } from "@/lib/utils";
import { formatDateTime } from "@/lib/time";
import {
  accountLabel,
  formatAmount,
  LOOKUP_ENDPOINTS,
  payerNumberFromRequest,
  payerNumberHidden,
  PAYMENT_MODE_LABELS,
  PUSH_STATUS_LOOKS,
  readServiceTime,
  rowTime,
  STATUS_LOOKS,
  type EndpointHealthSummary,
  type LookupEndpoint,
  type LookupRow,
  type LookupSource,
  type ServiceError,
} from "../model";

/** A service time on screen: EAT with its zone, or a dash. */
export const showTime = (value: string | null) => {
  const instant = readServiceTime(value);
  return instant ? formatDateTime(instant) : "—";
};

/** What a failed call said: plain words, the HTTP status, and the body as received. */
export function ServiceErrorNotice({
  error,
  onRetry,
}: {
  error: ServiceError;
  onRetry?: () => void;
}) {
  return (
    <AlertBanner
      tone="danger"
      action={
        onRetry && (
          <Button variant="outline" size="sm" onClick={onRetry}>
            Try again
          </Button>
        )
      }
    >
      <p className="font-semibold">
        {error.endpoint} {error.status === null ? "— no answer" : `— HTTP ${error.status}`}
      </p>
      <p>{error.message}</p>
      {error.body && (
        <details className="mt-2">
          <summary className="cursor-pointer text-note font-semibold">Response body</summary>
          <pre className="mt-2 max-h-64 overflow-auto rounded-lg bg-white/70 p-3 font-mono text-caption text-psp-ink whitespace-pre-wrap">
            {error.body}
          </pre>
        </details>
      )}
    </AlertBanner>
  );
}

export function HealthStrip({
  health,
}: {
  health: Partial<Record<LookupEndpoint, EndpointHealthSummary>>;
}) {
  return (
    <section aria-label="API health" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {LOOKUP_ENDPOINTS.map((endpoint) => {
        const line = health[endpoint];
        const tone = !line ? "neutral" : line.ok ? "success" : "danger";
        return (
          <div
            key={endpoint}
            className="flex flex-col gap-1.5 rounded-xl border border-psp-line surface-card px-4 py-3"
          >
            <span className="flex items-center justify-between gap-2">
              <code className="truncate font-mono text-note font-semibold text-psp-ink">
                {endpoint}
              </code>
              <StatusBadge tone={tone} dot>
                {!line ? "Not called" : line.status === null ? "No answer" : `HTTP ${line.status}`}
              </StatusBadge>
            </span>
            <span className="text-note text-psp-body">
              {line ? (
                <>
                  <span className="figures font-semibold text-psp-ink">{line.durationMs} ms</span>
                  {line.calls > 1 && ` slowest of ${line.calls} calls`}
                  {line.failures > 0 && (
                    <span className="font-semibold text-psp-danger"> · {line.failures} failed</span>
                  )}
                  {" · "}
                  {formatDateTime(line.at)}
                </>
              ) : endpoint.endsWith("{publicId}") ? (
                "Called when a row is opened or a public ID is searched"
              ) : (
                "Waiting for the first refresh"
              )}
            </span>
          </div>
        );
      })}
    </section>
  );
}

export function statusBadge(source: LookupSource, status: string) {
  const look = statusLook(STATUS_LOOKS[source], status);
  return <StatusBadge tone={look.tone}>{look.label}</StatusBadge>;
}

export function columnsFor(source: LookupSource): DataColumn<LookupRow>[] {
  const id: DataColumn<LookupRow> = {
    id: "publicId",
    header: "Public ID",
    cell: (item) => <Identifier value={item.row.publicId} keep={4} />,
    sortValue: (item) => textSortValue(item.row.publicId),
  };
  const status: DataColumn<LookupRow> = {
    id: "status",
    header: "Status",
    cell: (item) => statusBadge(item.source, item.row.status),
    sortValue: (item) => item.row.status,
  };
  const amount: DataColumn<LookupRow> = {
    id: "amount",
    header: "Amount",
    className: "text-right tabular-nums",
    cell: (item) => <span className="figures">{formatAmount(item.row.amount)}</span>,
    sortValue: (item) => (item.row.amount === null ? null : Number(item.row.amount)),
  };
  const time: DataColumn<LookupRow> = {
    id: "time",
    header: source === "requests" ? "Created" : "Received",
    cell: (item) => <span className="whitespace-nowrap">{showTime(rowTime(item))}</span>,
    sortValue: (item) => dateSortValue(readServiceTime(rowTime(item))),
  };
  // Both rows carry the merchant's names and the payer's number (back-office routes only).
  const merchant: DataColumn<LookupRow> = {
    id: "merchant",
    header: "Merchant",
    cell: (item) => {
      const row = item.row;
      if (!row.merchantTradingName && !row.merchantCode)
        return item.source === "receipts" && item.row.status === "SUSPENSE" ? (
          <span className="text-psp-muted">None yet</span>
        ) : (
          "—"
        );
      return (
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-semibold text-psp-ink">
            {row.merchantTradingName ?? row.merchantCode}
          </span>
          <span className="font-mono text-caption text-psp-muted">
            {[row.merchantCode, row.serviceCode].filter(Boolean).join(" · ")}
          </span>
        </span>
      );
    },
    sortValue: (item) => textSortValue(item.row.merchantTradingName),
  };
  const payer: DataColumn<LookupRow> = {
    id: "payer",
    header: "Payer",
    cell: (item) => {
      const name = item.source === "receipts" ? item.row.payerFirstName : null;
      const number = item.row.payerMsisdn;
      const hidden = item.source === "receipts" && payerNumberHidden(item.row);
      if (!name && !number && !hidden) return <span className="text-psp-faint">—</span>;
      return (
        <span className="flex min-w-0 flex-col">
          {name ? (
            <span className="truncate text-psp-ink">{name}</span>
          ) : (
            // The name comes with the paybill's C2B confirmation, which may not have arrived yet.
            item.source === "receipts" && (
              <span
                className="whitespace-nowrap text-caption text-psp-muted"
                title="The name comes with the paybill's confirmation, which hasn't arrived for this payment"
              >
                No name yet
              </span>
            )
          )}
          {number ? (
            <span className={cn("whitespace-nowrap font-mono text-note", name && "text-psp-muted")}>
              {number}
              {item.source === "receipts" && payerNumberFromRequest(item.row) && (
                <span
                  className="ml-1 font-sans text-caption text-psp-muted"
                  title="The provider hid the payer's number; this is the number the payment request was sent to"
                >
                  (from request)
                </span>
              )}
            </span>
          ) : (
            <span
              className="whitespace-nowrap text-caption text-psp-muted"
              title="The provider sent a hashed number, not the phone number"
            >
              Number hidden by provider
            </span>
          )}
        </span>
      );
    },
    sortValue: (item) =>
      textSortValue(
        (item.source === "receipts" ? item.row.payerFirstName : null) ?? item.row.payerMsisdn
      ),
  };
  if (source === "requests") {
    const request = (item: LookupRow) => (item.source === "requests" ? item.row : null);
    return [
      id,
      merchant,
      payer,
      {
        id: "reference",
        header: "Reference code",
        cell: (item) => (
          <span className="font-mono text-note">{request(item)?.referenceCode ?? "—"}</span>
        ),
        sortValue: (item) => textSortValue(request(item)?.referenceCode ?? null),
      },
      {
        id: "merchantReference",
        header: "Merchant reference",
        cell: (item) => (
          <span className="font-mono text-note">
            {request(item)?.merchantTransactionReference ?? "—"}
          </span>
        ),
        sortValue: (item) => textSortValue(request(item)?.merchantTransactionReference ?? null),
      },
      {
        id: "channel",
        header: "Collected via",
        cell: (item) => {
          const row = request(item);
          if (!row) return null;
          const mode = row.paymentMode
            ? (PAYMENT_MODE_LABELS[row.paymentMode] ?? row.paymentMode)
            : null;
          const account = accountLabel(row.collectionAccountName);
          return (
            <span
              className="flex min-w-0 flex-col"
              title={[row.collectionAccountName, row.providerName].filter(Boolean).join(" · ")}
            >
              <span className="truncate text-psp-ink">
                {account ?? row.providerName ?? mode ?? "—"}
              </span>
              <span className="text-caption text-psp-muted">
                {[row.shortcode && `Shortcode ${row.shortcode}`, account && mode]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </span>
          );
        },
        sortValue: (item) => textSortValue(request(item)?.collectionAccountName ?? null),
      },
      {
        id: "description",
        header: "Description",
        cell: (item) => {
          const row = request(item);
          if (!row?.statusDescription && !row?.resultDescription) return "—";
          return (
            <span className="flex min-w-[12rem] max-w-[18rem] flex-col">
              {row.statusDescription && (
                <span className="text-psp-ink">{row.statusDescription}</span>
              )}
              {row.resultDescription && (
                <span className="text-caption text-psp-muted">{row.resultDescription}</span>
              )}
            </span>
          );
        },
        sortValue: (item) => textSortValue(request(item)?.statusDescription ?? null),
      },
      {
        ...amount,
        cell: (item) => {
          const currency = request(item)?.currencyCode;
          return (
            <span className="figures whitespace-nowrap">
              {currency && <span className="mr-1 text-caption text-psp-muted">{currency}</span>}
              {formatAmount(item.row.amount)}
            </span>
          );
        },
      },
      {
        ...status,
        cell: (item) => {
          const row = request(item);
          const push = row?.pushStatus ? statusLook(PUSH_STATUS_LOOKS, row.pushStatus) : null;
          return (
            <span className="flex flex-col items-start gap-1">
              {statusBadge(item.source, item.row.status)}
              {push && <span className="text-caption text-psp-muted">Push: {push.label}</span>}
            </span>
          );
        },
      },
      time,
    ];
  }
  const receipt = (item: LookupRow) => (item.source === "receipts" ? item.row : null);
  return [
    id,
    merchant,
    payer,
    {
      id: "transaction",
      header: "Transaction",
      cell: (item) => {
        const row = receipt(item);
        if (!row) return null;
        // The code the payer used; left out when it is the matched request's own, shown beside it.
        const usedCode =
          row.referenceCode && row.referenceCode !== row.paymentRequestReferenceCode
            ? row.referenceCode
            : null;
        return (
          <span className="flex min-w-0 flex-col">
            <span className="font-mono text-note text-psp-ink">
              {row.providerTransactionId ?? "—"}
            </span>
            {usedCode && (
              <span className="font-mono text-caption text-psp-muted">Ref {usedCode}</span>
            )}
          </span>
        );
      },
      sortValue: (item) => textSortValue(receipt(item)?.providerTransactionId ?? null),
    },
    {
      id: "billRef",
      header: "Bill reference",
      cell: (item) => {
        const value = receipt(item)?.merchantBillRef;
        return value ? (
          <span className="font-mono text-note text-psp-ink">{value}</span>
        ) : (
          <span className="text-psp-faint">—</span>
        );
      },
      sortValue: (item) => textSortValue(receipt(item)?.merchantBillRef ?? null),
    },
    {
      id: "paymentRequest",
      header: "Payment request",
      cell: (item) => {
        const row = receipt(item);
        if (!row?.paymentRequestPublicId)
          return <span className="text-psp-faint">None matched</span>;
        return (
          <span className="flex min-w-0 flex-col items-start gap-1">
            <span className="font-mono text-note text-psp-ink">
              {row.paymentRequestReferenceCode ??
                row.paymentRequestMerchantTransactionReference ??
                "—"}
            </span>
            {row.paymentRequestReferenceCode && row.paymentRequestMerchantTransactionReference && (
              <span className="font-mono text-caption text-psp-muted">
                {row.paymentRequestMerchantTransactionReference}
              </span>
            )}
            {row.paymentRequestStatus && statusBadge("requests", row.paymentRequestStatus)}
          </span>
        );
      },
      sortValue: (item) =>
        textSortValue(
          receipt(item)?.paymentRequestReferenceCode ??
            receipt(item)?.paymentRequestMerchantTransactionReference ??
            null
        ),
    },
    {
      ...amount,
      cell: (item) => {
        const row = receipt(item);
        const charged = row?.totalCharges && Number(row.totalCharges) !== 0;
        return (
          <span className="flex flex-col items-end">
            <span className="figures whitespace-nowrap">
              {row?.currencyCode && (
                <span className="mr-1 text-caption text-psp-muted">{row.currencyCode}</span>
              )}
              {formatAmount(item.row.amount)}
            </span>
            {charged && (
              <span className="figures whitespace-nowrap text-caption text-psp-muted">
                Net {formatAmount(row.netAmount)}
              </span>
            )}
          </span>
        );
      },
    },
    status,
    {
      ...time,
      cell: (item) => {
        const created = receipt(item)?.createdAt ?? null;
        return (
          <span className="flex flex-col">
            <span className="whitespace-nowrap">{showTime(rowTime(item))}</span>
            {created && (
              <span
                className="whitespace-nowrap text-caption text-psp-muted"
                title="When collection-service recorded it"
              >
                Recorded {showTime(created)}
              </span>
            )}
          </span>
        );
      },
    },
  ];
}

/**
 * The record's fields as label → value: every field the service sent, labelled in plain words
 * (the service's own name shows on hover). Times show once, in EAT, with the value sent on hover.
 */
export function RecordFields({ item }: { item: LookupRow }) {
  const entries = Object.entries(item.row) as [string, string | null][];
  return (
    <dl className="grid grid-cols-[minmax(0,13rem)_minmax(0,1fr)] gap-x-6 gap-y-2.5 text-body">
      {entries.map(([key, value]) => (
        <div key={key} className="contents">
          <dt title={key} className="text-note text-psp-muted">
            {fieldLabel(key)}
          </dt>
          <dd className="min-w-0 break-words text-psp-ink">
            {value === null || value === "" ? (
              <span className="text-psp-faint">—</span>
            ) : key === "status" ? (
              statusBadge(item.source, value)
            ) : /At$/.test(key) ? (
              <span title={value}>{showTime(value)}</span>
            ) : (
              <span className={/Id$|Code|Reference/.test(key) ? "font-mono text-note" : undefined}>
                {value}
              </span>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}
