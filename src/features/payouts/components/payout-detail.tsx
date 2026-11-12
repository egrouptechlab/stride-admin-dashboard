import Link from "next/link";
import { FieldGrid } from "@/components/ui/record-parts";
import { Identifier } from "@/components/ui/identifier";
import { JsonViewer } from "@/components/ui/json-viewer";
import { Money } from "@/components/ui/money";
import { Timeline, type TimelineAttempt } from "@/components/ui/timeline";
import { titleCase } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { formatDateTime } from "@/lib/time";
import { Card, MerchantName, Status } from "@/features/collections/components/parts";
import {
  DESTINATION_TYPE_LABELS,
  HOLD_LOOKS,
  ORIGIN_LABELS,
  PAYOUT_ATTEMPT_LOOKS,
  PAYOUT_LOOKS,
  PAYOUT_WEBHOOK_LOOKS,
  PRINCIPAL_LABELS,
  PURPOSE_LABELS,
  RAIL_LABELS,
  SCREENING_LOOKS,
  SCREENING_TYPE_LABELS,
  batchHref,
  labelOf,
  originHref,
  type PayoutDetail,
} from "../model";

const empty = (text: string) => (
  <p className="rounded-[14px] border border-psp-line bg-white p-[18px] text-sm text-psp-muted">
    {text}
  </p>
);

const listClass = "divide-y divide-psp-divider rounded-[14px] border border-psp-line bg-white";
const itemClass = "flex flex-wrap items-center justify-between gap-3 px-[18px] py-3";

/** Where the payout stands, in words, when it hasn't simply finished. */
function StateBanner({ payout }: { payout: PayoutDetail }) {
  const box = (tone: string, text: string) => (
    <p role="status" className={`rounded-xl px-4 py-3 text-sm ${tone}`}>
      {text}
    </p>
  );
  const warn = "bg-psp-warning-soft text-psp-warning";
  const info = "bg-psp-info-soft text-psp-info";
  switch (payout.status) {
    case "FAILED":
    case "RETURNED":
      return (
        <p role="alert" className="rounded-xl bg-psp-danger-soft px-4 py-3 text-sm text-psp-danger">
          <span className="font-mono font-semibold">{payout.failureCode}</span>
          {payout.failureDetail ? ` · ${payout.failureDetail}` : ""}.{" "}
          {payout.hold?.status === "RELEASED" && "The funds hold was released to the merchant."}
        </p>
      );
    case "UNKNOWN":
      return box(
        warn,
        "The provider hasn't confirmed the result. Only a status query settles it; the payout must not be sent again while it is unknown."
      );
    case "PENDING_APPROVAL":
      return box(warn, "Waiting for a second person to approve. The funds are held meanwhile.");
    case "SUBMITTED":
    case "APPROVED":
      return box(
        info,
        "Sent or about to be sent to the provider. The result arrives by callback; refresh to see it."
      );
    default:
      return null;
  }
}

/**
 * One payout (PAY-01): the destination as it was paid, the route and funding account, the ledger
 * hold, every attempt as a timeline (X-07) with the provider's messages, approvals, screening and
 * the merchant's webhooks. Read-only.
 */
export function PayoutDetailView({
  payout,
  canOpenMerchant,
}: {
  payout: PayoutDetail;
  /** psp.merchant.view: the merchant name links to its profile. */
  canOpenMerchant: boolean;
}) {
  const origin = originHref(payout.originReference);
  const attempts: TimelineAttempt[] = payout.attempts.map((attempt) => ({
    id: String(attempt.attemptNo),
    title: `Attempt ${attempt.attemptNo} · ${attempt.provider.name} · ${attempt.requestId}`,
    status: attempt.status,
    events: attempt.events.map((event, index) => ({
      id: `${attempt.attemptNo}-${index}`,
      at: event.createdAt,
      fromStatus: event.fromStatus,
      toStatus: event.toStatus,
      source: event.source,
      resultCode: event.resultCode,
      payload: event.detail ?? undefined,
    })),
  }));
  const messages = payout.attempts.flatMap((attempt) =>
    attempt.messages.map((message) => ({ ...message, attemptNo: attempt.attemptNo }))
  );

  return (
    <div className="flex flex-col gap-6">
      <section
        aria-label="Payout"
        className="flex flex-wrap items-start justify-between gap-4 rounded-[16px] border border-psp-line bg-white p-5"
        style={{
          borderLeft: "4px solid var(--psp-workspace-payouts)",
          backgroundImage:
            "linear-gradient(135deg, color-mix(in srgb, var(--psp-workspace-payouts) 14%, white), white 70%)",
        }}
      >
        <div className="flex min-w-0 flex-col gap-1">
          <p className="font-mono text-[13px] text-psp-body">{payout.clientReference}</p>
          <p className="font-heading text-[26px] font-bold text-psp-ink">
            <Money amount={payout.amount} currency={payout.currency} />
          </p>
          <p className="text-[13.5px] text-psp-body">
            {payout.merchantName} → {payout.recipientName} ·{" "}
            <span className="font-mono">{payout.destinationMasked}</span>
            {payout.destinationInstitution && ` · ${payout.destinationInstitution}`}
          </p>
        </div>
        <Status looks={PAYOUT_LOOKS} value={payout.status} />
      </section>

      <StateBanner payout={payout} />

      <Card title="Payout">
        <FieldGrid
          fields={[
            ["Payout id", <Identifier key="id" value={payout.publicId} />],
            [
              "Merchant",
              <MerchantName
                key="m"
                id={payout.merchantId}
                name={payout.merchantName}
                canOpen={canOpenMerchant}
              />,
            ],
            ["Client reference", <Identifier key="r" value={payout.clientReference} />],
            ["Purpose", labelOf(PURPOSE_LABELS, payout.purpose)],
            [
              "Origin",
              <span key="o">
                {labelOf(ORIGIN_LABELS, payout.originSystem)}
                {payout.originReference &&
                  (origin ? (
                    <>
                      {" · "}
                      <Link
                        href={origin}
                        className="text-primary underline-offset-2 hover:underline"
                      >
                        {payout.originReference}
                      </Link>
                    </>
                  ) : (
                    <span className="font-mono font-normal"> · {payout.originReference}</span>
                  ))}
              </span>,
            ],
            [
              "Requested by",
              payout.requestedBy
                ? `${payout.requestedBy.name} (${labelOf(PRINCIPAL_LABELS, payout.requestedBy.type)})`
                : "The platform",
            ],
            [
              "Batch",
              payout.batch ? (
                <Link
                  key="b"
                  href={batchHref(payout.batch.publicId)}
                  className="font-mono text-primary underline-offset-2 hover:underline"
                >
                  {payout.batch.clientBatchReference}
                </Link>
              ) : (
                "None"
              ),
            ],
            ["Narration", payout.narration ?? "—"],
            ["Created", formatDateTime(payout.createdAt)],
            ["Scheduled for", payout.scheduledFor ? formatDateTime(payout.scheduledFor) : "Now"],
          ]}
        />
      </Card>

      <Card title="Destination" note="As it was paid, even if the beneficiary changed later">
        <FieldGrid
          fields={[
            ["Recipient", payout.recipientName],
            ["Type", labelOf(DESTINATION_TYPE_LABELS, payout.destinationType)],
            [
              "Destination",
              <span key="d" className="font-mono">
                {payout.destinationMasked}
              </span>,
            ],
            ["Bank or provider", payout.destinationInstitution ?? "—"],
            ["Country", payout.countryCode],
          ]}
        />
      </Card>

      <Card title="Money and hold">
        <FieldGrid
          fields={[
            [
              "Amount (to the recipient)",
              <Money key="a" amount={payout.amount} currency={payout.currency} />,
            ],
            [
              "Fee (charged to the merchant)",
              <Money key="f" amount={payout.feeAmount} currency={payout.currency} />,
            ],
            [
              "Total debit",
              <Money key="t" amount={payout.totalDebit} currency={payout.currency} />,
            ],
            [
              "Ledger hold",
              payout.hold ? (
                <span key="h" className="inline-flex flex-wrap items-center gap-2">
                  <span className="font-mono">{payout.hold.reference}</span>
                  <Status looks={HOLD_LOOKS} value={payout.hold.status} />
                </span>
              ) : (
                "No funds held yet"
              ),
            ],
            [
              "Held amount",
              payout.hold ? (
                <Money key="ha" amount={payout.hold.amount} currency={payout.currency} />
              ) : (
                "—"
              ),
            ],
            [
              "Funds reserved",
              payout.fundsReservedAt ? formatDateTime(payout.fundsReservedAt) : "—",
            ],
            ["Hold closed", payout.hold?.closedAt ? formatDateTime(payout.hold.closedAt) : "—"],
            ["Completed", payout.completedAt ? formatDateTime(payout.completedAt) : "—"],
          ]}
        />
      </Card>

      <Card title="Route and funding">
        {payout.route && payout.fundingAccount ? (
          <FieldGrid
            fields={[
              ["Rail", labelOf(RAIL_LABELS, payout.route.rail)],
              ["Funding account", payout.fundingAccount.name],
              ["Sent through", payout.fundingAccount.providerName],
              ["Account type", titleCase(payout.fundingAccount.accountType)],
              [
                "Route band",
                <span key="b">
                  <Money amount={payout.route.minAmount} currency={payout.currency} /> –{" "}
                  <Money amount={payout.route.maxAmount} currency={payout.currency} />
                </span>,
              ],
              ["Route priority", String(payout.route.priority)],
              ["Submitted", payout.submittedAt ? formatDateTime(payout.submittedAt) : "—"],
            ]}
          />
        ) : (
          empty("No route yet: the payout service chooses one when it submits the payout.")
        )}
      </Card>

      <Card
        title="Attempts"
        note="Oldest first · provider codes as received · times in East Africa Time"
      >
        <Timeline attempts={attempts} looks={PAYOUT_ATTEMPT_LOOKS} />
        {payout.attempts.length > 0 && (
          <ul className={listClass}>
            {payout.attempts.map((attempt) => (
              <li key={attempt.attemptNo} className="px-[18px] py-3">
                <p className="mb-2 text-[13.5px] font-semibold text-psp-ink">
                  Attempt {attempt.attemptNo} · {labelOf(RAIL_LABELS, attempt.rail)}
                </p>
                <dl className="grid gap-x-5 gap-y-2 text-[13.5px] sm:grid-cols-3">
                  {(
                    [
                      ["Our request id", attempt.requestId],
                      ["Provider receipt", attempt.receipt ?? "—"],
                      ["Result code", attempt.resultCode ?? "—"],
                      ["Result", attempt.resultDesc ?? "—"],
                      [
                        "Retry safe",
                        attempt.failureIsFinal === null
                          ? "—"
                          : attempt.failureIsFinal
                            ? "No, final"
                            : "Yes, not final",
                      ],
                      ["Name returned", attempt.recipientNameReturned ?? "—"],
                      [
                        "Provider fee",
                        attempt.providerFee
                          ? formatMoney(attempt.providerFee, payout.currency)
                          : "—",
                      ],
                      ["Status checks", String(attempt.statusCheckCount)],
                    ] as const
                  ).map(([label, value]) => (
                    <div key={label} className="flex min-w-0 flex-col">
                      <dt className="text-[12px] text-psp-faint">{label}</dt>
                      <dd className="break-words font-mono text-[13px]">{value}</dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Provider messages" note="As sent, numbers masked">
        {messages.length ? (
          <ul className={listClass}>
            {messages.map((message) => (
              <li key={message.id} className={itemClass}>
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="font-semibold">
                    {titleCase(message.messageType)} · attempt {message.attemptNo}
                  </span>
                  <span className="text-[12.5px] text-psp-body">
                    <span className="font-mono">{message.providerMessageId}</span> · received{" "}
                    {formatDateTime(message.receivedAt)}
                  </span>
                </span>
                <JsonViewer
                  value={message.rawPayload}
                  title={`${titleCase(message.messageType)} payload`}
                />
              </li>
            ))}
          </ul>
        ) : (
          empty("No messages from the provider yet.")
        )}
      </Card>

      <Card title="Approvals">
        {payout.approvals.length ? (
          <ul className={listClass}>
            {payout.approvals.map((approval, index) => (
              <li key={index} className={itemClass}>
                <span className="flex flex-col gap-0.5">
                  <span className="font-semibold">
                    {approval.approver?.name ?? "—"}
                    {approval.approver && (
                      <span className="font-normal text-psp-body">
                        {" "}
                        ({labelOf(PRINCIPAL_LABELS, approval.approver.type)})
                      </span>
                    )}
                  </span>
                  <span className="text-[12.5px] text-psp-body">
                    {formatDateTime(approval.decidedAt)}
                    {approval.comment && ` · ${approval.comment}`}
                  </span>
                </span>
                <Status
                  looks={{
                    APPROVED: { label: "Approved", tone: "success" },
                    REJECTED: { label: "Rejected", tone: "danger" },
                  }}
                  value={approval.decision}
                />
              </li>
            ))}
          </ul>
        ) : (
          empty(
            payout.status === "PENDING_APPROVAL"
              ? "No decision yet."
              : "No approval was needed for this payout."
          )
        )}
      </Card>

      <Card title="Screening">
        {payout.screening.length ? (
          <ul className={listClass}>
            {payout.screening.map((screening) => (
              <li key={screening.screeningType} className={itemClass}>
                <span className="flex flex-col gap-0.5">
                  <span className="font-semibold">
                    {labelOf(SCREENING_TYPE_LABELS, screening.screeningType)}
                  </span>
                  <span className="text-[12.5px] text-psp-body">
                    {screening.vendor}
                    {screening.vendorReference && ` · ${screening.vendorReference}`} · checked{" "}
                    {formatDateTime(screening.checkedAt)}
                    {screening.reviewOutcome &&
                      ` · closed as ${titleCase(screening.reviewOutcome).toLowerCase()} by ${screening.reviewedBy ?? "—"}`}
                  </span>
                </span>
                <Status looks={SCREENING_LOOKS} value={screening.result} />
              </li>
            ))}
          </ul>
        ) : (
          empty("Not screened yet.")
        )}
      </Card>

      <Card title="Merchant webhooks">
        {payout.webhooks.length ? (
          <ul className={listClass}>
            {payout.webhooks.map((hook) => (
              <li key={hook.id} className={itemClass}>
                <span className="flex flex-col gap-0.5">
                  <span className="font-semibold">{titleCase(hook.eventType)}</span>
                  <span className="text-[12.5px] text-psp-body">
                    Created {formatDateTime(hook.createdAt)} · {hook.attemptCount}{" "}
                    {hook.attemptCount === 1 ? "attempt" : "attempts"}
                    {hook.nextAttemptAt && ` · next try ${formatDateTime(hook.nextAttemptAt)}`}
                  </span>
                </span>
                <Status looks={PAYOUT_WEBHOOK_LOOKS} value={hook.status} />
              </li>
            ))}
          </ul>
        ) : (
          empty("No webhooks for this payout. The merchant may not have a payout webhook URL set.")
        )}
      </Card>
    </div>
  );
}
