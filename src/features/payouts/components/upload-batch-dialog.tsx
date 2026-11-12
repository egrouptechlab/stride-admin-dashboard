"use client";
import { useId, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Download, FileSpreadsheet, Upload } from "lucide-react";
import { ActionDialog } from "@/components/ui/action-dialog";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { fieldClass } from "@/components/ui/form-styles";
import { useActionSubmit } from "@/components/ui/use-action-submit";
import { useSubmissionKey } from "@/components/ui/use-submission-key";
import { uploadBatchAction } from "../batch-actions";
import {
  BATCH_TEMPLATE_PATH,
  MAX_BATCH_BYTES,
  MAX_BATCH_ROWS,
  batchHref,
  type PayoutOptions,
} from "../model";

/**
 * PAY-02 upload: a CSV from the template, for one merchant whose payouts are enabled. The BFF
 * validates every row; a file with any invalid row is rejected whole, and the batch page shows
 * which rows and why. A duplicate file or reference links to the batch it clashes with.
 */
export function UploadBatchDialog({
  open,
  onClose,
  merchants,
}: {
  open: boolean;
  onClose: () => void;
  merchants: PayoutOptions["uploadMerchants"];
}) {
  return (
    <ActionDialog
      open={open}
      onClose={onClose}
      title="Upload a bulk payout file"
      description={`A CSV from the template, up to ${MAX_BATCH_ROWS.toLocaleString("en-GB")} payouts and 5 MB. Every row is checked; if any row is wrong the whole file is rejected and nothing is created.`}
    >
      {open && <UploadBody merchants={merchants} onClose={onClose} />}
    </ActionDialog>
  );
}

/** Mounted per open, so the fields and the submission key start fresh. */
function UploadBody({
  merchants,
  onClose,
}: {
  merchants: PayoutOptions["uploadMerchants"];
  onClose: () => void;
}) {
  const router = useRouter();
  const fileId = useId();
  const submission = useSubmissionKey();
  const [merchantId, setMerchantId] = useState(merchants[0] ? String(merchants[0].id) : "");
  const [reference, setReference] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [existing, setExisting] = useState<{
    publicId: string;
    clientBatchReference: string;
  } | null>(null);
  const submit = useActionSubmit((message) => {
    onClose();
    router.refresh();
    void message;
  });
  const merchant = merchants.find((row) => String(row.id) === merchantId);
  const tooBig = Boolean(file && file.size > MAX_BATCH_BYTES);
  const ready = Boolean(
    merchant && reference.trim().length >= 3 && file && !tooBig && !submit.busy
  );

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready || !merchant || !file) return;
        setExisting(null);
        const body = { merchantId, reference: reference.trim(), name: file.name, size: file.size };
        const data = new FormData();
        data.set("merchantId", merchantId);
        data.set("clientBatchReference", reference.trim());
        data.set("currency", merchant.currency);
        data.set("idempotencyKey", submission.keyFor(body));
        data.set("file", file);
        void (async () => {
          const reply = await uploadBatchAction(data).catch(() => null);
          if (reply?.success && reply.data?.publicId) {
            onClose();
            router.push(batchHref(reply.data.publicId));
            return;
          }
          if (reply?.data?.existing) setExisting(reply.data.existing);
          // Reuse the submit hook's error and field handling for everything else.
          await submit.run(
            Promise.resolve(
              reply ?? { success: false, message: "Could not upload the file. Try again." }
            ),
            "Uploaded"
          );
        })();
      }}
    >
      {submit.error && (
        <p role="alert" className="text-[13.5px] text-psp-danger">
          {submit.error}
          {existing && (
            <>
              {" "}
              <Link href={batchHref(existing.publicId)} className="font-semibold underline">
                Open {existing.clientBatchReference}
              </Link>
            </>
          )}
        </p>
      )}
      <FormField label="Merchant" name="merchantId" errors={submit.fieldErrors} required>
        <select
          name="merchantId"
          className={fieldClass}
          value={merchantId}
          onChange={(event) => setMerchantId(event.target.value)}
        >
          {merchants.length === 0 && <option value="">No merchant has payouts enabled</option>}
          {merchants.map((row) => (
            <option key={row.id} value={row.id}>
              {row.name} · {row.currency}
            </option>
          ))}
        </select>
      </FormField>
      <FormField
        label="Batch reference"
        name="clientBatchReference"
        errors={submit.fieldErrors}
        required
        hint="Letters, digits, dots or dashes; unique for the merchant"
      >
        <input
          name="clientBatchReference"
          className={fieldClass}
          value={reference}
          maxLength={64}
          placeholder="e.g. PAYROLL-NOV-W3"
          onChange={(event) => setReference(event.target.value)}
        />
      </FormField>
      <FormField label="File" name="file" errors={submit.fieldErrors} required>
        <div className="mt-1.5 flex flex-col gap-2">
          <label
            htmlFor={fileId}
            className="flex cursor-pointer items-center gap-3 rounded-[12px] border-2 border-dashed border-psp-brand-line bg-psp-surface px-4 py-3"
          >
            <input
              id={fileId}
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
            <FileSpreadsheet aria-hidden="true" size={22} className="shrink-0 text-primary" />
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-[14px] font-semibold">
                {file ? file.name : "Choose a CSV file"}
              </span>
              <span
                role={tooBig ? "alert" : undefined}
                className={`text-[12.5px] ${tooBig ? "text-psp-danger" : "text-psp-faint"}`}
              >
                {tooBig
                  ? "Over 5 MB"
                  : file
                    ? `${(file.size / 1024).toFixed(1)} KB`
                    : "CSV from the template, at most 5 MB"}
              </span>
            </span>
          </label>
          <a
            href={BATCH_TEMPLATE_PATH}
            download
            className="inline-flex items-center gap-1.5 self-start text-[13px] font-semibold text-primary underline-offset-2 hover:underline"
          >
            <Download aria-hidden="true" size={14} />
            Download the template
          </a>
        </div>
      </FormField>
      <div className="flex justify-end gap-2 pt-1">
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" variant="accent" disabled={!ready}>
          <Upload aria-hidden="true" />
          {submit.busy ? "Uploading…" : "Upload"}
        </Button>
      </div>
    </form>
  );
}
