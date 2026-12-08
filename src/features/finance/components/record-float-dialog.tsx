"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ActionDialog } from "@/components/ui/action-dialog";
import { Button } from "@/components/ui/button";
import { fieldClass } from "@/components/ui/form-styles";
import { MoneyInput } from "@/components/ui/money-input";
import { useActionSubmit } from "@/components/ui/use-action-submit";
import { formatMoney, parseWholeAmount } from "@/lib/money";
import { cn } from "@/lib/utils";
import { recordFloatMovementAction } from "../float-actions";
import { FLOAT_MOVEMENTS, MAX_FLOAT_REFERENCE } from "../float";
import type { FloatMovement } from "../float-api";

/** "Record deposit" or "Record withdrawal" for one payout float account, and its dialog. */
export function RecordFloatButton({
  movement,
  payoutAccountId,
  accountName,
  currency,
}: {
  movement: FloatMovement;
  payoutAccountId: number;
  accountName: string;
  currency: string;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const words = FLOAT_MOVEMENTS[movement];
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        {words.button}
      </Button>
      <ActionDialog
        open={open}
        busy={busy}
        onClose={() => setOpen(false)}
        title={words.title}
        summary={accountName}
        description={words.hint}
      >
        {open && (
          <RecordFloatForm
            movement={movement}
            payoutAccountId={payoutAccountId}
            currency={currency}
            onBusy={setBusy}
            onClose={() => setOpen(false)}
          />
        )}
      </ActionDialog>
    </>
  );
}

/** Mounted per open, so the fields start empty again. */
function RecordFloatForm({
  movement,
  payoutAccountId,
  currency,
  onBusy,
  onClose,
}: {
  movement: FloatMovement;
  payoutAccountId: number;
  currency: string;
  onBusy: (busy: boolean) => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const words = FLOAT_MOVEMENTS[movement];
  const [value, setValue] = useState("");
  const [reference, setReference] = useState("");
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
  const ready = whole !== null && trimmed.length > 0 && trimmed.length <= MAX_FLOAT_REFERENCE;
  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready || submit.busy) return;
        void submit.run(
          recordFloatMovementAction({
            movement,
            reference: trimmed,
            payoutAccountId,
            amount: value,
            currency,
          })
        );
      }}
    >
      {submit.error && (
        <p role="alert" className="text-body text-psp-danger">
          {submit.error}
        </p>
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
          placeholder="The provider's transaction or deposit reference"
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
        label="Amount"
        name="amount"
        currency={currency}
        value={value}
        onChange={setValue}
        errors={submit.fieldErrors}
        required
        disabled={submit.busy}
      />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose} disabled={submit.busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={!ready || submit.busy}>
          {submit.busy
            ? words.busy
            : whole !== null
              ? `${words.button} of ${formatMoney(whole, currency)}`
              : words.button}
        </Button>
      </div>
    </form>
  );
}
