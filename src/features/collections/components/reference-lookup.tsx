"use client";
import { useState } from "react";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FieldGrid } from "@/components/ui/record-parts";
import { Money } from "@/components/ui/money";
import { filterSelectClass } from "@/components/ui/form-styles";
import { titleCase } from "@/lib/format";
import { formatDateTime } from "@/lib/time";
import { lookupReferenceAction } from "../actions";
import {
  PAYMENT_LOOKS,
  REFERENCE_LOOKS,
  REQUEST_LOOKS,
  type Paybill,
  type ReferenceDetail,
} from "../model";
import { groupReference, parseReference } from "../reference";
import { Card, MerchantName, RecordLink, Status, paymentHref, requestHref } from "./parts";

/**
 * COL-02: a code as the customer typed it, on one paybill (codes are unique only within a
 * paybill). The code is checked here, shape and Damm digit, before anything is searched.
 */
export function ReferenceLookup({
  paybills,
  canOpenMerchant,
  initial,
}: {
  paybills: Paybill[];
  /** psp.merchant.view: the merchant name links to its profile. */
  canOpenMerchant: boolean;
  initial?: { paybillId?: number; code?: string };
}) {
  const [paybillId, setPaybillId] = useState(initial?.paybillId ?? paybills[0]?.id ?? 0);
  const [typed, setTyped] = useState(initial?.code ?? "");
  const [error, setError] = useState("");
  const [result, setResult] = useState<ReferenceDetail | null>(null);
  const [busy, setBusy] = useState(false);

  async function lookUp(event: React.FormEvent) {
    event.preventDefault();
    setResult(null);
    const parsed = parseReference(typed);
    if (!parsed.ok) return setError(parsed.message);
    setError("");
    setBusy(true);
    try {
      const reply = await lookupReferenceAction(paybillId, typed);
      if (reply.success && reply.data) setResult(reply.data);
      else setError(reply.message);
    } catch {
      setError("Could not look the reference up. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <form
        onSubmit={lookUp}
        noValidate
        className="flex flex-wrap items-end gap-3 rounded-[16px] border border-psp-line bg-white p-5"
      >
        <label className="flex flex-col gap-1.5 text-sm font-semibold text-psp-ink-soft">
          Paybill
          <select
            value={paybillId}
            onChange={(event) => setPaybillId(Number(event.target.value))}
            className={filterSelectClass}
          >
            {paybills.map((paybill) => (
              <option key={paybill.id} value={paybill.id}>
                {paybill.shortcode} · {paybill.name}
                {paybill.status !== "ACTIVE" ? ` (${titleCase(paybill.status)})` : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-[220px] flex-1 flex-col gap-1.5 text-sm font-semibold text-psp-ink-soft">
          Reference code, as the customer typed it
          <input
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value);
              setError("");
            }}
            inputMode="numeric"
            autoComplete="off"
            maxLength={40}
            placeholder="e.g. 482 913 859"
            aria-invalid={Boolean(error) || undefined}
            aria-describedby="reference-help reference-error"
            className="h-10 rounded-[10px] border border-psp-line-strong bg-white px-3 font-mono text-[15px] font-normal text-psp-ink outline-none focus:border-psp-brand"
          />
        </label>
        <Button type="submit" disabled={busy}>
          <Search aria-hidden="true" />
          {busy ? "Looking up…" : "Look up"}
        </Button>
        <p id="reference-help" className="w-full text-[12.5px] font-normal text-psp-body">
          Spaces and dashes are ignored. Codes have 6 to 12 digits and a check digit, so most typos
          are caught before searching.
        </p>
        {error && (
          <p
            id="reference-error"
            role="alert"
            className="w-full rounded-xl bg-psp-danger-soft px-4 py-3 text-sm text-psp-danger"
          >
            {error}
          </p>
        )}
      </form>

      {result && <ReferenceResult reference={result} canOpenMerchant={canOpenMerchant} />}
    </div>
  );
}

function ReferenceResult({
  reference,
  canOpenMerchant,
}: {
  reference: ReferenceDetail;
  canOpenMerchant: boolean;
}) {
  return (
    <>
      <section
        aria-label="Reference"
        className="flex flex-wrap items-start justify-between gap-4 rounded-[16px] border border-psp-line bg-white p-5"
        style={{
          borderLeft: "4px solid var(--psp-workspace-collections)",
          backgroundImage:
            "linear-gradient(135deg, color-mix(in srgb, var(--psp-workspace-collections) 14%, white), white 70%)",
        }}
      >
        <div className="flex flex-col gap-1">
          <p className="font-mono text-[26px] font-bold tracking-wide text-psp-ink">
            {groupReference(reference.code)}
          </p>
          <p className="text-[13.5px] text-psp-body">
            Paybill {reference.paybill.shortcode} ·{" "}
            <MerchantName
              id={reference.merchantId}
              name={reference.merchantName}
              canOpen={canOpenMerchant}
            />{" "}
            · {reference.serviceCode}
          </p>
        </div>
        <Status
          looks={REFERENCE_LOOKS}
          value={reference.status}
          description={reference.statusDescription}
        />
      </section>

      <Card title="Details">
        <FieldGrid
          fields={[
            ["Merchant's bill ref", reference.merchantBillRef ?? "—"],
            ["Amount rule", titleCase(reference.amountRule)],
            [
              "Expected amount",
              reference.expectedAmount ? (
                <Money key="e" amount={reference.expectedAmount} currency={reference.currency} />
              ) : (
                "Any amount"
              ),
            ],
            ["Use", reference.singleUse ? "Once" : "Many times"],
            ["Created", formatDateTime(reference.createdAt)],
            ["Expires", reference.expiresAt ? formatDateTime(reference.expiresAt) : "Never"],
            ["Used", reference.consumedAt ? formatDateTime(reference.consumedAt) : "Not yet"],
          ]}
        />
      </Card>

      <Card title="Payment request">
        <div className="rounded-[14px] border border-psp-line bg-white p-[18px] text-sm">
          {reference.request ? (
            <RecordLink
              href={requestHref(reference.request.publicId)}
              label={<span className="font-mono">{reference.request.merchantTransactionId}</span>}
              looks={REQUEST_LOOKS}
              status={reference.request.status}
            />
          ) : (
            <span className="text-psp-muted">Issued without a payment request.</span>
          )}
        </div>
      </Card>

      <Card title="Payments">
        {reference.payments.length ? (
          <ul className="divide-y divide-psp-divider rounded-[14px] border border-psp-line bg-white">
            {reference.payments.map((payment) => (
              <li
                key={payment.publicId}
                className="flex flex-wrap items-center justify-between gap-3 px-[18px] py-3"
              >
                <RecordLink
                  href={paymentHref(payment.publicId)}
                  label={<span className="font-mono">{payment.receipt}</span>}
                  looks={PAYMENT_LOOKS}
                  status={payment.status}
                />
                <span className="flex items-center gap-3 text-sm">
                  <Money
                    amount={payment.amount}
                    currency={reference.currency}
                    className="font-semibold"
                  />
                  {payment.receivedAt && (
                    <span className="text-psp-body">{formatDateTime(payment.receivedAt)}</span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-[14px] border border-psp-line bg-white p-[18px] text-sm text-psp-muted">
            No payments with this reference yet.
          </p>
        )}
      </Card>
    </>
  );
}
