"use client";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { FormBanner } from "@/components/ui/form-banner";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { ActionDialog } from "@/components/ui/action-dialog";
import { Button } from "@/components/ui/button";
import { fieldClass } from "@/components/ui/form-styles";
import { useActionSubmit } from "@/components/ui/use-action-submit";
import { useLoadedOptions } from "@/components/ui/use-loaded-options";
import {
  closeMediationAction,
  loadMediationOptionsAction,
  openMediationAction,
  updateMediationAction,
} from "../actions";
import { mediationCloseOutcomes, mediationOutcomeLabels, type MediationCaseView } from "../model";

const today = () => new Date().toISOString().slice(0, 10);
const text = (form: FormData, name: string) => String(form.get(name) ?? "");

function Buttons({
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

/** Opens a mediation: the survivor, the dispute and who mediates. */
export function OpenMediationDialog({
  open,
  defaults,
  onClose,
  onDone,
}: {
  open: boolean;
  /** Preselected survivor and dispute type, e.g. carried over from the Open legal case dialog. */
  defaults?: { enrollmentId?: number; caseTypeId?: number };
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const submit = useActionSubmit(onDone);
  const options = useLoadedOptions(open, loadMediationOptionsAction);
  const close = () => {
    submit.clearError();
    onClose();
  };
  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void submit.run(
      openMediationAction({
        enrollmentId: Number(form.get("enrollmentId")),
        caseTypeId: Number(form.get("caseTypeId")),
        openedDate: text(form, "openedDate"),
        mediator: text(form, "mediator"),
        respondent: text(form, "respondent"),
      }),
      "Mediation opened"
    );
  }
  return (
    <ActionDialog
      open={open}
      busy={submit.busy}
      onClose={close}
      title="Open mediation"
      description="Violence Against Women & Girls"
      error={submit.error || options.error}
      className="sm:max-w-[640px]"
    >
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={send}>
        <label className="text-sm sm:col-span-2">
          Survivor (participant)
          <SearchableSelect
            key={options.data ? "ready" : "loading"}
            name="enrollmentId"
            required
            defaultValue={defaults?.enrollmentId}
            emptyLabel={
              options.loading ? "Loading survivors…" : "Choose a survivor enrolled in VAWG"
            }
            options={(options.data?.survivors ?? []).map((survivor) => ({
              value: survivor.enrollmentId,
              label: survivor.label,
            }))}
          />
        </label>
        <label className="text-sm">
          Dispute type
          <select
            key={options.data ? "ready" : "loading"}
            name="caseTypeId"
            required
            defaultValue={defaults?.caseTypeId}
            className={fieldClass}
          >
            {(options.data?.caseTypes ?? []).map((type) => (
              <option key={type.id} value={type.id}>
                {type.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          Opened
          <input
            name="openedDate"
            type="date"
            required
            max={today()}
            defaultValue={today()}
            className={fieldClass}
          />
        </label>
        <label className="text-sm">
          Mediator
          <input
            name="mediator"
            maxLength={160}
            placeholder="CREAW staff, chief or elder"
            className={fieldClass}
          />
        </label>
        <label className="text-sm">
          Respondent
          <input name="respondent" maxLength={160} className={fieldClass} />
        </label>
        <Buttons busy={submit.busy} onCancel={close} label="Open mediation" />
      </form>
    </ActionDialog>
  );
}

/** Edits an open mediation's dispute type, mediator and respondent. */
export function EditMediationDialog({
  mediation,
  onClose,
  onDone,
}: {
  mediation: MediationCaseView | null;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const submit = useActionSubmit(onDone);
  const options = useLoadedOptions(mediation !== null, loadMediationOptionsAction);
  const caseTypes = options.data?.caseTypes ?? [];
  // The current dispute type stays selectable even when the lookup omits it.
  const typeOptions =
    mediation && !caseTypes.some((type) => type.id === mediation.caseTypeId)
      ? [{ id: mediation.caseTypeId, name: mediation.disputeType }, ...caseTypes]
      : caseTypes;
  const close = () => {
    submit.clearError();
    onClose();
  };
  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!mediation) return;
    const form = new FormData(event.currentTarget);
    void submit.run(
      updateMediationAction({
        mediationId: mediation.id,
        caseTypeId: Number(form.get("caseTypeId")),
        mediator: text(form, "mediator"),
        respondent: text(form, "respondent"),
      }),
      `${mediation.number} updated`
    );
  }
  return (
    <ActionDialog
      open={mediation !== null}
      busy={submit.busy}
      onClose={close}
      title="Edit mediation"
      description={mediation ? `${mediation.number} · ${mediation.survivor}` : undefined}
      error={submit.error || options.error}
      className="sm:max-w-[640px]"
    >
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={send}>
        <label className="text-sm sm:col-span-2">
          Dispute type
          <select
            name="caseTypeId"
            required
            defaultValue={mediation?.caseTypeId}
            className={fieldClass}
          >
            {typeOptions.map((type) => (
              <option key={type.id} value={type.id}>
                {type.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          Mediator
          <input
            name="mediator"
            maxLength={160}
            defaultValue={mediation?.mediator ?? ""}
            className={fieldClass}
          />
        </label>
        <label className="text-sm">
          Respondent
          <input
            name="respondent"
            aria-label="Respondent"
            maxLength={160}
            defaultValue=""
            className={fieldClass}
          />
          <span className="mt-1 block text-xs text-muted-foreground">
            Leave blank to keep the respondent on file
          </span>
        </label>
        <Buttons busy={submit.busy} onCancel={close} label="Save changes" />
      </form>
    </ActionDialog>
  );
}

/** Closes a mediation as resolved (recording the agreement), unresolved or withdrawn. */
export function CloseMediationDialog({
  mediation,
  onClose,
  onDone,
}: {
  mediation: MediationCaseView | null;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const submit = useActionSubmit(onDone);
  const [outcome, setOutcome] = useState<string>("resolved");
  const close = () => {
    submit.clearError();
    onClose();
  };
  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!mediation) return;
    const form = new FormData(event.currentTarget);
    void submit.run(
      closeMediationAction({
        mediationId: mediation.id,
        outcome,
        closedDate: text(form, "closedDate"),
        agreementTerms: text(form, "agreementTerms"),
      }),
      `${mediation.number} closed as ${mediationOutcomeLabels[outcome].toLowerCase()}`
    );
  }
  return (
    <ActionDialog
      open={mediation !== null}
      busy={submit.busy}
      onClose={close}
      title="Close mediation"
      description={mediation ? `${mediation.number} · ${mediation.survivor}` : undefined}
      error={submit.error}
      className="sm:max-w-[560px]"
    >
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={send}>
        <label className="text-sm">
          Outcome
          <select
            name="outcome"
            value={outcome}
            onChange={(event) => setOutcome(event.target.value)}
            className={fieldClass}
          >
            {mediationCloseOutcomes.map((value) => (
              <option key={value} value={value}>
                {mediationOutcomeLabels[value]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          Closed
          <input
            name="closedDate"
            type="date"
            required
            max={today()}
            defaultValue={today()}
            className={fieldClass}
          />
        </label>
        {outcome === "resolved" && (
          <label className="text-sm sm:col-span-2">
            Agreement reached
            <textarea
              name="agreementTerms"
              required
              rows={4}
              maxLength={4000}
              placeholder="What the parties agreed, e.g. maintenance amount and visiting days"
              className={fieldClass}
            />
          </label>
        )}
        <p className="text-[12.5px] text-creaw-faint sm:col-span-2">
          To take the matter to court instead, use Escalate to court.
        </p>
        <Buttons busy={submit.busy} onCancel={close} label="Close mediation" />
      </form>
    </ActionDialog>
  );
}

/** The register's "Open mediation" button with its dialog. */
export function OpenMediationButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [feedback, setFeedback] = useState("");
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus />
        Open mediation
      </Button>
      <FormBanner tone="success">{feedback}</FormBanner>
      <OpenMediationDialog
        key={open ? "open" : "closed"}
        open={open}
        onClose={() => setOpen(false)}
        onDone={(message) => {
          setOpen(false);
          setFeedback(message);
          router.refresh();
        }}
      />
    </>
  );
}
