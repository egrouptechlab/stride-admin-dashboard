"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ActionDialog } from "@/components/ui/action-dialog";
import { Button } from "@/components/ui/button";
import { fieldClass } from "@/components/ui/form-styles";
import { MoneyInput } from "@/components/ui/money-input";
import { SegmentedFilter } from "@/components/ui/segmented-filter";
import { useActionSubmit } from "@/components/ui/use-action-submit";
import { formatMoney, parseWholeAmount } from "@/lib/money";
import { cn } from "@/lib/utils";
import { recordSettlementAction } from "../float-actions";
import { MAX_FLOAT_REFERENCE, SETTLEMENT } from "../float";

/** A payout float a settlement can land in. */
export type SettlementFloat = { payoutAccountId: number; name: string; currency: string };

/** "Record settlement" for one collection clearing account, and its dialog. */
export function RecordSettlementButton({
  collectionAccountId,
  accountName,
  currency,
  floats,
}: {
  collectionAccountId: number;
  accountName: string;
  currency: string;
  floats: SettlementFloat[];
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        {SETTLEMENT.button}
      </Button>
      <ActionDialog
        open={open}
        busy={busy}
        onClose={() => setOpen(false)}
        title={SETTLEMENT.title}
        summary={accountName}
        description={SETTLEMENT.hint}
      >
        {open && (
          <RecordSettlementForm
            collectionAccountId={collectionAccountId}
            currency={currency}
            floats={floats.filter((float) => float.currency === currency)}
            onBusy={setBusy}
            onClose={() => setOpen(false)}
          />
        )}
      </ActionDialog>
    </>
  );
}

const DESTINATIONS = [
  { value: "BANK", label: "Bank account" },
  { value: "PAYOUT_FLOAT", label: "Payout float" },
] as const;

/** Mounted per open, so the fields start empty again. */
function RecordSettlementForm({
  collectionAccountId,
  currency,
  floats,
  onBusy,
  onClose,
}: {
  collectionAccountId: number;
  currency: string;
  floats: SettlementFloat[];
  onBusy: (busy: boolean) => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const [destination, setDestination] = useState<"BANK" | "PAYOUT_FLOAT">("BANK");
  const [value, setValue] = useState("");
  const [fee, setFee] = useState("");
  const [reference, setReference] = useState("");
  const [bank, setBank] = useState("");
  const [floatId, setFloatId] = useState(0);
  const submit = useActionSubmit((message) => {
    onClose();
    toast.success(message);
    router.refresh();
  });
  useEffect(() => {
    onBusy(submit.busy);
    return () => onBusy(false);
  }, [submit.busy, onBusy]);
  const trimmed = reference.trim();
  const whole = parseWholeAmount(value, { min: BigInt(1) });
  const feeOk = !fee.trim() || parseWholeAmount(fee) !== null;
  const where = destination === "BANK" ? bank.trim().length > 0 : floatId > 0;
  const ready =
    whole !== null && feeOk && where && trimmed.length > 0 && trimmed.length <= MAX_FLOAT_REFERENCE;
  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready || submit.busy) return;
        void submit.run(
          recordSettlementAction({
            reference: trimmed,
            collectionAccountId,
            amount: value,
            providerFee: fee,
            currency,
            destination,
            bankAccountRef: destination === "BANK" ? bank.trim() : "",
            payoutAccountId: destination === "PAYOUT_FLOAT" ? floatId : 0,
          })
        );
      }}
    >
      {submit.error && (
        <p role="alert" className="text-body text-psp-danger">
          {submit.error}
        </p>
      )}
      <SegmentedFilter
        label="Where the money went"
        options={DESTINATIONS}
        value={destination}
        onChange={(next) => setDestination(next as "BANK" | "PAYOUT_FLOAT")}
      />
      {destination === "BANK" ? (
        <label className="flex flex-col text-body font-semibold text-psp-ink-soft">
          <span>
            Bank account reference <span className="text-psp-danger">*</span>
          </span>
          <input
            name="bankAccountRef"
            maxLength={60}
            value={bank}
            disabled={submit.busy}
            onChange={(event) => setBank(event.target.value)}
            className={cn(fieldClass, "font-normal")}
          />
          {submit.fieldErrors.bankAccountRef && (
            <span className="mt-1 text-note font-normal text-psp-danger">
              {submit.fieldErrors.bankAccountRef}
            </span>
          )}
        </label>
      ) : (
        <label className="flex flex-col text-body font-semibold text-psp-ink-soft">
          <span>
            Payout float <span className="text-psp-danger">*</span>
          </span>
          <select
            name="payoutAccountId"
            value={floatId}
            disabled={submit.busy}
            onChange={(event) => setFloatId(Number(event.target.value))}
            className={cn(fieldClass, "font-normal")}
          >
            <option value={0}>Choose a float</option>
            {floats.map((float) => (
              <option key={float.payoutAccountId} value={float.payoutAccountId}>
                {float.name}
              </option>
            ))}
          </select>
          {submit.fieldErrors.payoutAccountId && (
            <span className="mt-1 text-note font-normal text-psp-danger">
              {submit.fieldErrors.payoutAccountId}
            </span>
          )}
        </label>
      )}
      <label className="flex flex-col text-body font-semibold text-psp-ink-soft">
        <span>
          Provider reference <span className="text-psp-danger">*</span>
        </span>
        <input
          name="reference"
          maxLength={MAX_FLOAT_REFERENCE}
          value={reference}
          disabled={submit.busy}
          onChange={(event) => setReference(event.target.value)}
          className={cn(fieldClass, "font-normal")}
        />
        <span className="mt-1 text-note font-normal text-psp-muted">
          Finance records each reference once, so sending it again can&apos;t post twice.
        </span>
        {submit.fieldErrors.reference && (
          <span className="mt-1 text-note font-normal text-psp-danger">
            {submit.fieldErrors.reference}
          </span>
        )}
      </label>
      <MoneyInput
        label="Amount that arrived"
        name="amount"
        currency={currency}
        value={value}
        onChange={setValue}
        errors={submit.fieldErrors}
        required
        disabled={submit.busy}
      />
      <MoneyInput
        label="Provider fee charged on top (optional)"
        name="providerFee"
        currency={currency}
        value={fee}
        onChange={setFee}
        errors={submit.fieldErrors}
        disabled={submit.busy}
      />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose} disabled={submit.busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={!ready || submit.busy}>
          {submit.busy
            ? "Recording…"
            : whole !== null
              ? `${SETTLEMENT.button} of ${formatMoney(whole, currency)}`
              : SETTLEMENT.button}
        </Button>
      </div>
    </form>
  );
}
