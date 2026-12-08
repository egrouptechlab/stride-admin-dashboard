"use client";
import { useState, type ReactNode } from "react";
import { CircleAlert, TriangleAlert } from "lucide-react";
import { ActionDialog } from "./action-dialog";
import { Button } from "./button";
import { fieldClass } from "./form-styles";
import { useActionSubmit } from "./use-action-submit";
import { useSubmissionKey } from "./use-submission-key";
import { cn } from "@/lib/utils";

type Result = { success: boolean; message: string; fieldErrors?: Record<string, string> };

export interface ConfirmInput {
  /** Trimmed; present when the dialog asks for a reason. */
  reason?: string;
  idempotencyKey: string;
}

const REASON_MIN = 3;
const REASON_MAX = 255;

/**
 * The confirmation for an action that moves money, closes a case, revokes access or posts to the
 * ledger (design system → Dangerous actions). `effect` restates what will happen in numbers; the
 * confirm button names the action; a required reason keeps it disabled until filled. Each open
 * starts a new submission, and a retry after a failure reuses its idempotency key.
 */
export function ConfirmActionDialog({
  open,
  onClose,
  question,
  effect,
  confirmLabel,
  successMessage,
  tone = "default",
  reason,
  onConfirm,
  onDone,
  onStale,
}: {
  open: boolean;
  onClose: () => void;
  /** The question in full, first in the body: "Suspend Achieng Odera?". The header shows
   *  `confirmLabel`, so the title stays short. */
  question: string;
  /** e.g. "They are signed out at once and can't sign in." */
  effect: ReactNode;
  /** The action's name, e.g. "Suspend account". Never "OK". */
  confirmLabel: string;
  /** The toast after success, e.g. "Achieng Odera is suspended"; omit to show the action's own message. */
  successMessage?: string;
  tone?: "default" | "danger";
  /** Ask for a reason (stored as the record's `status_description`). */
  reason?: { label: string; placeholder?: string; maxLength?: number };
  onConfirm: (input: ConfirmInput) => Promise<Result>;
  onDone: (message: string) => void;
  /** The record changed since it was read (409): reload it while the message explains. */
  onStale?: () => void;
}) {
  return (
    <ActionDialog
      open={open}
      onClose={onClose}
      title={confirmLabel}
      summary={question}
      description={effect}
      // Every confirmation has the red header; the confirm button's colour still marks the stakes.
      tone="danger"
      icon={tone === "danger" ? TriangleAlert : CircleAlert}
    >
      {open && (
        <ConfirmBody
          confirmLabel={confirmLabel}
          successMessage={successMessage}
          tone={tone}
          reason={reason}
          onConfirm={onConfirm}
          onDone={onDone}
          onStale={onStale}
          onClose={onClose}
        />
      )}
    </ActionDialog>
  );
}

/** Mounted per open, so the reason and the submission key start fresh each time. */
function ConfirmBody({
  confirmLabel,
  successMessage,
  tone,
  reason,
  onConfirm,
  onDone,
  onStale,
  onClose,
}: {
  confirmLabel: string;
  successMessage?: string;
  tone: "default" | "danger";
  reason?: { label: string; placeholder?: string; maxLength?: number };
  onConfirm: (input: ConfirmInput) => Promise<Result>;
  onDone: (message: string) => void;
  onStale?: () => void;
  onClose: () => void;
}) {
  const [text, setText] = useState("");
  const submission = useSubmissionKey();
  const submit = useActionSubmit(onDone, { onStale });
  const trimmed = text.trim();
  const reasonMax = reason?.maxLength ?? REASON_MAX;
  const reasonOk = !reason || (trimmed.length >= REASON_MIN && trimmed.length <= reasonMax);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!reasonOk || submit.busy) return;
        const body = reason ? { reason: trimmed } : {};
        void submit.run(
          onConfirm({ ...body, idempotencyKey: submission.keyFor(body) }),
          successMessage
        );
      }}
    >
      {submit.error && (
        <p role="alert" className="text-body text-psp-danger">
          {submit.error}
        </p>
      )}
      {reason && (
        <label className="flex flex-col">
          <span>
            {reason.label} <span className="text-psp-danger">*</span>
          </span>
          <textarea
            name="reason"
            rows={3}
            maxLength={reasonMax}
            value={text}
            placeholder={reason.placeholder}
            onChange={(event) => setText(event.target.value)}
            aria-invalid={submit.fieldErrors.reason ? true : undefined}
            className={cn(fieldClass, "resize-y")}
          />
          <span className="mt-1 text-note font-normal text-psp-muted">
            {submit.fieldErrors.reason ?? `At least ${REASON_MIN} characters.`}
          </span>
        </label>
      )}
      <div>
        <Button type="button" variant="outline" onClick={onClose} disabled={submit.busy}>
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={!reasonOk || submit.busy}
          variant={tone === "danger" ? "destructive" : "default"}
        >
          {submit.busy ? "Working…" : confirmLabel}
        </Button>
      </div>
    </form>
  );
}
