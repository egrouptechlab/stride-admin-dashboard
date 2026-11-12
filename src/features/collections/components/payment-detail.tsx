import { FieldGrid } from "@/components/ui/record-parts";
import { Identifier } from "@/components/ui/identifier";
import { JsonViewer } from "@/components/ui/json-viewer";
import { Money } from "@/components/ui/money";
import { titleCase } from "@/lib/format";
import { formatDateTime } from "@/lib/time";
import {
  DECISION_LOOKS,
  PAYMENT_LOOKS,
  REQUEST_LOOKS,
  SOURCE_LABELS,
  type PaymentDetail,
} from "../model";
import { notPostedFor } from "../reference";
import { Card, RecordLink, Status, WebhookList, MerchantName, requestHref } from "./parts";

/**
 * One received payment (COL-01): its source, every provider message for its receipt (an STK
 * callback and a C2B confirmation can both report it), its allocation, any suspense case, the
 * ledger posting and the merchant's webhooks. Read-only.
 */
export function PaymentDetailView({
  payment,
  canOpenMerchant,
  now = new Date(),
}: {
  payment: PaymentDetail;
  /** psp.merchant.view: the merchant name links to its profile. */
  canOpenMerchant: boolean;
  now?: Date;
}) {
  const waiting = notPostedFor(payment, now);
  return (
    <div className="flex flex-col gap-6">
      <section
        aria-label="Payment"
        className="flex flex-wrap items-start justify-between gap-4 rounded-[16px] border border-psp-line bg-white p-5"
        style={{
          borderLeft: "4px solid var(--psp-workspace-collections)",
          backgroundImage:
            "linear-gradient(135deg, color-mix(in srgb, var(--psp-workspace-collections) 14%, white), white 70%)",
        }}
      >
        <div className="flex min-w-0 flex-col gap-1">
          <Identifier value={payment.receipt} keep={12} className="text-psp-body" />
          <p className="font-heading text-[26px] font-bold text-psp-ink">
            <Money amount={payment.amount} currency={payment.currency} />
          </p>
          <p className="text-[13.5px] text-psp-body">
            {SOURCE_LABELS[payment.source] ?? payment.source} · paybill {payment.paybill.shortcode}{" "}
            · {formatDateTime(payment.receivedAt)}
          </p>
        </div>
        <Status
          looks={PAYMENT_LOOKS}
          value={payment.status}
          description={payment.statusDescription}
        />
      </section>

      {waiting && (
        <p
          role="status"
          className="rounded-xl bg-psp-warning-soft px-4 py-3 text-sm font-semibold text-psp-warning"
        >
          Not yet posted to the ledger · waiting {waiting} since it was received.
        </p>
      )}

      <Card title="Allocation">
        <FieldGrid
          fields={[
            [
              "Merchant",
              <MerchantName
                key="m"
                id={payment.merchantId}
                name={payment.merchantName}
                canOpen={canOpenMerchant}
              />,
            ],
            ["Service", payment.serviceCode ?? "—"],
            ["Matched by", payment.allocationMethod ? titleCase(payment.allocationMethod) : "—"],
            ["Merchant's bill ref", payment.merchantBillRef ?? "—"],
            ["Allocated", payment.allocatedAt ? formatDateTime(payment.allocatedAt) : "—"],
            ["Amount", <Money key="a" amount={payment.amount} currency={payment.currency} />],
            ["Fee", <Money key="f" amount={payment.feeAmount} currency={payment.currency} />],
            [
              "Net to merchant",
              <Money key="n" amount={payment.netAmount} currency={payment.currency} />,
            ],
          ]}
        />
      </Card>

      <Card title="Source">
        <div className="rounded-[14px] border border-psp-line bg-white p-[18px] text-sm">
          {payment.request ? (
            <span className="flex flex-wrap items-center gap-2">
              STK push for request
              <RecordLink
                href={requestHref(payment.request.publicId)}
                label={<span className="font-mono">{payment.request.merchantTransactionId}</span>}
                looks={REQUEST_LOOKS}
                status={payment.request.status}
              />
            </span>
          ) : (
            <span>
              Paid on paybill {payment.paybill.shortcode}; the messages below are the source.
            </span>
          )}
        </div>
      </Card>

      <Card title="Provider callbacks" note="Every callback for this receipt, oldest first">
        {payment.messages.length ? (
          <ul className="flex flex-col gap-3">
            {payment.messages.map((message) => (
              <li
                key={message.id}
                className="rounded-[14px] border border-psp-line bg-white p-[18px]"
              >
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[14.5px] font-semibold">
                    {titleCase(message.stage)} · {formatDateTime(message.createdAt)}
                  </span>
                  <span className="flex items-center gap-2">
                    <Status looks={DECISION_LOOKS} value={message.decision} />
                    <JsonViewer
                      value={message.rawPayload}
                      title={`${titleCase(message.stage)} payload`}
                    />
                  </span>
                </div>
                <FieldGrid
                  fields={[
                    [
                      "Account number",
                      message.billRefRaw ? (
                        <span key="b" className="font-mono">
                          {message.billRefRaw}
                        </span>
                      ) : (
                        "—"
                      ),
                    ],
                    [
                      "Amount",
                      <Money key="a" amount={message.rawAmount} currency={message.currency} />,
                    ],
                    [
                      "Payer",
                      message.payerMasked ? (
                        <span key="p" className="font-mono">
                          {message.payerMasked}
                        </span>
                      ) : (
                        "—"
                      ),
                    ],
                    ["Matched by", titleCase(message.matchMethod)],
                    ["Reason", message.reasonCode ? titleCase(message.reasonCode) : "—"],
                    [
                      "Provider time",
                      message.providerTime ? formatDateTime(message.providerTime) : "—",
                    ],
                  ]}
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-[14px] border border-psp-line bg-white p-[18px] text-sm text-psp-muted">
            No provider callbacks: this payment was reported by the STK callback only.
          </p>
        )}
      </Card>

      {payment.suspenseCase && (
        <Card title="Suspense case">
          <FieldGrid
            fields={[
              ["Case", `#${payment.suspenseCase.id}`],
              ["Reason", titleCase(payment.suspenseCase.reasonCode)],
              ["Status", titleCase(payment.suspenseCase.status)],
              [
                "Resolution",
                payment.suspenseCase.resolution
                  ? titleCase(payment.suspenseCase.resolution)
                  : "Not resolved",
              ],
            ]}
          />
        </Card>
      )}

      <Card title="Ledger">
        <FieldGrid
          fields={[
            [
              "Ledger entry",
              payment.ledgerEntryId ? (
                <Identifier key="l" value={`LE-${payment.ledgerEntryId}`} />
              ) : (
                "Not yet posted"
              ),
            ],
            [
              "Posted",
              payment.ledgerPostedAt
                ? formatDateTime(payment.ledgerPostedAt)
                : waiting
                  ? `Waiting ${waiting}`
                  : "—",
            ],
          ]}
        />
      </Card>

      <Card title="Merchant webhooks">
        <WebhookList webhooks={payment.webhooks} />
      </Card>
    </div>
  );
}
