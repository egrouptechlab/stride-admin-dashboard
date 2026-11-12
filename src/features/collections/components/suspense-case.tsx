"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Hourglass } from "lucide-react";
import { ActionDialog } from "@/components/ui/action-dialog";
import { Button } from "@/components/ui/button";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { FormBanner } from "@/components/ui/form-banner";
import { fieldClass } from "@/components/ui/form-styles";
import { Money } from "@/components/ui/money";
import { FieldGrid } from "@/components/ui/record-parts";
import { useActionSubmit } from "@/components/ui/use-action-submit";
import { useSubmissionKey } from "@/components/ui/use-submission-key";
import { formatMoney } from "@/lib/money";
import { formatDateTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import {
  allocateCaseAction,
  loadAllocationOptionsAction,
  refundCaseAction,
  takeCaseAction,
  writeOffCaseAction,
} from "../suspense-actions";
import {
  PAYMENT_LOOKS,
  RESOLUTION_LABELS,
  SUSPENSE_STATUS_LOOKS,
  type AllocationOption,
  type SuspenseCase,
} from "../model";
import { caseActions, reasonLabel } from "../suspense";
import { Card, RecordLink, Status, paymentHref } from "./parts";
import { CaseSla } from "./suspense-queue";

type Dialog = "take" | "allocate" | "refund" | "write-off" | null;

/**
 * One suspense case (COL-04): the money, what the customer typed, the SLA, and the actions the
 * caller's role allows. Agents take cases; supervisors allocate, refund or write off.
 */
export function SuspenseCaseView({
  subject,
  access,
}: {
  subject: SuspenseCase;
  access: { canWork: boolean; canResolve: boolean };
}) {
  const router = useRouter();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [notice, setNotice] = useState("");
  const actions = caseActions(
    { status: subject.status, hasReceivedPayment: Boolean(subject.receivedPayment) },
    access
  );
  const money = formatMoney(subject.amount, subject.currency);
  const done = (message: string) => {
    setDialog(null);
    setNotice(message);
    router.refresh();
  };
  const common = { caseId: subject.id, updatedAt: subject.updatedAt };

  return (
    <div className="flex flex-col gap-6">
      <FormBanner tone="success">{notice}</FormBanner>
      <section
        aria-label="Case"
        className="flex flex-wrap items-start justify-between gap-4 rounded-[16px] border border-psp-line bg-white p-5"
        style={{
          borderLeft: "4px solid var(--psp-workspace-collections)",
          backgroundImage:
            "linear-gradient(135deg, color-mix(in srgb, var(--psp-workspace-collections) 14%, white), white 70%)",
        }}
      >
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-[13px] text-psp-body">
            Case #{subject.id} · {reasonLabel(subject.reasonCode)}
          </p>
          <p className="font-heading text-[26px] font-bold text-psp-ink">
            <Money amount={subject.amount} currency={subject.currency} />
          </p>
          <p className="text-[13.5px] text-psp-body">
            Paybill {subject.paybill.shortcode} · receipt{" "}
            <span className="font-mono">{subject.receipt}</span> · customer typed{" "}
            <span className="font-mono">
              {subject.billRefRaw ? `“${subject.billRefRaw}”` : "nothing"}
            </span>
          </p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <Status looks={SUSPENSE_STATUS_LOOKS} value={subject.status} />
          <CaseSla row={subject} />
        </div>
      </section>

      {(actions.take || actions.allocate || actions.refund || actions.writeOff) && (
        <section aria-label="Actions" className="flex flex-wrap gap-2">
          {actions.take && <Button onClick={() => setDialog("take")}>Take the case</Button>}
          {actions.allocate && (
            <Button onClick={() => setDialog("allocate")}>Allocate to a merchant</Button>
          )}
          {actions.refund && (
            <Button variant="outline" onClick={() => setDialog("refund")}>
              Refund the customer
            </Button>
          )}
          {actions.writeOff && (
            <Button variant="outline" onClick={() => setDialog("write-off")}>
              Write off
            </Button>
          )}
        </section>
      )}
      {actions.waitingForSupervisor && (
        <p
          role="status"
          className="flex items-center gap-2 rounded-xl bg-psp-info-soft px-4 py-3 text-sm text-psp-info"
        >
          <Hourglass size={16} aria-hidden="true" />
          Waiting for a supervisor to resolve.
        </p>
      )}
      {subject.status === "REFUND_PENDING" && (
        <p role="status" className="rounded-xl bg-psp-info-soft px-4 py-3 text-sm text-psp-info">
          A refund payout ({subject.refundPayoutReference ?? "reference pending"}) is under way. The
          case closes when the payout succeeds.
        </p>
      )}
      {!subject.receivedPayment && subject.status !== "CLOSED" && (
        <p className="rounded-xl bg-psp-neutral-soft px-4 py-3 text-sm text-psp-body">
          This money arrived as a provider callback that couldn&apos;t become a payment (for example
          an amount with cents), so it can only be refunded or written off.
        </p>
      )}

      <Card title="Case">
        <FieldGrid
          fields={[
            ["Reason", reasonLabel(subject.reasonCode)],
            [
              "Customer typed",
              subject.billRefRaw ? (
                <span key="b" className="font-mono">
                  {subject.billRefRaw}
                </span>
              ) : (
                "—"
              ),
            ],
            [
              "Payer",
              subject.payerMasked ? (
                <span key="p" className="font-mono">
                  {subject.payerMasked}
                </span>
              ) : (
                "—"
              ),
            ],
            [
              "Payment",
              subject.receivedPayment ? (
                <RecordLink
                  key="r"
                  href={paymentHref(subject.receivedPayment.publicId)}
                  label={<span className="font-mono">{subject.receipt}</span>}
                  looks={PAYMENT_LOOKS}
                  status={subject.receivedPayment.status}
                />
              ) : (
                `Provider callback #${subject.c2bMessageId ?? "—"}`
              ),
            ],
            ["Opened", formatDateTime(subject.createdAt)],
            ["SLA deadline", formatDateTime(subject.slaDeadlineAt)],
            ["Taken by", subject.takenBy?.name ?? "—"],
            ["Notes", subject.statusDescription ?? "—"],
            [
              "Resolution",
              subject.resolution
                ? (RESOLUTION_LABELS[subject.resolution] ?? subject.resolution)
                : "Not resolved",
            ],
            [
              "Resolved",
              subject.resolvedAt
                ? `${formatDateTime(subject.resolvedAt)} by ${subject.resolvedBy?.name ?? "—"}`
                : "—",
            ],
          ]}
        />
      </Card>

      <ConfirmActionDialog
        open={dialog === "take"}
        onClose={() => setDialog(null)}
        onStale={router.refresh}
        title={`Take case #${subject.id}?`}
        effect="The case moves to In review under your name, so others know you're on it."
        confirmLabel="Take the case"
        successMessage={`Case #${subject.id} is yours`}
        reason={{
          label: "What you're doing",
          placeholder: "e.g. Calling the customer to ask which merchant they paid",
        }}
        onConfirm={({ reason, idempotencyKey }) =>
          takeCaseAction({ ...common, note: reason, idempotencyKey })
        }
        onDone={done}
      />
      <ConfirmActionDialog
        open={dialog === "refund"}
        onClose={() => setDialog(null)}
        onStale={router.refresh}
        title={`Refund ${money} to the customer?`}
        effect={`A refund payout of ${money} is sent to the payer (${subject.payerMasked ?? "number on file"}). The case closes when it succeeds and can't be allocated meanwhile.`}
        confirmLabel={`Refund ${money}`}
        successMessage="Refund requested"
        tone="danger"
        reason={{
          label: "Note",
          placeholder: "e.g. No merchant claims it; customer asked for the money back",
        }}
        onConfirm={({ reason, idempotencyKey }) =>
          refundCaseAction({ ...common, note: reason, idempotencyKey })
        }
        onDone={done}
      />
      <ConfirmActionDialog
        open={dialog === "write-off"}
        onClose={() => setDialog(null)}
        onStale={router.refresh}
        title={`Write off ${money}?`}
        effect="The case closes for good without the money going to a merchant or back to the customer."
        confirmLabel={`Write off ${money}`}
        successMessage={`Case #${subject.id} written off`}
        tone="danger"
        reason={{ label: "Reason", placeholder: "e.g. Customer unreachable after 30 days" }}
        onConfirm={({ reason, idempotencyKey }) =>
          writeOffCaseAction({ ...common, reason, idempotencyKey })
        }
        onDone={done}
      />
      <ActionDialog
        open={dialog === "allocate"}
        onClose={() => setDialog(null)}
        title={`Allocate ${money} to a merchant`}
        description="The payment goes to the chosen service, the ledger moves it out of suspense and the merchant gets a SUSPENSE_ALLOCATED webhook. The case then closes."
        size="wide"
      >
        {dialog === "allocate" && (
          <AllocateForm
            subject={subject}
            money={money}
            onDone={done}
            onStale={router.refresh}
            onClose={() => setDialog(null)}
          />
        )}
      </ActionDialog>
    </div>
  );
}

/** Mounted per open, so the choice, note and submission key start fresh. */
function AllocateForm({
  subject,
  money,
  onDone,
  onStale,
  onClose,
}: {
  subject: SuspenseCase;
  money: string;
  onDone: (message: string) => void;
  onStale: () => void;
  onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const [options, setOptions] = useState<AllocationOption[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [chosen, setChosen] = useState<AllocationOption | null>(null);
  const [note, setNote] = useState("");
  const submission = useSubmissionKey();
  const submit = useActionSubmit(onDone, { onStale });

  useEffect(() => {
    let active = true;
    const timer = setTimeout(
      async () => {
        const reply = await loadAllocationOptionsAction(subject.id, search).catch(() => null);
        if (!active) return;
        setOptions(reply?.data ?? []);
        setLoadError(reply?.success ? "" : (reply?.message ?? "Could not load merchant services"));
      },
      search ? 250 : 0
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [search, subject.id]);

  const trimmed = note.trim();
  const ready = chosen?.eligible && trimmed.length >= 3 && trimmed.length <= 255;
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready || submit.busy) return;
        const body = { merchantServiceId: chosen.merchantServiceId, note: trimmed };
        void submit.run(
          allocateCaseAction({
            caseId: subject.id,
            updatedAt: subject.updatedAt,
            ...body,
            idempotencyKey: submission.keyFor(body),
          }),
          `${money} allocated to ${chosen.merchantName}`
        );
      }}
    >
      {submit.error && (
        <p role="alert" className="text-[13.5px] text-psp-danger">
          {submit.error}
        </p>
      )}
      <label className="flex flex-col gap-1.5 text-sm font-semibold text-psp-ink-soft">
        Find the merchant
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Name, merchant code or service"
          className={fieldClass}
        />
      </label>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-sm font-semibold text-psp-ink-soft">Merchant service</legend>
        {loadError && <p className="text-sm text-psp-danger">{loadError}</p>}
        {options === null ? (
          <p className="text-sm text-psp-muted">Loading…</p>
        ) : options.length === 0 ? (
          <p className="text-sm text-psp-muted">No merchant services match.</p>
        ) : (
          <ul className="flex max-h-64 flex-col gap-1.5 overflow-y-auto">
            {options.map((option) => (
              <li key={option.merchantServiceId}>
                <label
                  className={cn(
                    "flex items-center gap-3 rounded-[10px] border px-3 py-2.5 text-sm",
                    option.eligible
                      ? "cursor-pointer border-psp-line hover:border-psp-brand-line"
                      : "border-psp-divider bg-psp-surface text-psp-muted",
                    chosen?.merchantServiceId === option.merchantServiceId &&
                      "border-psp-brand bg-psp-brand-soft"
                  )}
                >
                  <input
                    type="radio"
                    name="merchantServiceId"
                    disabled={!option.eligible}
                    checked={chosen?.merchantServiceId === option.merchantServiceId}
                    onChange={() => setChosen(option)}
                    className="accent-psp-brand"
                  />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-semibold text-psp-ink">
                      {option.merchantName}
                      {option.merchantCode && (
                        <span className="font-mono font-normal text-psp-body">
                          {" "}
                          · {option.merchantCode}
                        </span>
                      )}
                    </span>
                    <span className="text-[12.5px]">
                      {option.serviceCode} · {option.currency}
                    </span>
                  </span>
                  {!option.eligible && option.reason && (
                    <span className="text-right text-[12.5px] text-psp-warning">
                      {option.reason}
                    </span>
                  )}
                </label>
              </li>
            ))}
          </ul>
        )}
        {submit.fieldErrors.merchantServiceId && (
          <span className="text-[12.5px] text-psp-danger">
            {submit.fieldErrors.merchantServiceId}
          </span>
        )}
      </fieldset>
      <label className="flex flex-col text-sm font-semibold text-psp-ink-soft">
        <span>
          Note <span className="text-psp-danger">*</span>
        </span>
        <textarea
          rows={3}
          maxLength={255}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="e.g. Customer confirmed by phone it was for Acme invoice 1190"
          className={cn(fieldClass, "resize-y font-normal")}
        />
        <span className="mt-1 text-[12.5px] font-normal text-psp-muted">
          {submit.fieldErrors.note ??
            "At least 3 characters. Kept on the case and in the audit log."}
        </span>
      </label>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose} disabled={submit.busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={!ready || submit.busy}>
          {submit.busy
            ? "Allocating…"
            : chosen
              ? `Allocate ${money} to ${chosen.merchantName}`
              : "Allocate"}
        </Button>
      </div>
    </form>
  );
}
