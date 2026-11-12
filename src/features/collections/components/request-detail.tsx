import { FieldGrid } from "@/components/ui/record-parts";
import { Identifier } from "@/components/ui/identifier";
import { Money } from "@/components/ui/money";
import { Timeline, type TimelineAttempt } from "@/components/ui/timeline";
import { titleCase } from "@/lib/format";
import { DEFAULT_PHONE_COUNTRY, formatPhoneInput } from "@/lib/phone";
import { formatDateTime } from "@/lib/time";
import {
  ATTEMPT_LOOKS,
  PAYMENT_LOOKS,
  REFERENCE_LOOKS,
  REQUEST_LOOKS,
  paymentModeLabel,
  type RequestDetail,
} from "../model";
import { groupReference } from "../reference";
import { Card, RecordLink, Status, WebhookList, MerchantName, paymentHref } from "./parts";

const message = (detail: Record<string, unknown> | null) =>
  typeof detail?.ResultDesc === "string" ? detail.ResultDesc : null;

/**
 * One payment request (COL-01): what was asked, its reference, every push attempt as a timeline
 * (X-07), the payment it produced, and the merchant's webhooks. Read-only.
 */
export function RequestDetailView({
  request,
  canOpenMerchant,
}: {
  request: RequestDetail;
  /** psp.merchant.view: the merchant name links to its profile. */
  canOpenMerchant: boolean;
}) {
  const attempts: TimelineAttempt[] = request.attempts.map((attempt) => ({
    id: String(attempt.attemptNo),
    title: `Attempt ${attempt.attemptNo} · ${request.paybill.shortcode}${
      attempt.providerRequestId ? ` · ${attempt.providerRequestId}` : ""
    }`,
    status: attempt.status,
    events: attempt.events.map((event, index) => ({
      id: `${attempt.attemptNo}-${index}`,
      at: event.at,
      fromStatus: event.fromStatus,
      toStatus: event.toStatus,
      source: event.source,
      resultCode: event.resultCode,
      resultMessage: message(event.detail),
      payload: event.detail ?? undefined,
    })),
  }));
  const pending = request.attempts.find((attempt) => attempt.nextStatusCheckAt);

  return (
    <div className="flex flex-col gap-6">
      <section
        aria-label="Request"
        className="flex flex-wrap items-start justify-between gap-4 rounded-[16px] border border-psp-line bg-white p-5"
        style={{
          borderLeft: "4px solid var(--psp-workspace-collections)",
          backgroundImage:
            "linear-gradient(135deg, color-mix(in srgb, var(--psp-workspace-collections) 14%, white), white 70%)",
        }}
      >
        <div className="flex min-w-0 flex-col gap-1">
          <p className="font-mono text-[13px] text-psp-body">{request.merchantTransactionId}</p>
          <p className="font-heading text-[26px] font-bold text-psp-ink">
            <Money amount={request.customerAmount} currency={request.currency} />
          </p>
          <p className="text-[13.5px] text-psp-body">
            {request.merchantName} · {request.serviceCode} · payer{" "}
            <span className="font-mono">
              {formatPhoneInput(request.payerNumber, DEFAULT_PHONE_COUNTRY)}
            </span>
          </p>
        </div>
        <Status
          looks={REQUEST_LOOKS}
          value={request.status}
          description={request.statusDescription}
        />
      </section>

      {request.status === "PENDING" && (
        <p
          role="status"
          className="rounded-xl bg-psp-warning-soft px-4 py-3 text-sm text-psp-warning"
        >
          Waiting for the customer or the provider.
          {pending?.nextStatusCheckAt &&
            ` The next status check is at ${formatDateTime(pending.nextStatusCheckAt)}.`}{" "}
          The outcome arrives by callback; refresh to see it.
        </p>
      )}

      <Card title="Request">
        <FieldGrid
          fields={[
            ["Public id", <Identifier key="id" value={request.publicId} />],
            [
              "Merchant",
              <MerchantName
                key="m"
                id={request.merchantId}
                name={request.merchantName}
                canOpen={canOpenMerchant}
              />,
            ],
            ["Service", request.serviceCode ?? "—"],
            ["Paybill", `${request.paybill.shortcode} · ${request.paybill.name}`],
            ["Mode", paymentModeLabel(request.paymentMode)],
            [
              "Requested by",
              `${request.requestedBy.name} (${request.requestedBy.type === "API_CLIENT" ? "API" : "staff"})`,
            ],
            ["Amount", <Money key="a" amount={request.amount} currency={request.currency} />],
            [
              "Payer",
              <span key="p" className="font-mono">
                {formatPhoneInput(request.payerNumber, DEFAULT_PHONE_COUNTRY)}
              </span>,
            ],
            ["Provider", request.provider.name],
            [
              "Charges",
              <span key="f">
                <Money amount={request.feeAmount} currency={request.currency} />
                {request.feePaidByCustomer ? " · paid by the customer" : " · paid by the merchant"}
              </span>,
            ],
            [
              "Provider charge",
              <Money key="pc" amount={request.providerCharge} currency={request.currency} />,
            ],
            [
              "PSP commission",
              <Money key="cm" amount={request.pspCommission} currency={request.currency} />,
            ],
            [
              "Customer pays",
              <Money key="c" amount={request.customerAmount} currency={request.currency} />,
            ],
            ["Description", request.description ?? "—"],
            [
              "Fallback SMS",
              request.fallbackMessageRef ? (
                <Identifier key="s" value={request.fallbackMessageRef} />
              ) : (
                "None sent"
              ),
            ],
            ["Created", formatDateTime(request.createdAt)],
            ["Expires", request.expiresAt ? formatDateTime(request.expiresAt) : "—"],
          ]}
        />
      </Card>

      <Card title="Reference">
        {request.reference ? (
          <FieldGrid
            fields={[
              [
                "Code",
                <span key="c" className="inline-flex items-center gap-2">
                  <span className="font-mono">{groupReference(request.reference.code)}</span>
                  <Status looks={REFERENCE_LOOKS} value={request.reference.status} />
                </span>,
              ],
              ["Merchant's bill ref", request.reference.merchantBillRef ?? "—"],
              ["Amount rule", titleCase(request.reference.amountRule)],
              [
                "Expected amount",
                request.reference.expectedAmount ? (
                  <Money
                    key="e"
                    amount={request.reference.expectedAmount}
                    currency={request.reference.currency}
                  />
                ) : (
                  "Any amount"
                ),
              ],
              [
                "Expires",
                request.reference.expiresAt ? formatDateTime(request.reference.expiresAt) : "Never",
              ],
              [
                "Used",
                request.reference.consumedAt
                  ? formatDateTime(request.reference.consumedAt)
                  : "Not yet",
              ],
            ]}
          />
        ) : (
          <p className="rounded-[14px] border border-psp-line bg-white p-[18px] text-sm text-psp-muted">
            No reference was issued for this request.
          </p>
        )}
      </Card>

      <Card title="Push attempts" note="Oldest first · times in East Africa Time">
        <Timeline attempts={attempts} looks={ATTEMPT_LOOKS} />
      </Card>

      <Card title="Payment received">
        {request.receivedPayment ? (
          <div className="rounded-[14px] border border-psp-line bg-white p-[18px]">
            <RecordLink
              href={paymentHref(request.receivedPayment.publicId)}
              label={<span className="font-mono">{request.receivedPayment.receipt}</span>}
              looks={PAYMENT_LOOKS}
              status={request.receivedPayment.status}
            />
          </div>
        ) : (
          <p className="rounded-[14px] border border-psp-line bg-white p-[18px] text-sm text-psp-muted">
            No payment has been received for this request.
          </p>
        )}
      </Card>

      <Card title="Merchant webhooks">
        <WebhookList webhooks={request.webhooks} />
      </Card>
    </div>
  );
}
