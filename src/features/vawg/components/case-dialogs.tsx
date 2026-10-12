"use client";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { useState, type FormEvent } from "react";
import { ActionDialog } from "@/components/ui/action-dialog";
import { Button } from "@/components/ui/button";
import { FileDropField } from "@/components/ui/file-drop-field";
import { fieldClass } from "@/components/ui/form-styles";
import { useActionSubmit } from "@/components/ui/use-action-submit";
import { useLoadedOptions } from "@/components/ui/use-loaded-options";
import { createPillarDomainAction } from "@/features/pillars/actions";
import {
  attachCaseFileAction,
  closeLegalCaseAction,
  escalateMediationAction,
  loadCaseOptionsAction,
  updateLegalCaseAction,
} from "../actions";
import type { LegalCaseView, MediationCaseView } from "../model";

/** Document types a legal case file holds; stored as document.document_type. */
export const caseFileTypes = [
  ["p3_form", "P3 form"],
  ["prc_form", "PRC form"],
  ["police_abstract", "Police abstract (OB)"],
  ["case_intake_form", "Case intake form"],
  ["court_summons", "Court summons"],
  ["judgment", "Judgment"],
  ["supporting_document", "Supporting document"],
] as const;
/** Document types a mediation file holds. */
export const mediationFileTypes = [
  ["mediation_agreement", "Signed agreement"],
  ["supporting_document", "Supporting document"],
] as const;
export const caseFileCode = (label: string) =>
  caseFileTypes.find(([, name]) => name === label)?.[0] ?? "supporting_document";

/** Edit the court details without placing a masked OB number into the write payload. */
export function EditCaseDialog({
  legalCase,
  onClose,
  onDone,
}: {
  legalCase: LegalCaseView | null;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const submit = useActionSubmit(onDone);
  const options = useLoadedOptions(legalCase !== null, loadCaseOptionsAction);
  const caseTypes = options.data?.caseTypes ?? [];
  // The case's current type stays selectable even when the lookup omits it (deactivated or failed).
  const typeOptions =
    legalCase && !caseTypes.some((type) => type.id === legalCase.caseTypeId)
      ? [{ id: legalCase.caseTypeId, name: legalCase.caseType }, ...caseTypes]
      : caseTypes;
  const close = () => {
    submit.clearError();
    onClose();
  };
  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!legalCase) return;
    const form = new FormData(event.currentTarget);
    void submit.run(
      updateLegalCaseAction({
        caseId: legalCase.id,
        caseTypeId: Number(form.get("caseTypeId")),
        court: String(form.get("court") ?? ""),
        courtFileNumber: String(form.get("courtFileNumber") ?? ""),
        obNumber: String(form.get("obNumber") ?? ""),
        assignedOfficer: String(form.get("assignedOfficer") ?? ""),
        counsellor: String(form.get("counsellor") ?? ""),
      }),
      `${legalCase.number} updated`
    );
  }
  return (
    <ActionDialog
      open={legalCase !== null}
      busy={submit.busy}
      onClose={close}
      title="Edit legal case"
      description={legalCase ? `${legalCase.number} · ${legalCase.survivor}` : undefined}
      error={submit.error || options.error}
      className="sm:max-w-[640px]"
    >
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={send}>
        <label className="text-sm sm:col-span-2">
          Case type
          <select
            name="caseTypeId"
            required
            defaultValue={legalCase?.caseTypeId}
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
          Court
          <input name="court" defaultValue={legalCase?.court ?? ""} className={fieldClass} />
        </label>
        <label className="text-sm">
          Court file number
          <input
            name="courtFileNumber"
            defaultValue={legalCase?.courtFileNumber ?? ""}
            className={fieldClass}
          />
        </label>
        <label className="text-sm">
          OB number
          <input name="obNumber" aria-label="OB number" defaultValue="" className={fieldClass} />
          <span className="mt-1 block text-xs text-muted-foreground">
            Leave blank to keep the current OB number
          </span>
        </label>
        <label className="text-sm">
          Assigned officer
          <input
            name="assignedOfficer"
            defaultValue={legalCase?.assignedOfficer ?? ""}
            className={fieldClass}
          />
        </label>
        <label className="text-sm">
          Counsellor
          <input
            name="counsellor"
            defaultValue={legalCase?.counsellor ?? ""}
            className={fieldClass}
          />
        </label>
        <p className="text-[12.5px] text-creaw-faint sm:col-span-2">
          The court status and next court date follow the logged court sessions.
        </p>
        <div className="sm:col-span-2">
          <Button type="button" variant="outline" disabled={submit.busy} onClick={close}>
            Cancel
          </Button>
          <Button type="submit" disabled={submit.busy}>
            Save changes
          </Button>
        </div>
      </form>
    </ActionDialog>
  );
}

/** Closes a case; its status then stays closed and no more sessions can be logged. */
export function CloseCaseDialog({
  legalCase,
  onClose,
  onDone,
}: {
  legalCase: LegalCaseView | null;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const submit = useActionSubmit(onDone);
  const close = () => {
    submit.clearError();
    onClose();
  };
  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!legalCase) return;
    const closedDate = String(new FormData(event.currentTarget).get("closedDate"));
    void submit.run(
      closeLegalCaseAction({ caseId: legalCase.id, closedDate }),
      `${legalCase.number} closed`
    );
  }
  return (
    <ActionDialog
      open={legalCase !== null}
      busy={submit.busy}
      onClose={close}
      title="Close case"
      description={legalCase ? `${legalCase.number} · ${legalCase.survivor}` : undefined}
      error={submit.error}
    >
      <form className="space-y-4" onSubmit={send}>
        <label className="block text-sm">
          Closed
          <input
            name="closedDate"
            type="date"
            required
            max={new Date().toISOString().slice(0, 10)}
            defaultValue={new Date().toISOString().slice(0, 10)}
            className={fieldClass}
          />
        </label>
        <p className="text-[12.5px] text-creaw-faint">
          A closed case takes no more court sessions.
        </p>
        <div>
          <Button type="button" variant="outline" disabled={submit.busy} onClick={close}>
            Cancel
          </Button>
          <Button type="submit" disabled={submit.busy}>
            Close case
          </Button>
        </div>
      </form>
    </ActionDialog>
  );
}

/** The design's "Attach": add a file to a case (e.g. a missing P3 form) or to a mediation. */
export function AttachCaseFileDialog({
  legalCase,
  mediation = null,
  documentType,
  onClose,
  onDone,
}: {
  legalCase: LegalCaseView | null;
  /** Attach to this mediation instead of a legal case. */
  mediation?: MediationCaseView | null;
  /** Preselected type, e.g. the missing form's label. */
  documentType?: string;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const submit = useActionSubmit(onDone);
  const [ready, setReady] = useState(false);
  const target = mediation
    ? {
        id: mediation.id,
        number: mediation.number,
        survivor: mediation.survivor,
        kind: mediation.disputeType,
      }
    : legalCase
      ? {
          id: legalCase.id,
          number: legalCase.number,
          survivor: legalCase.survivor,
          kind: legalCase.caseType,
        }
      : null;
  const fileTypes: readonly (readonly [string, string])[] = mediation
    ? mediationFileTypes
    : caseFileTypes;
  const close = () => {
    submit.clearError();
    onClose();
  };
  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!target) return;
    const form = new FormData(event.currentTarget);
    const type = String(form.get("documentType"));
    void submit.run(
      attachCaseFileAction({
        caseId: target.id,
        ownerType: mediation ? "mediation_case" : "legal_case",
        documentType: type,
        fileUrl: String(form.get("fileUrl") ?? ""),
      }),
      `${fileTypes.find(([code]) => code === type)?.[1] ?? "Document"} attached`
    );
  }
  return (
    <ActionDialog
      open={target !== null}
      busy={submit.busy}
      onClose={close}
      title="Attach document"
      description={target ? `${target.number} · ${target.survivor}` : undefined}
      error={submit.error}
      className="sm:max-w-[560px]"
    >
      <form className="space-y-4" onSubmit={send}>
        <label className="block text-sm">
          Document type
          <select
            name="documentType"
            defaultValue={documentType ? caseFileCode(documentType) : "supporting_document"}
            className={fieldClass}
          >
            {fileTypes.map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <FileDropField
          name="fileUrl"
          target={target ? `${target.number} — ${target.kind}` : undefined}
          onChange={setReady}
        />
        <div>
          <Button type="button" variant="outline" disabled={submit.busy} onClick={close}>
            Cancel
          </Button>
          <Button type="submit" disabled={submit.busy || !ready}>
            Upload &amp; attach
          </Button>
        </div>
      </form>
    </ActionDialog>
  );
}

/**
 * The design's "Open legal case": pick the survivor and case type rather than typing ids.
 * Opened from a mediation, it escalates that mediation: the survivor is fixed and the
 * mediation closes as escalated. Otherwise a case type that usually starts with mediation
 * suggests opening a mediation instead.
 */
export function OpenCaseDialog({
  open,
  escalate = null,
  onClose,
  onDone,
  onSuggestMediation,
}: {
  open: boolean;
  /** The open mediation this case continues, when escalating. */
  escalate?: MediationCaseView | null;
  onClose: () => void;
  onDone: (message: string) => void;
  /** Offered when the chosen case type usually starts with mediation. */
  onSuggestMediation?: (choice: { enrollmentId?: number; caseTypeId?: number }) => void;
}) {
  const submit = useActionSubmit(onDone);
  const options = useLoadedOptions(open, loadCaseOptionsAction);
  const caseTypes = options.data?.caseTypes ?? [];
  const [caseTypeId, setCaseTypeId] = useState<number | null>(escalate?.caseTypeId ?? null);
  const [enrollmentId, setEnrollmentId] = useState<number | null>(escalate?.enrollmentId ?? null);
  const chosen = caseTypes.find((type) => type.id === caseTypeId) ?? caseTypes[0];
  const close = () => {
    submit.clearError();
    onClose();
  };
  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const values = {
      enrollmentId: escalate ? escalate.enrollmentId : Number(form.get("enrollmentId")),
      caseTypeId: Number(form.get("caseTypeId")),
      openedDate: String(form.get("openedDate")),
    };
    void submit.run(
      escalate
        ? escalateMediationAction({ ...values, mediationId: escalate.id })
        : createPillarDomainAction("vawg", values),
      escalate ? `${escalate.number} escalated to court` : "Legal case opened"
    );
  }
  return (
    <ActionDialog
      open={open}
      busy={submit.busy}
      onClose={close}
      title={escalate ? "Escalate to court" : "Open legal case"}
      description={
        escalate
          ? `${escalate.number} · ${escalate.survivor} — the mediation closes as escalated`
          : "Violence Against Women & Girls"
      }
      error={submit.error || options.error}
      className="sm:max-w-[640px]"
    >
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={send}>
        {escalate ? (
          <p className="text-sm sm:col-span-2">
            Survivor: <span className="font-semibold">{escalate.survivor}</span>
          </p>
        ) : (
          <label className="text-sm sm:col-span-2">
            Survivor (participant)
            <SearchableSelect
              key={options.data ? "ready" : "loading"}
              name="enrollmentId"
              required
              onChange={(value) => setEnrollmentId(value ? Number(value) : null)}
              emptyLabel={
                options.loading ? "Loading survivors…" : "Choose a survivor enrolled in VAWG"
              }
              options={(options.data?.survivors ?? []).map((survivor) => ({
                value: survivor.enrollmentId,
                label: survivor.label,
              }))}
            />
          </label>
        )}
        <label className="text-sm">
          Case type
          <select
            key={options.data ? "ready" : "loading"}
            name="caseTypeId"
            required
            defaultValue={escalate?.caseTypeId}
            onChange={(event) => setCaseTypeId(Number(event.target.value))}
            className={fieldClass}
          >
            {caseTypes.map((type) => (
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
            defaultValue={new Date().toISOString().slice(0, 10)}
            className={fieldClass}
          />
        </label>
        <div>
          <Button type="button" variant="outline" disabled={submit.busy} onClick={close}>
            Cancel
          </Button>
          <Button type="submit" disabled={submit.busy}>
            {escalate ? "Escalate to court" : "Open legal case"}
          </Button>
        </div>
        {!escalate && chosen?.route === "mediation_adr_first" && (
          <p role="note" className="text-[12.5px] text-creaw-faint sm:col-span-2">
            This case type usually starts with mediation.{" "}
            {onSuggestMediation && (
              <button
                type="button"
                className="font-semibold text-primary underline"
                onClick={() =>
                  onSuggestMediation({
                    enrollmentId: enrollmentId ?? undefined,
                    caseTypeId: chosen.id,
                  })
                }
              >
                Open mediation instead
              </button>
            )}
          </p>
        )}
      </form>
    </ActionDialog>
  );
}
