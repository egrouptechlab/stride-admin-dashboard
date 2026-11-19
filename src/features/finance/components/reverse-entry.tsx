"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Undo2 } from "lucide-react";
import { toast } from "sonner";
import { ActionDialog } from "@/components/ui/action-dialog";
import { Button } from "@/components/ui/button";
import { fieldClass } from "@/components/ui/form-styles";
import { Money } from "@/components/ui/money";
import { useActionSubmit } from "@/components/ui/use-action-submit";
import { useSubmissionKey } from "@/components/ui/use-submission-key";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { reverseEntryAction } from "../adjustment-actions";
import { mirrorLines } from "../adjustments";
import { entryHref, type LedgerEntry } from "../model";
<<<<<<< HEAD
import { TABLE } from "@/components/ui/table-styles";

const REASON_MIN = 3;
const REASON_MAX = 255;
const cell = TABLE.cell;
=======

const REASON_MIN = 3;
const REASON_MAX = 255;
const cell = "px-3 py-2";
>>>>>>> feature/04-finance-adjustments

/**
 * FIN-06: reverse an entry once, with a reason. The dialog shows the mirror lines it will post
 * before anyone confirms; on success the reversal entry opens.
 */
export function ReverseEntry({ entry }: { entry: LedgerEntry }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <Undo2 aria-hidden />
        Reverse entry
      </Button>
      <ActionDialog
        open={open}
        onClose={() => setOpen(false)}
        size="wide"
        title={`Reverse LE-${entry.id}?`}
        description={`Posts a reversal of ${formatMoney(entry.totalAmount, entry.currency)}: every debit below becomes a credit and every credit a debit. An entry is reversed once, and the reversal can't be edited.`}
      >
        {open && <ReverseBody entry={entry} onClose={() => setOpen(false)} />}
      </ActionDialog>
    </>
  );
}

/** Mounted per open, so the reason and the submission key start fresh each time. */
function ReverseBody({ entry, onClose }: { entry: LedgerEntry; onClose: () => void }) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const created = useRef<number | null>(null);
  const submission = useSubmissionKey();
  const submit = useActionSubmit((message) => {
    toast.success(message);
    onClose();
    if (created.current) router.push(entryHref(created.current));
  });
  const trimmed = reason.trim();
  const ready = trimmed.length >= REASON_MIN && trimmed.length <= REASON_MAX;
  const mirrored = mirrorLines(entry.lines);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready || submit.busy) return;
        const body = { reason: trimmed };
        void submit.run(
          reverseEntryAction({
            entryId: entry.id,
            ...body,
            idempotencyKey: submission.keyFor(body),
          }).then((result) => {
            if (result.success && result.data) created.current = result.data.id;
            return result;
          }),
          `LE-${entry.id} is reversed`
        );
      }}
    >
      {submit.error && (
<<<<<<< HEAD
        <p role="alert" className="text-body text-psp-danger">
=======
        <p role="alert" className="text-[13.5px] text-psp-danger">
>>>>>>> feature/04-finance-adjustments
          {submit.error}
        </p>
      )}
      <div className="overflow-x-auto rounded-xl border border-psp-line">
<<<<<<< HEAD
        <table className="w-full text-body">
          <caption className="sr-only">Lines the reversal posts</caption>
          <thead className={TABLE.head}>
=======
        <table className="w-full text-[13.5px]">
          <caption className="sr-only">Lines the reversal posts</caption>
          <thead className="bg-psp-header text-left text-[12.5px] text-psp-muted">
>>>>>>> feature/04-finance-adjustments
            <tr>
              <th className={cell}>Account</th>
              <th className={cn(cell, "text-right")}>Debit</th>
              <th className={cn(cell, "text-right")}>Credit</th>
            </tr>
          </thead>
          <tbody>
            {mirrored.map((line) => (
              <tr key={line.lineId} className="border-t border-psp-divider">
                <td className={cell}>{line.account.name}</td>
                <td className={cn(cell, "text-right")}>
                  {line.debit !== "0" && <Money amount={line.debit} currency={entry.currency} />}
                </td>
                <td className={cn(cell, "text-right")}>
                  {line.credit !== "0" && <Money amount={line.credit} currency={entry.currency} />}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <label className="flex flex-col">
        <span>
          Reason <span className="text-psp-danger">*</span>
        </span>
        <textarea
          name="reason"
          rows={3}
          maxLength={REASON_MAX}
          value={reason}
          placeholder="e.g. Posted to the wrong merchant"
          onChange={(event) => setReason(event.target.value)}
          aria-invalid={submit.fieldErrors.reason ? true : undefined}
          className={cn(fieldClass, "resize-y")}
        />
<<<<<<< HEAD
        <span className="mt-1 text-note font-normal text-psp-muted">
=======
        <span className="mt-1 text-[12.5px] font-normal text-psp-muted">
>>>>>>> feature/04-finance-adjustments
          {submit.fieldErrors.reason ??
            `At least ${REASON_MIN} characters. It becomes the reversal's description.`}
        </span>
      </label>
      <div>
        <Button type="button" variant="outline" onClick={onClose} disabled={submit.busy}>
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={!ready || submit.busy}
          className="bg-psp-danger hover:bg-psp-danger/90"
        >
          {submit.busy ? "Working…" : `Reverse ${formatMoney(entry.totalAmount, entry.currency)}`}
        </Button>
      </div>
    </form>
  );
}
