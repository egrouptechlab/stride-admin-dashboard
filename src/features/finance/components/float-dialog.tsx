"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ActionDialog } from "@/components/ui/action-dialog";
import { Button } from "@/components/ui/button";
import { FieldError, fieldId, fieldProps } from "@/components/ui/field-error";
import { Money } from "@/components/ui/money";
import { MoneyInput } from "@/components/ui/money-input";
import { useActionSubmit } from "@/components/ui/use-action-submit";
import { useSubmissionKey } from "@/components/ui/use-submission-key";
import { formatMoney, parseWholeAmount } from "@/lib/money";
import { cn } from "@/lib/utils";
import { completeSweepAction, fundFloatAction, startSweepAction } from "../float-actions";
import {
  floatAmountProblem,
  plannedLines,
  sweepShortfall,
  type ClearingAccount,
  type FloatAccount,
  type Sweep,
} from "../float";
import { TABLE } from "@/components/ui/table-styles";

/** Which guided form is open, with the record it starts from. */
export type FloatTask =
  | { kind: "FUND"; float?: FloatAccount }
  | { kind: "START_SWEEP"; clearing?: ClearingAccount }
  | { kind: "COMPLETE_SWEEP"; sweep: Sweep };

const labelClass = "text-body font-semibold text-psp-ink-soft";
const cell = TABLE.cell;

const floatName = (row: FloatAccount) =>
  `${row.fundingAccount.name} ${row.fundingAccount.identifierMasked} (${row.currency})`;
const clearingName = (row: ClearingAccount) =>
  `Paybill ${row.paybill.shortcode} · ${row.paybill.name} (${row.currency})`;

const TITLES = {
  FUND: "Record float funding",
  START_SWEEP: "Start a sweep",
  COMPLETE_SWEEP: "Record a sweep landing",
} as const;

/**
 * FIN-07's guided forms: fund the float, start a sweep from a paybill, record what landed. Each
 * shows the two lines it will post before anyone confirms. They record transfers already made at
 * the bank or provider; nothing here moves money.
 */
export function FloatDialog({
  task,
  floats,
  clearings,
  onClose,
}: {
  task: FloatTask | null;
  floats: FloatAccount[];
  clearings: ClearingAccount[];
  onClose: () => void;
}) {
  return (
    <ActionDialog
      open={task !== null}
      onClose={onClose}
      size="wide"
      title={task ? TITLES[task.kind] : ""}
      description={
        task?.kind === "COMPLETE_SWEEP"
          ? `Sweep ${task.sweep.id} sent ${formatMoney(task.sweep.amount, task.sweep.currency)} from paybill ${task.sweep.paybill.shortcode}. Record what arrived; if less landed, the rest stays in transit until an adjustment clears it.`
          : "Records a transfer already made at the bank or provider. The ledger posts the two lines below; nothing here moves money."
      }
    >
      {task && <FloatForm task={task} floats={floats} clearings={clearings} onClose={onClose} />}
    </ActionDialog>
  );
}

/** Mounted per open, so the fields and the submission key start fresh each time. */
function FloatForm({
  task,
  floats,
  clearings,
  onClose,
}: {
  task: FloatTask;
  floats: FloatAccount[];
  clearings: ClearingAccount[];
  onClose: () => void;
}) {
  const router = useRouter();
  const sweep = task.kind === "COMPLETE_SWEEP" ? task.sweep : null;
  const usableFloats = floats.filter(
    (row) => row.status === "ACTIVE" && (!sweep || row.currency === sweep.currency)
  );
  const usableClearings = clearings.filter((row) => row.status === "ACTIVE");
  const [floatId, setFloatId] = useState<number | null>(
    (task.kind === "FUND" ? task.float?.ledgerAccountId : undefined) ??
      (usableFloats.length === 1 ? usableFloats[0].ledgerAccountId : null)
  );
  const [clearingId, setClearingId] = useState<number | null>(
    task.kind === "START_SWEEP" ? (task.clearing?.ledgerAccountId ?? null) : null
  );
  const [amount, setAmount] = useState(sweep?.amount ?? "");
  const [reference, setReference] = useState("");
  const [description, setDescription] = useState("");
  const [shown, setShown] = useState<Record<string, string>>({});
  const submission = useSubmissionKey();
  const submit = useActionSubmit((message) => {
    toast.success(message);
    onClose();
    router.refresh();
  });
  const errors = { ...shown, ...submit.fieldErrors };

  const float = floats.find((row) => row.ledgerAccountId === floatId);
  const clearing = clearings.find((row) => row.ledgerAccountId === clearingId);
  const currency = sweep?.currency ?? float?.currency ?? clearing?.currency ?? "KES";
  const lines = plannedLines(task.kind, {
    floatAccount: float && floatName(float),
    clearingAccount: clearing && clearingName(clearing),
    amount,
  });
  const shortfall = sweep ? sweepShortfall(sweep.amount, amount) : null;
  const typed = parseWholeAmount(amount) ?? "0";
  const confirm =
    task.kind === "FUND"
      ? `Record funding of ${formatMoney(typed, currency)}`
      : task.kind === "START_SWEEP"
        ? `Start sweep of ${formatMoney(typed, currency)}`
        : `Record landing of ${formatMoney(typed, currency)}`;

  function send() {
    const problems: Record<string, string> = {};
    const amountProblem = floatAmountProblem(amount, sweep?.amount);
    if (amountProblem) problems.amount = amountProblem;
    if (task.kind !== "START_SWEEP" && floatId === null)
      problems.floatAccountId = "Choose the float";
    if (task.kind === "START_SWEEP" && clearingId === null)
      problems.clearingAccountId = "Choose the paybill";
    if (
      task.kind !== "COMPLETE_SWEEP" &&
      (reference.trim().length < 3 || reference.trim().length > 80)
    )
      problems.reference = "Give the transfer reference, 3 to 80 characters";
    if (description.trim().length < 3) problems.description = "Describe it in 3 to 255 characters";
    setShown(problems);
    if (Object.keys(problems).length) return;
    const common = { amount, description };
    if (task.kind === "FUND") {
      const body = { ...common, floatAccountId: floatId!, reference };
      void submit.run(
        fundFloatAction({ ...body, idempotencyKey: submission.keyFor(body) }),
        `Float funding of ${formatMoney(typed, currency)} recorded`
      );
    } else if (task.kind === "START_SWEEP") {
      const body = { ...common, clearingAccountId: clearingId!, reference };
      void submit.run(
        startSweepAction({ ...body, idempotencyKey: submission.keyFor(body) }),
        `Sweep of ${formatMoney(typed, currency)} started`
      );
    } else {
      const body = { ...common, sweepId: sweep!.id, floatAccountId: floatId! };
      void submit.run(
        completeSweepAction({ ...body, idempotencyKey: submission.keyFor(body) }),
        `Sweep ${sweep!.id} landed`
      );
    }
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!submit.busy) send();
      }}
    >
      {submit.error && (
        <p role="alert" className="text-body text-psp-danger">
          {submit.error}
        </p>
      )}

      {task.kind === "START_SWEEP" ? (
        <div>
          <label htmlFor={fieldId("clearingAccountId")} className={labelClass}>
            From paybill <span className="text-psp-danger">*</span>
          </label>
          <select
            {...fieldProps(errors, "clearingAccountId")}
            value={clearingId ?? ""}
            onChange={(event) =>
              setClearingId(event.target.value ? Number(event.target.value) : null)
            }
            className={cn(fieldProps(errors, "clearingAccountId").className, "mt-1.5")}
          >
            <option value="">Choose a paybill</option>
            {usableClearings.map((row) => (
              <option key={row.ledgerAccountId} value={row.ledgerAccountId}>
                {clearingName(row)} · {formatMoney(row.balance, row.currency)}
              </option>
            ))}
          </select>
          <FieldError errors={errors} name="clearingAccountId" />
        </div>
      ) : (
        <div>
          <label htmlFor={fieldId("floatAccountId")} className={labelClass}>
            {task.kind === "FUND" ? "Float to fund" : "Landed in"}{" "}
            <span className="text-psp-danger">*</span>
          </label>
          <select
            {...fieldProps(errors, "floatAccountId")}
            value={floatId ?? ""}
            onChange={(event) => setFloatId(event.target.value ? Number(event.target.value) : null)}
            className={cn(fieldProps(errors, "floatAccountId").className, "mt-1.5")}
          >
            <option value="">Choose a float</option>
            {usableFloats.map((row) => (
              <option key={row.ledgerAccountId} value={row.ledgerAccountId}>
                {floatName(row)} · {formatMoney(row.balance, row.currency)}
              </option>
            ))}
          </select>
          <FieldError errors={errors} name="floatAccountId" />
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <MoneyInput
          label={task.kind === "COMPLETE_SWEEP" ? "Amount that arrived" : "Amount"}
          name="amount"
          currency={currency}
          value={amount}
          onChange={setAmount}
          errors={errors}
          required
          hint={
            sweep
              ? `At most ${formatMoney(sweep.amount, sweep.currency)}, what was sent`
              : undefined
          }
        />
        {task.kind !== "COMPLETE_SWEEP" && (
          <div>
            <label htmlFor={fieldId("reference")} className={labelClass}>
              Transfer reference <span className="text-psp-danger">*</span>
            </label>
            <input
              {...fieldProps(errors, "reference")}
              value={reference}
              maxLength={80}
              placeholder="e.g. FT2631800017"
              onChange={(event) => setReference(event.target.value)}
              className={cn(fieldProps(errors, "reference").className, "mt-1.5 font-mono")}
            />
            <FieldError errors={errors} name="reference" />
          </div>
        )}
      </div>
      <div>
        <label htmlFor={fieldId("description")} className={labelClass}>
          Description <span className="text-psp-danger">*</span>
        </label>
        <input
          {...fieldProps(errors, "description")}
          value={description}
          maxLength={255}
          placeholder={
            task.kind === "FUND"
              ? "e.g. Top-up from the operating account"
              : task.kind === "START_SWEEP"
                ? "e.g. Weekly sweep to the B2C float"
                : "e.g. Landed in the B2C float"
          }
          onChange={(event) => setDescription(event.target.value)}
          className={cn(fieldProps(errors, "description").className, "mt-1.5")}
        />
        <FieldError errors={errors} name="description" />
      </div>

      <div className="overflow-x-auto rounded-xl border border-psp-line">
        <table className="w-full text-body">
          <caption className="sr-only">Lines the ledger will post</caption>
          <thead className={TABLE.head}>
            <tr>
              <th className={cell}>Account</th>
              <th className={cn(cell, "text-right")}>Debit</th>
              <th className={cn(cell, "text-right")}>Credit</th>
            </tr>
          </thead>
          <tbody>
            {lines.length ? (
              lines.map((line) => (
                <tr key={line.account} className="border-t border-psp-divider">
                  <td className={cell}>{line.account || "—"}</td>
                  <td className={cn(cell, "text-right")}>
                    {line.debit !== "0" && <Money amount={line.debit} currency={currency} />}
                  </td>
                  <td className={cn(cell, "text-right")}>
                    {line.credit !== "0" && <Money amount={line.credit} currency={currency} />}
                  </td>
                </tr>
              ))
            ) : (
              <tr className="border-t border-psp-divider">
                <td colSpan={3} className={cn(cell, "text-psp-muted")}>
                  Enter an amount to see the two lines.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {shortfall && shortfall !== "0" && !shortfall.startsWith("-") && (
        <p className="rounded-xl border border-psp-warning-line bg-psp-warning-soft px-4 py-3 text-body text-psp-ink">
          <Money amount={shortfall} currency={currency} /> stays in Float in transit after this.
          Clear it with an adjustment once you know where it went.
        </p>
      )}

      <div>
        <Button type="button" variant="outline" onClick={onClose} disabled={submit.busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={submit.busy}>
          {submit.busy ? "Working…" : confirm}
        </Button>
      </div>
    </form>
  );
}
