"use client";
import { useState, type FormEvent, type ReactNode } from "react";
import { ActionDialog } from "@/components/ui/action-dialog";
import { Button } from "@/components/ui/button";
import { fieldClass } from "@/components/ui/form-styles";
import { useActionSubmit } from "@/components/ui/use-action-submit";
import {
  removeSessionAction,
  saveCourtSessionAction,
  saveMediationSessionAction,
} from "../actions";
import {
  courtSessionTypeLabels,
  courtSessionTypes,
  sessionOutcomeLabels,
  type CourtSessionView,
  type LegalCaseView,
  type MediationCaseView,
  type MediationSessionView,
} from "../model";

const today = () => new Date().toISOString().slice(0, 10);
const text = (form: FormData, name: string) => String(form.get(name) ?? "");
/** "yes" / "no" / "" from a select, as true / false / unknown. */
const presence = (form: FormData, name: string) =>
  form.get(name) === "yes" ? true : form.get(name) === "no" ? false : null;
const presenceValue = (value: boolean | null | undefined) =>
  value === true ? "yes" : value === false ? "no" : "";

/** Date, outcome, adjournment reason (only when adjourned), next date and attendance. */
function SessionFields({
  outcomes,
  outcome,
  onOutcome,
  session,
  partyLabel,
  partyPresent,
  children,
}: {
  outcomes: readonly (keyof typeof sessionOutcomeLabels)[];
  outcome: string;
  onOutcome: (value: string) => void;
  session: (CourtSessionView | MediationSessionView) | null;
  /** "Accused present" or "Respondent present". */
  partyLabel: string;
  partyPresent: boolean | null | undefined;
  /** The forum's own fields: court and presiding officer, or venue and mediator. */
  children: ReactNode;
}) {
  return (
    <>
      <label className="text-sm">
        Date
        <input
          name="sessionDate"
          type="date"
          required
          max={today()}
          defaultValue={session?.date ?? today()}
          className={fieldClass}
        />
      </label>
      <label className="text-sm">
        Outcome
        <select
          name="outcome"
          value={outcome}
          onChange={(event) => onOutcome(event.target.value)}
          className={fieldClass}
        >
          {outcomes.map((value) => (
            <option key={value} value={value}>
              {sessionOutcomeLabels[value]}
            </option>
          ))}
        </select>
      </label>
      {outcome === "adjourned" && (
        <label className="text-sm sm:col-span-2">
          Reason for adjournment
          <input
            name="adjournmentReason"
            required
            maxLength={255}
            placeholder="e.g. Accused absent, witness unavailable"
            defaultValue={session?.adjournmentReason ?? ""}
            className={fieldClass}
          />
        </label>
      )}
      <label className="text-sm">
        Next session date
        <input
          name="nextSessionDate"
          type="date"
          defaultValue={session?.nextDate ?? ""}
          className={fieldClass}
        />
      </label>
      {children}
      <label className="text-sm">
        Attended for CREAW
        <input
          name="attendedBy"
          maxLength={160}
          defaultValue={session?.attendedBy ?? ""}
          className={fieldClass}
        />
      </label>
      <label className="text-sm">
        {partyLabel}
        <select
          name="partyPresent"
          defaultValue={presenceValue(partyPresent)}
          className={fieldClass}
        >
          <option value="">Not recorded</option>
          <option value="yes">Yes</option>
          <option value="no">No</option>
        </select>
      </label>
      <label className="text-sm sm:col-span-2">
        Notes
        <textarea
          name="notes"
          rows={3}
          maxLength={4000}
          placeholder={session ? "Leave blank to keep the notes on file" : undefined}
          className={fieldClass}
        />
      </label>
    </>
  );
}

function DialogButtons({
  busy,
  onCancel,
  label,
}: {
  busy: boolean;
  onCancel: () => void;
  label: string;
}) {
  return (
    <div className="sm:col-span-2">
      <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>
        Cancel
      </Button>
      <Button type="submit" disabled={busy}>
        {label}
      </Button>
    </div>
  );
}

/** Logs a court sitting of a case, or corrects one. */
export function CourtSessionDialog({
  legalCase,
  session,
  onClose,
  onDone,
}: {
  /** The case; the dialog is open while it is set. */
  legalCase: LegalCaseView | null;
  /** The session being corrected, or null to log a new one. */
  session: CourtSessionView | null;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const submit = useActionSubmit(onDone);
  const [outcome, setOutcome] = useState<string>(session?.outcome ?? "held");
  const [type, setType] = useState<string>(session?.type ?? "mention");
  const close = () => {
    submit.clearError();
    onClose();
  };
  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!legalCase) return;
    const form = new FormData(event.currentTarget);
    void submit.run(
      saveCourtSessionAction({
        sessionId: session?.id,
        caseId: legalCase.id,
        sessionType: type,
        sessionDate: text(form, "sessionDate"),
        outcome,
        adjournmentReason: text(form, "adjournmentReason"),
        nextSessionDate: text(form, "nextSessionDate"),
        court: text(form, "court"),
        presidingOfficer: text(form, "presidingOfficer"),
        attendedBy: text(form, "attendedBy"),
        accusedPresent: presence(form, "partyPresent"),
        notes: text(form, "notes"),
      }),
      session ? `Court session ${session.number} updated` : "Court session logged"
    );
  }
  const outcomes =
    type === "judgment"
      ? (["held", "adjourned", "judgment_delivered"] as const)
      : (["held", "adjourned"] as const);
  return (
    <ActionDialog
      open={legalCase !== null}
      busy={submit.busy}
      onClose={close}
      title={session ? `Edit court session ${session.number}` : "Log court session"}
      description={legalCase ? `${legalCase.number} · ${legalCase.survivor}` : undefined}
      error={submit.error}
      className="sm:max-w-[640px]"
    >
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={send}>
        <label className="text-sm sm:col-span-2">
          Session type
          <select
            name="sessionType"
            value={type}
            onChange={(event) => {
              setType(event.target.value);
              if (event.target.value !== "judgment" && outcome === "judgment_delivered")
                setOutcome("held");
            }}
            className={fieldClass}
          >
            {courtSessionTypes.map((value) => (
              <option key={value} value={value}>
                {courtSessionTypeLabels[value]}
              </option>
            ))}
          </select>
        </label>
        <SessionFields
          outcomes={outcomes}
          outcome={outcome}
          onOutcome={setOutcome}
          session={session}
          partyLabel="Accused present"
          partyPresent={session?.accusedPresent}
        >
          <label className="text-sm">
            Court
            <input
              name="court"
              maxLength={160}
              defaultValue={session ? (session.court ?? "") : (legalCase?.court ?? "")}
              className={fieldClass}
            />
          </label>
          <label className="text-sm">
            Presiding officer
            <input
              name="presidingOfficer"
              maxLength={160}
              placeholder="Magistrate or judge"
              defaultValue={session?.presidingOfficer ?? ""}
              className={fieldClass}
            />
          </label>
        </SessionFields>
        <DialogButtons
          busy={submit.busy}
          onCancel={close}
          label={session ? "Save changes" : "Log session"}
        />
      </form>
    </ActionDialog>
  );
}

/** Logs a mediation sitting, or corrects one. */
export function MediationSessionDialog({
  mediation,
  session,
  onClose,
  onDone,
}: {
  /** The mediation; the dialog is open while it is set. */
  mediation: MediationCaseView | null;
  session: MediationSessionView | null;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const submit = useActionSubmit(onDone);
  const [outcome, setOutcome] = useState<string>(session?.outcome ?? "held");
  const close = () => {
    submit.clearError();
    onClose();
  };
  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!mediation) return;
    const form = new FormData(event.currentTarget);
    void submit.run(
      saveMediationSessionAction({
        sessionId: session?.id,
        mediationId: mediation.id,
        sessionDate: text(form, "sessionDate"),
        outcome,
        adjournmentReason: text(form, "adjournmentReason"),
        nextSessionDate: text(form, "nextSessionDate"),
        venue: text(form, "venue"),
        mediator: text(form, "mediator"),
        attendedBy: text(form, "attendedBy"),
        respondentPresent: presence(form, "partyPresent"),
        notes: text(form, "notes"),
      }),
      session ? `Mediation session ${session.number} updated` : "Mediation session logged"
    );
  }
  return (
    <ActionDialog
      open={mediation !== null}
      busy={submit.busy}
      onClose={close}
      title={session ? `Edit mediation session ${session.number}` : "Log mediation session"}
      description={mediation ? `${mediation.number} · ${mediation.survivor}` : undefined}
      error={submit.error}
      className="sm:max-w-[640px]"
    >
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={send}>
        <SessionFields
          outcomes={["held", "adjourned"]}
          outcome={outcome}
          onOutcome={setOutcome}
          session={session}
          partyLabel="Respondent present"
          partyPresent={session?.respondentPresent}
        >
          <label className="text-sm">
            Venue
            <input
              name="venue"
              maxLength={160}
              placeholder="e.g. Chief's office, CREAW office"
              defaultValue={session?.venue ?? ""}
              className={fieldClass}
            />
          </label>
          <label className="text-sm">
            Mediator
            <input
              name="mediator"
              maxLength={160}
              defaultValue={session ? (session.mediator ?? "") : (mediation?.mediator ?? "")}
              className={fieldClass}
            />
          </label>
        </SessionFields>
        <DialogButtons
          busy={submit.busy}
          onCancel={close}
          label={session ? "Save changes" : "Log session"}
        />
      </form>
    </ActionDialog>
  );
}

/** Asks before removing a session logged by mistake; its number is not reused. */
export function RemoveSessionDialog({
  target,
  onClose,
  onDone,
}: {
  /** The session to remove, with which kind of case it belongs to. */
  target: { kind: "court" | "mediation"; session: { id: number; number: number } } | null;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const submit = useActionSubmit(onDone);
  const close = () => {
    submit.clearError();
    onClose();
  };
  const label = target
    ? `${target.kind === "court" ? "Court" : "Mediation"} session ${target.session.number}`
    : "";
  return (
    <ActionDialog
      open={target !== null}
      busy={submit.busy}
      onClose={close}
      title={`Remove ${label.toLowerCase()}?`}
      description="Only remove a session that was logged by mistake. The removal is recorded in the audit log."
      error={submit.error}
    >
      <div className="flex justify-end gap-2">
        <Button variant="outline" disabled={submit.busy} onClick={close}>
          Cancel
        </Button>
        <Button
          variant="destructive"
          disabled={submit.busy}
          onClick={() => {
            if (!target) return;
            void submit.run(
              removeSessionAction({ kind: target.kind, sessionId: target.session.id }),
              `${label} removed`
            );
          }}
        >
          Remove session
        </Button>
      </div>
    </ActionDialog>
  );
}
