"use client";
import { JsonViewer } from "@/components/ui/json-viewer";
import { Panel } from "@/components/ui/panel";
import { RecordHeadline } from "@/components/ui/record-headline";
import type { ServiceRead } from "@/features/collections/service/api";
import { ServiceErrorNotice } from "@/features/collections/service/components/parts";
import { formatAmount } from "@/features/collections/service/model";
import { DESTINATION_LABELS, showPayoutTime, type PayoutRow, type ServiceFields } from "../model";
import { FieldList, PayoutStatus, timeOf } from "./parts";

/** A payout's sub-list (attempts, charges or callbacks): one card per entry, in order. */
function Entries({
  read,
  noun,
  empty,
  heading,
}: {
  read: ServiceRead<ServiceFields[]>;
  noun: string;
  empty: string;
  heading: (entry: ServiceFields, index: number) => string;
}) {
  if (!read.ok) return <ServiceErrorNotice error={read.error} />;
  if (read.data.length === 0) return <p className="text-body text-psp-muted">{empty}</p>;
  return (
    <ol aria-label={noun} className="flex flex-col gap-3">
      {read.data.map((entry, index) => (
        <li key={index} className="rounded-xl border border-psp-line surface-card px-4 py-3">
          <p className="mb-2 flex flex-wrap items-center gap-2 text-body font-semibold text-psp-ink">
            <span>{heading(entry, index)}</span>
            {typeof entry.status === "string" && <PayoutStatus status={entry.status} />}
            <span className="text-note font-normal text-psp-muted">
              {showPayoutTime(timeOf(entry))}
            </span>
          </p>
          <FieldList fields={entry} />
        </li>
      ))}
    </ol>
  );
}

const label = (entry: ServiceFields, keys: string[], fallback: string) => {
  const key = keys.find((name) => typeof entry[name] === "string" && entry[name]);
  return key ? String(entry[key]) : fallback;
};

/**
 * One payout from payout-service: the headline, every field it sent, then what happened to it:
 * each provider attempt, the charges applied at creation and the callbacks received. Each part
 * reads its own endpoint, so one failing never hides the rest. Account numbers are masked;
 * mobile numbers are shown whole.
 */
export function PayoutRecord({
  row,
  body,
  attempts,
  charges,
  callbacks,
}: {
  row: PayoutRow;
  body: string;
  attempts: ServiceRead<ServiceFields[]>;
  charges: ServiceRead<ServiceFields[]>;
  callbacks: ServiceRead<ServiceFields[]>;
}) {
  return (
    <div className="flex flex-col gap-5">
      <RecordHeadline
        kind="Payout"
        reference={row.merchantTransactionId ?? row.payoutId}
        amount={formatAmount(row.amount)}
        currency={row.currency}
        status={<PayoutStatus status={row.status} />}
        message={row.resultDescription}
        facts={[
          { label: "Merchant", value: row.merchantTradingName ?? "—" },
          { label: "Recipient", value: row.recipientName ?? "—" },
          { label: "Recipient number", value: row.recipient ?? "—", mono: true },
          {
            label: "Paid to",
            value: row.destinationType
              ? (DESTINATION_LABELS[row.destinationType] ?? row.destinationType)
              : "—",
          },
          { label: "Source account", value: row.payoutAccountIdentifier ?? "—", mono: true },
          { label: "Created", value: showPayoutTime(row.createdAt) },
          { label: "Submitted", value: showPayoutTime(row.submittedAt) },
          { label: "Completed", value: showPayoutTime(row.completedAt) },
          { label: "Last updated", value: showPayoutTime(row.updatedAt) },
        ]}
        actions={<JsonViewer value={body} title="payout-service response" label="View response" />}
      />
      {row.status === "UNKNOWN" && (
        <p role="status" className="rounded-xl bg-psp-warning-soft px-4 py-3 text-body">
          The provider&apos;s outcome is unknown. Check with the provider before paying this
          recipient again: retrying could pay them twice.
        </p>
      )}
      <div className="grid gap-5 xl:grid-cols-2">
        <Panel title="All fields">
          <FieldList fields={{ ...row }} />
        </Panel>
        <Panel title="Charges">
          <Entries
            read={charges}
            noun="Charges"
            empty="No charges were applied."
            heading={(entry, index) =>
              label(entry, ["chargeTypeName", "chargeTypeCode"], `Charge ${index + 1}`)
            }
          />
        </Panel>
      </div>
      <Panel title="Provider attempts" note="Oldest first">
        <Entries
          read={attempts}
          noun="Provider attempts"
          empty="Not submitted yet: the dispatcher hasn't picked this payout up."
          heading={(entry, index) =>
            `Attempt ${index + 1}${typeof entry.providerName === "string" ? ` · ${entry.providerName}` : ""}`
          }
        />
      </Panel>
      <Panel title="Provider callbacks" note="Oldest first">
        <Entries
          read={callbacks}
          noun="Provider callbacks"
          empty="No callback received yet."
          heading={(_, index) => `Callback ${index + 1}`}
        />
      </Panel>
    </div>
  );
}
