"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { reverseEntryAction } from "../adjustment-actions";
import { adjustmentHref } from "../adjustments";

/**
 * FIN-06: asks to reverse a posted entry. Nothing posts here: Finance saves a reversal of the
 * entry's mirrored lines for another person in Finance to approve, and this opens it.
 */
export function ReverseEntryButton({ entryId, amount }: { entryId: number; amount: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const saved = useRef<string | null>(null);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <Undo2 aria-hidden />
        Reverse entry
      </Button>
      <ConfirmActionDialog
        open={open}
        onClose={() => setOpen(false)}
        question={`Ask to reverse JE-${entryId}?`}
        effect={`Prepares a reversal of ${amount}: every debit becomes a credit and back. Nothing posts until another person in Finance approves it.`}
        confirmLabel="Prepare reversal"
        tone="danger"
        reason={{ label: "Reason", placeholder: "e.g. Recorded against the wrong float account" }}
        onConfirm={async ({ reason, idempotencyKey }) => {
          const result = await reverseEntryAction({ entryId, reason, idempotencyKey });
          saved.current = result.adjustmentId;
          return result;
        }}
        onDone={(message) => {
          toast.success(message);
          setOpen(false);
          if (saved.current) router.push(adjustmentHref(saved.current));
        }}
      />
    </>
  );
}
