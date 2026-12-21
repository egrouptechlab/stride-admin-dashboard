"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ActionDialog } from "@/components/ui/action-dialog";
import { Button } from "@/components/ui/button";
import { fieldClass } from "@/components/ui/form-styles";
import { MoneyInput } from "@/components/ui/money-input";
import { useActionSubmit } from "@/components/ui/use-action-submit";
import { formatMoney, parseCentsAmount, parseWholeAmount } from "@/lib/money";
import { randomId } from "@/lib/random-id";
import { cn } from "@/lib/utils";
import { proposeAllocationAction, returnBudgetAction } from "../actions";
import { MAX_REASON, MIN_REASON, type Wallet } from "../model";

export type BudgetMovement = "allocate" | "return";

const WORDS: Record<
  BudgetMovement,
  { button: string; title: string; hint: string; busy: string; reason: string; done: string }
> = {
  allocate: {
    button: "Allocate budget",
    title: "Allocate budget",
    hint: "Adds to this wallet's budget once another person in Finance approves it. It posts nothing to the ledger: it only sets how much the department may spend.",
    busy: "Proposing…",
    reason: "e.g. Q1 events budget",
    done: "Allocation proposed. Another person in Finance must approve it before it is added.",
  },
  return: {
    button: "Return budget",
    title: "Return budget",
    hint: "Takes unspent budget back from this wallet at once. Only what is available can be returned, never what is reserved for payments in flight.",
    busy: "Returning…",
    reason: "e.g. Event cancelled",
    done: "Budget returned. It is no longer available to this wallet.",
  },
};

/** "Allocate budget" or "Return budget" for one wallet, and its dialog. */
export function BudgetButton({
  movement,
  wallet,
  available,
}: {
  movement: BudgetMovement;
  wallet: Pick<Wallet, "walletId" | "displayName" | "currency">;
  /** What the wallet can give back now; shown beside a return. */
  available?: string;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const words = WORDS[movement];
  return (
    <>
      <Button
        variant={movement === "allocate" ? "default" : "outline"}
        onClick={() => setOpen(true)}
      >
        {words.button}
      </Button>
      <ActionDialog
        open={open}
        busy={busy}
        onClose={() => setOpen(false)}
        title={words.title}
        summary={wallet.displayName}
        description={words.hint}
      >
        {open && (
          <BudgetForm
            movement={movement}
            wallet={wallet}
            available={available}
            onBusy={setBusy}
            onClose={() => setOpen(false)}
          />
        )}
      </ActionDialog>
    </>
  );
}

/** Mounted per open: the fields start empty and one `reference` serves every retry of this open. */
function BudgetForm({
  movement,
  wallet,
  available,
  onBusy,
  onClose,
}: {
  movement: BudgetMovement;
  wallet: Pick<Wallet, "walletId" | "currency">;
  available?: string;
  onBusy: (busy: boolean) => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const words = WORDS[movement];
  const [reference] = useState(() => randomId());
  const [value, setValue] = useState("");
  const [reason, setReason] = useState("");
  const submit = useActionSubmit((message) => {
    onClose();
    toast.success(message);
    router.refresh();
  });
  useEffect(() => {
    onBusy(submit.busy);
    return () => onBusy(false);
  }, [submit.busy, onBusy]);

  const trimmed = reason.trim();
  // Provider fees can leave cents in a budget, and a wallet closes only once it is empty.
  const amount =
    movement === "return" ? parseCentsAmount(value) : parseWholeAmount(value, { min: BigInt(1) });
  const ready = amount !== null && trimmed.length >= MIN_REASON && trimmed.length <= MAX_REASON;
  const act = movement === "allocate" ? proposeAllocationAction : returnBudgetAction;
  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready || submit.busy) return;
        void submit.run(
          act({
            walletId: wallet.walletId,
            reference,
            amount: value,
            currency: wallet.currency,
            reason: trimmed,
          }),
          words.done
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
        currency={wallet.currency}
        value={value}
        onChange={setValue}
        errors={submit.fieldErrors}
        hint={
          movement === "return" && available !== undefined
            ? `Up to ${formatMoney(available, wallet.currency)} is available to return`
            : undefined
        }
        required
        cents={movement === "return"}
        disabled={submit.busy}
      />
      <label className="flex flex-col text-body font-semibold text-psp-ink-soft">
        <span>
          Reason <span className="text-psp-danger">*</span>
        </span>
        <input
          name="reason"
          maxLength={MAX_REASON}
          value={reason}
          disabled={submit.busy}
          onChange={(event) => setReason(event.target.value)}
          placeholder={words.reason}
          className={cn(fieldClass, "font-normal")}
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
          {submit.busy
            ? words.busy
            : amount !== null
              ? `${movement === "allocate" ? "Propose" : "Return"} ${formatMoney(amount, wallet.currency)}`
              : words.button}
        </Button>
      </div>
    </form>
  );
}
