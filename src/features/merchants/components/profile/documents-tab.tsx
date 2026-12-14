"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, FileText, FileUp, ShieldCheck } from "lucide-react";
import { AlertBanner } from "@/components/ui/alert-banner";
import { ActionDialog } from "@/components/ui/action-dialog";
import { Button } from "@/components/ui/button";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { Dialog, DialogBand, DialogContent, DialogDescription } from "@/components/ui/dialog";
import { fieldProps } from "@/components/ui/field-error";
import { FormField } from "@/components/ui/form-field";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { SectionTitle } from "@/components/ui/record-parts";
import { StatusBadge } from "@/components/ui/status-badge";
import { useActionSubmit } from "@/components/ui/use-action-submit";
import { useSubmissionKey } from "@/components/ui/use-submission-key";
import { formatDateTime } from "@/lib/time";
import { statusLook } from "@/lib/status";
import {
  documentLinkAction,
  recordCheckAction,
  reviewDocumentAction,
  uploadDocumentAction,
  recordTestDocumentAction,
} from "../../actions";
import {
  CHECK_LOOKS,
  DOCUMENT_FILE_TYPES,
  DOCUMENT_LOOKS,
  optionName,
  type DocumentView,
  type MerchantOptions,
  type MerchantProfile,
} from "../../model";
import { TABLE } from "@/components/ui/table-styles";

type Done = (message: string) => void;
const kb = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/**
 * Documents and checks (spec ONB-04): what the merchant and its people have provided, each
 * document's review, and every check by subject. Approval (ONB-05) looks at the latest check of
 * each subject.
 */
export function DocumentsTab({
  profile,
  options,
  canUpload,
  canReview,
  identityMode = false,
  onDone,
}: {
  profile: MerchantProfile;
  options: MerchantOptions;
  canUpload: boolean;
  canReview: boolean;
  identityMode?: boolean;
  onDone: Done;
}) {
  const router = useRouter();
  const [uploading, setUploading] = useState(false);
  const [checking, setChecking] = useState(false);
  const [preview, setPreview] = useState<DocumentView | null>(null);
  const [reviewing, setReviewing] = useState<{
    doc: DocumentView;
    decision: "ACCEPTED" | "REJECTED";
  } | null>(null);
  const documentTypes = [...options.documentTypes.organisation, ...options.documentTypes.person];

  return (
    <div className="flex flex-col gap-6">
      {identityMode && (
        <AlertBanner tone="warning">
          Test document references use a placeholder URL. File bytes are not sent or stored; preview
          is unavailable until document storage is connected.
        </AlertBanner>
      )}
      <section aria-label="Documents" className="flex flex-col gap-3">
        <SectionTitle
          note={
            canUpload ? (
              <Button variant="outline" size="sm" onClick={() => setUploading(true)}>
                <FileUp aria-hidden="true" />
                Upload document
              </Button>
            ) : undefined
          }
        >
          Documents
        </SectionTitle>
        {profile.documents.length === 0 ? (
          <p className="rounded-xl border border-dashed border-psp-line-strong surface-card p-5 text-body text-psp-body">
            No documents yet. Uploading the first one moves the merchant into KYB review.
          </p>
        ) : (
          <ul className="flex flex-col gap-2.5">
            {profile.documents.map((doc) => {
              const look = statusLook(DOCUMENT_LOOKS, doc.status);
              return (
                <li
                  key={doc.id}
                  className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-psp-line surface-card p-4"
                >
                  <div className="flex min-w-0 flex-col gap-0.5 text-note text-psp-body">
                    <p className="flex flex-wrap items-center gap-2 text-body font-semibold text-psp-ink">
                      {optionName(documentTypes, doc.documentType)}
                      <StatusBadge tone={look.tone}>{look.label}</StatusBadge>
                    </p>
                    <p>
                      {doc.ownerType === "PERSON" ? `${doc.ownerName} · ` : ""}
                      {doc.documentNumber ?? "No number"} · {kb(doc.fileSizeBytes)}
                    </p>
                    <p className="text-psp-muted">
                      Uploaded {formatDateTime(doc.createdAt)}
                      {doc.uploadedBy ? ` by ${doc.uploadedBy}` : ""}
                      {doc.reviewedAt
                        ? ` · reviewed ${formatDateTime(doc.reviewedAt)}${doc.reviewedBy ? ` by ${doc.reviewedBy}` : ""}`
                        : ""}
                    </p>
                    {doc.statusDescription && (
                      <p className="text-psp-danger">{doc.statusDescription}</p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {!identityMode && (
                      <Button variant="outline" size="sm" onClick={() => setPreview(doc)}>
                        <Eye aria-hidden="true" />
                        Preview
                      </Button>
                    )}
                    {canReview && doc.status === "UPLOADED" && (
                      <>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setReviewing({ doc, decision: "REJECTED" })}
                        >
                          Reject
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => setReviewing({ doc, decision: "ACCEPTED" })}
                        >
                          Accept
                        </Button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-label="Checks" className="flex flex-col gap-3">
        <SectionTitle
          note={
            canReview ? (
              <Button variant="outline" size="sm" onClick={() => setChecking(true)}>
                <ShieldCheck aria-hidden="true" />
                Run or record a check
              </Button>
            ) : undefined
          }
        >
          Checks
        </SectionTitle>
        {profile.checks.length === 0 ? (
          <p className="text-body text-psp-muted">No checks yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-psp-line surface-card">
            <table className="w-full min-w-[640px] text-left text-body">
              <thead className={TABLE.head}>
                <tr>
                  <th scope="col" className="px-4 py-2.5 font-semibold">
                    Subject
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">
                    Provider
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">
                    Result
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">
                    When
                  </th>
                </tr>
              </thead>
              <tbody>
                {profile.checks.map((check) => {
                  const look = statusLook(CHECK_LOOKS, check.result);
                  return (
                    <tr key={check.id} className="border-t border-psp-divider align-top">
                      <td className="px-4 py-2.5">
                        <span className="font-semibold text-psp-ink">{check.subjectName}</span>
                        <span className="block text-caption text-psp-muted">
                          {check.subjectType.toLowerCase()}
                        </span>
                      </td>
                      <td className="px-4 py-2.5">
                        {check.provider === "MANUAL"
                          ? `Manual${check.checkedBy ? ` · ${check.checkedBy}` : ""}`
                          : check.provider.replaceAll("_", " ").toLowerCase()}
                        {check.note && (
                          <span className="block text-note text-psp-body">{check.note}</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <StatusBadge tone={look.tone}>{look.label}</StatusBadge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-psp-body">
                        {formatDateTime(check.createdAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ActionDialog
        open={uploading}
        onClose={() => setUploading(false)}
        title={identityMode ? "Record a test document" : "Upload a document"}
        description={
          identityMode
            ? "Only the selected file's type and size are sent. Its bytes are not sent or stored."
            : "PDF, JPEG or PNG, up to 10 MB. It waits for review once uploaded."
        }
      >
        {uploading && (
          <UploadForm
            profile={profile}
            options={options}
            identityMode={identityMode}
            onClose={() => setUploading(false)}
            onDone={(message) => {
              setUploading(false);
              onDone(message);
            }}
          />
        )}
      </ActionDialog>
      <ActionDialog
        open={checking}
        onClose={() => setChecking(false)}
        title="Run or record a check"
        description="A check has exactly one subject: the organisation, one of its people, or one document."
      >
        {checking && (
          <CheckForm
            profile={profile}
            options={options}
            onClose={() => setChecking(false)}
            onDone={(message) => {
              setChecking(false);
              onDone(message);
            }}
          />
        )}
      </ActionDialog>
      <ConfirmActionDialog
        onStale={router.refresh}
        open={reviewing !== null}
        onClose={() => setReviewing(null)}
        question={
          reviewing?.decision === "ACCEPTED" ? "Accept this document?" : "Reject this document?"
        }
        effect={
          reviewing
            ? `${optionName(documentTypes, reviewing.doc.documentType)}${reviewing.doc.ownerType === "PERSON" ? ` for ${reviewing.doc.ownerName}` : ""}. ${reviewing.decision === "ACCEPTED" ? "It counts towards KYB approval." : "The merchant will need to provide it again."}`
            : ""
        }
        confirmLabel={reviewing?.decision === "ACCEPTED" ? "Accept document" : "Reject document"}
        successMessage={
          reviewing?.decision === "ACCEPTED" ? "Document accepted" : "Document rejected"
        }
        tone={reviewing?.decision === "REJECTED" ? "danger" : "default"}
        reason={
          reviewing?.decision === "REJECTED"
            ? { label: "Reason", placeholder: "e.g. The copy is blurred" }
            : undefined
        }
        onConfirm={({ reason, idempotencyKey }) =>
          reviewDocumentAction({
            merchantId: profile.id,
            documentId: reviewing?.doc.id,
            decision: reviewing?.decision,
            reason,
            updatedAt: reviewing?.doc.updatedAt,
            idempotencyKey,
          })
        }
        onDone={(message) => {
          setReviewing(null);
          onDone(message);
        }}
      />
      <PreviewDialog
        merchantId={profile.id}
        doc={preview}
        title={preview ? optionName(documentTypes, preview.documentType) : ""}
        onClose={() => setPreview(null)}
      />
    </div>
  );
}

function UploadForm({
  profile,
  options,
  identityMode,
  onClose,
  onDone,
}: {
  profile: MerchantProfile;
  options: MerchantOptions;
  identityMode: boolean;
  onClose: () => void;
  onDone: Done;
}) {
  const submission = useSubmissionKey();
  const submit = useActionSubmit(onDone);
  const errors = submit.fieldErrors;
  const [owner, setOwner] = useState("ORGANISATION");
  const types =
    owner === "ORGANISATION" ? options.documentTypes.organisation : options.documentTypes.person;
  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const file = form.get("file");
        const values = {
          owner,
          documentType: form.get("documentType"),
          documentNumber: form.get("documentNumber"),
          personId: form.get("personId"),
          file: file instanceof File ? `${file.name}:${file.size}:${file.lastModified}` : "",
        };
        form.set("merchantId", String(profile.id));
        form.set("ownerType", owner === "ORGANISATION" ? "ORGANISATION" : "PERSON");
        if (owner === "ORGANISATION") form.delete("personId");
        form.set("idempotencyKey", submission.keyFor(values));
        const action =
          identityMode && file instanceof File
            ? recordTestDocumentAction({
                merchantId: profile.id,
                ownerType: owner,
                personId: owner === "PERSON" ? Number(form.get("personId")) : null,
                documentType: String(form.get("documentType") ?? ""),
                documentNumber: String(form.get("documentNumber") ?? ""),
                mimeType: file.type,
                sizeBytes: file.size,
                idempotencyKey: form.get("idempotencyKey"),
              })
            : uploadDocumentAction(form);
        void submit.run(
          action,
          identityMode
            ? "Test document reference recorded. File bytes were not sent or stored."
            : "Document uploaded"
        );
      }}
    >
      {submit.error && (
        <p role="alert" className="text-body text-psp-danger">
          {submit.error}
        </p>
      )}
      <FormField label="Belongs to" name="owner" errors={errors} required>
        <SearchableSelect
          name="owner"
          value={owner}
          onChange={(next) => setOwner(next ?? "ORGANISATION")}
          options={[
            { value: "ORGANISATION", label: `${profile.tradingName} (the organisation)` },
            { value: "PERSON", label: "One of its people" },
          ]}
          emptyLabel="Choose an owner"
          label="Belongs to"
          required
        />
      </FormField>
      {owner === "PERSON" && (
        <FormField label="Person" name="personId" errors={errors} required>
          <SearchableSelect
            name="personId"
            defaultValue={profile.people[0]?.personId ?? null}
            options={profile.people.map((person) => ({
              value: person.personId,
              label: `${person.name} · ${optionName(options.relationships, person.relationship)}`,
            }))}
            emptyLabel="Choose a person"
            label="Person"
            required
          />
        </FormField>
      )}
      <FormField label="Document type" name="documentType" errors={errors} required>
        <SearchableSelect
          key={owner}
          name="documentType"
          defaultValue={types[0]?.code ?? null}
          options={types.map((type) => ({ value: type.code, label: type.name }))}
          emptyLabel="Choose a document type"
          label="Document type"
          required
        />
      </FormField>
      <FormField label="Document number" name="documentNumber" errors={errors}>
        <input {...fieldProps(errors, "documentNumber")} maxLength={40} autoComplete="off" />
      </FormField>
      <FormField
        label="File"
        name="file"
        errors={errors}
        required
        hint={
          identityMode
            ? "PDF, JPEG or PNG, up to 10 MB. Only file type and size will be recorded."
            : "PDF, JPEG or PNG, up to 10 MB."
        }
      >
        <input
          {...fieldProps(errors, "file")}
          type="file"
          accept={DOCUMENT_FILE_TYPES.join(",")}
          required
        />
      </FormField>
      <div>
        <Button type="button" variant="outline" onClick={onClose} disabled={submit.busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={submit.busy}>
          {submit.busy ? "Saving…" : identityMode ? "Record test reference" : "Upload document"}
        </Button>
      </div>
    </form>
  );
}

function CheckForm({
  profile,
  options,
  onClose,
  onDone,
}: {
  profile: MerchantProfile;
  options: MerchantOptions;
  onClose: () => void;
  onDone: Done;
}) {
  const submission = useSubmissionKey();
  const submit = useActionSubmit(onDone);
  const errors = submit.fieldErrors;
  const [mode, setMode] = useState<"RUN" | "MANUAL">("RUN");
  const documentTypes = [...options.documentTypes.organisation, ...options.documentTypes.person];
  const subjects = [
    { value: `ORGANISATION:${profile.id}`, label: `${profile.tradingName} (organisation)` },
    ...profile.people.map((person) => ({
      value: `PERSON:${person.personId}`,
      label: `${person.name} (person)`,
    })),
    ...profile.documents.map((doc) => ({
      value: `DOCUMENT:${doc.id}`,
      label: `${optionName(documentTypes, doc.documentType)} (document)`,
    })),
  ];
  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const form = Object.fromEntries(new FormData(event.currentTarget)) as Record<
          string,
          string
        >;
        const [subjectType, subjectId] = form.subject.split(":");
        const values = {
          subjectType,
          subjectId: Number(subjectId),
          mode,
          result: mode === "MANUAL" ? form.result : undefined,
          note: mode === "MANUAL" ? form.note : undefined,
        };
        void submit.run(
          recordCheckAction({
            ...values,
            merchantId: profile.id,
            idempotencyKey: submission.keyFor(values),
          }),
          mode === "RUN" ? "Check run" : "Check recorded"
        );
      }}
    >
      {submit.error && (
        <p role="alert" className="text-body text-psp-danger">
          {submit.error}
        </p>
      )}
      <FormField label="Subject" name="subject" errors={errors} required>
        <SearchableSelect
          name="subject"
          defaultValue={subjects[0]?.value ?? null}
          options={subjects}
          emptyLabel="Choose a subject"
          label="Subject"
          required
        />
      </FormField>
      <fieldset className="flex flex-col gap-2">
        <legend className="text-body font-semibold text-psp-ink-soft">How</legend>
        <label className="flex items-center gap-2 text-body">
          <input
            type="radio"
            name="mode"
            checked={mode === "RUN"}
            onChange={() => setMode("RUN")}
          />
          Ask the provider now
        </label>
        <label className="flex items-center gap-2 text-body">
          <input
            type="radio"
            name="mode"
            checked={mode === "MANUAL"}
            onChange={() => setMode("MANUAL")}
          />
          Record a check done by hand
        </label>
      </fieldset>
      {mode === "MANUAL" && (
        <>
          <FormField label="Result" name="result" errors={errors} required>
            <SearchableSelect
              name="result"
              defaultValue={Object.keys(CHECK_LOOKS)[0]}
              options={Object.entries(CHECK_LOOKS).map(([code, look]) => ({
                value: code,
                label: look.label,
              }))}
              emptyLabel="Choose a result"
              label="Result"
              required
            />
          </FormField>
          <FormField label="What was checked" name="note" errors={errors} required>
            <textarea {...fieldProps(errors, "note")} rows={3} maxLength={255} required />
          </FormField>
        </>
      )}
      <div>
        <Button type="button" variant="outline" onClick={onClose} disabled={submit.busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={submit.busy}>
          {submit.busy ? "Saving…" : mode === "RUN" ? "Run check" : "Record check"}
        </Button>
      </div>
    </form>
  );
}

/** A read-only preview through a short-lived link from the BFF. */
function PreviewDialog({
  merchantId,
  doc,
  title,
  onClose,
}: {
  merchantId: number;
  doc: DocumentView | null;
  title: string;
  onClose: () => void;
}) {
  const [state, setState] = useState<{ id: number; url: string | null; error: string } | null>(
    null
  );
  useEffect(() => {
    if (!doc) return;
    let active = true;
    let objectUrl: string | null = null;
    documentLinkAction(merchantId, doc.id)
      .then(async (reply) => {
        if (!reply.success || !reply.data) {
          if (active) setState({ id: doc.id, url: null, error: reply.message });
          return;
        }
        // Inline (data:) links become object URLs, which browsers allow in frames.
        let url = reply.data;
        if (url.startsWith("data:")) {
          objectUrl = URL.createObjectURL(await (await fetch(url)).blob());
          url = objectUrl;
        }
        if (active) setState({ id: doc.id, url, error: "" });
      })
      .catch(() => {
        if (active) setState({ id: doc.id, url: null, error: "Could not open the file" });
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [merchantId, doc]);
  const current = doc && state?.id === doc.id ? state : null;
  return (
    <Dialog
      open={doc !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="flex h-[min(86vh,900px)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[900px]">
        <DialogBand title={title} icon={FileText} />
        <DialogDescription className="px-5 pt-4">
          {doc ? `${doc.ownerName} · ${doc.documentNumber ?? "No number"}` : ""}
        </DialogDescription>
        <div className="mx-5 mt-3 mb-5 min-h-0 flex-1 overflow-hidden rounded-[10px] border border-psp-line bg-psp-canvas">
          {!current ? (
            <p className="p-4 text-body text-psp-muted">Opening…</p>
          ) : current.error ? (
            <p role="alert" className="p-4 text-body text-psp-danger">
              {current.error}
            </p>
          ) : doc?.mimeType.startsWith("image/") ? (
            // eslint-disable-next-line @next/next/no-img-element -- a short-lived document link, not a static asset
            <img src={current.url!} alt={title} className="h-full w-full object-contain" />
          ) : (
            <iframe src={current.url!} title={title} className="h-full w-full" />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
