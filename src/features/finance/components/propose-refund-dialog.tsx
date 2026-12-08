"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ActionDialog } from "@/components/ui/action-dialog";
import { Button } from "@/components/ui/button";
import { MoneyInput } from "@/components/ui/money-input";
import { useActionSubmit } from "@/components/ui/use-action-submit";
import { parseWholeAmount } from "@/lib/money";
import { cn } from "@/lib/utils";
import { fieldClass } from "@/components/ui/form-styles";
import { proposeRefundAction } from "../refund-actions";
import { REFUND_PROPOSED_MESSAGE } from "../refunds";

const HINT =
  "Finance checks the limit: an STK payment up to what the merchant asked for, a paybill (C2B) payment only in full. Approving takes the amount and the provider's fee from the merchant's balance.";

/** The payment's amount as whole units for the field: "1500.00" becomes "1500"; anything else is left for the person to type. */
function wholeUnits(amount: string | null): string {
  return parseWholeAmount((amount ?? "").replace(/\.0+$/, "")) ?? "";
}

/** "Propose refund" and its dialog. `receiptId` is the payment's public id, which Finance knows as the receipt. */
export function ProposeRefundButton({
  receiptId,
  amount,
  currency,
}: {
  receiptId: string;
  amount: string | null;
  currency: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        Propose refund
      </Button>
      <ActionDialog
        open={open}
        busy={busy}
        onClose={() => setOpen(false)}
        title="Propose refund"
        description={HINT}
      >
        {open && (
          <ProposeRefundForm
            receiptId={receiptId}
            amount={amount}
            currency={currency}
            onBusy={setBusy}
            onClose={() => setOpen(false)}
          />
        )}
      </ActionDialog>
    </>
  );
}

/** Mounted per open, so the fields start from the payment again. */
function ProposeRefundForm({
  receiptId,
  amount,
  currency,
  onBusy,
  onClose,
}: {
  receiptId: string;
  amount: string | null;
  currency: string | null;
  onBusy: (busy: boolean) => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const [value, setValue] = useState(wholeUnits(amount));
  const [reason, setReason] = useState("");
  const submit = useActionSubmit((message) => {
    onClose();
    toast.success(message, {
      action: { label: "Open refunds", onClick: () => router.push("/finance/refunds") },
    });
    router.refresh();
  });
  useEffect(() => {
    onBusy(submit.busy);
    return () => onBusy(false);
  }, [submit.busy, onBusy]);
  const trimmed = reason.trim();
  const ready = parseWholeAmount(value) !== null && trimmed.length > 0 && trimmed.length <= 200;
  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready || submit.busy) return;
        void submit.run(
          proposeRefundAction({ receiptId, amount: value, reason: trimmed }),
          REFUND_PROPOSED_MESSAGE
        );
      }}
    >
      {submit.error && (
        <p role="alert" className="text-body text-psp-danger">
          {submit.error}
        </p>
      )}
      <MoneyInput
        label="Amount"
        name="amount"
        currency={currency ?? "KES"}
        value={value}
        onChange={setValue}
        errors={submit.fieldErrors}
        required
        disabled={submit.busy}
      />
      <label className="flex flex-col text-body font-semibold text-psp-ink-soft">
        <span>
          Reason <span className="text-psp-danger">*</span>
        </span>
        <textarea
          name="reason"
          rows={3}
          maxLength={200}
          value={reason}
          disabled={submit.busy}
          onChange={(event) => setReason(event.target.value)}
          placeholder="e.g. Customer paid twice by mistake"
          className={cn(fieldClass, "resize-y font-normal")}
        />
        {submit.fieldErrors.reason && (
          <span className="mt-1 text-note font-normal text-psp-danger">
            {submit.fieldErrors.reason}
          </span>
        )}
      </label>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose} disabled={submit.busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={!ready || submit.busy}>
          {submit.busy ? "Proposing…" : "Propose refund"}
        </Button>
      </div>
    </form>
  );
}
