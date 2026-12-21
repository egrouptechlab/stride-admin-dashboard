"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { ActionDialog } from "@/components/ui/action-dialog";
import { Button } from "@/components/ui/button";
import { fieldClass } from "@/components/ui/form-styles";
import { useActionSubmit } from "@/components/ui/use-action-submit";
import { cn } from "@/lib/utils";
import { openWalletAction } from "../actions";
import {
  MAX_DEPARTMENT_ID,
  MAX_DISPLAY_NAME,
  PURPOSE_CODE,
  purposeCodeFrom,
  WALLET_OPENED_MESSAGE,
} from "../model";

const HINT =
  "A department has one wallet per currency. The wallet starts empty: allocate a budget to it next, and another person in Finance approves that.";

/** "Open wallet" and its dialog. Finance keeps no department list yet, so the department is typed as its reference. */
export function OpenWalletButton() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus size={16} aria-hidden="true" />
        Open wallet
      </Button>
      <ActionDialog
        open={open}
        busy={busy}
        onClose={() => setOpen(false)}
        title="Open wallet"
        description={HINT}
      >
        {open && <OpenWalletForm onBusy={setBusy} onClose={() => setOpen(false)} />}
      </ActionDialog>
    </>
  );
}

function Field({
  label,
  name,
  errors,
  hint,
  children,
}: {
  label: string;
  name: string;
  errors: Record<string, string>;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="flex flex-col text-body font-semibold text-psp-ink-soft">
      <span>
        {label} <span className="text-psp-danger">*</span>
      </span>
      {children}
      {hint && <span className="mt-1 text-note font-normal text-psp-muted">{hint}</span>}
      {errors[name] && (
        <span className="mt-1 text-note font-normal text-psp-danger">{errors[name]}</span>
      )}
    </label>
  );
}

/** Mounted per open, so the fields start empty again. */
function OpenWalletForm({
  onBusy,
  onClose,
}: {
  onBusy: (busy: boolean) => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const [displayName, setDisplayName] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [purpose, setPurpose] = useState("");
  const [currency, setCurrency] = useState("KES");
  const submit = useActionSubmit((message) => {
    onClose();
    toast.success(message);
    router.refresh();
  });
  useEffect(() => {
    onBusy(submit.busy);
    return () => onBusy(false);
  }, [submit.busy, onBusy]);

  const code = purposeCodeFrom(purpose);
  const ready =
    displayName.trim().length > 0 &&
    departmentId.trim().length > 0 &&
    PURPOSE_CODE.test(code) &&
    /^[A-Z]{3}$/.test(currency);
  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready || submit.busy) return;
        void submit.run(
          openWalletAction({
            departmentId: departmentId.trim(),
            currency,
            purposeCode: code,
            displayName: displayName.trim(),
          }),
          WALLET_OPENED_MESSAGE
        );
      }}
    >
      {submit.error && (
        <p role="alert" className="text-body text-psp-danger">
          {submit.error}
        </p>
      )}
      <Field label="Wallet name" name="displayName" errors={submit.fieldErrors}>
        <input
          name="displayName"
          maxLength={MAX_DISPLAY_NAME}
          value={displayName}
          disabled={submit.busy}
          onChange={(event) => setDisplayName(event.target.value)}
          placeholder="e.g. Events"
          className={cn(fieldClass, "font-normal")}
        />
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field
          label="Department"
          name="departmentId"
          errors={submit.fieldErrors}
          hint="The department's reference, as Finance knows it."
        >
          <input
            name="departmentId"
            maxLength={MAX_DEPARTMENT_ID}
            value={departmentId}
            disabled={submit.busy}
            onChange={(event) => setDepartmentId(event.target.value)}
            placeholder="e.g. operations"
            className={cn(fieldClass, "font-normal")}
          />
        </Field>
        <Field label="Currency" name="currency" errors={submit.fieldErrors}>
          <input
            name="currency"
            maxLength={3}
            value={currency}
            disabled={submit.busy}
            onChange={(event) => setCurrency(event.target.value.toUpperCase())}
            className={cn(fieldClass, "font-mono font-normal")}
          />
        </Field>
      </div>
      <Field
        label="Purpose"
        name="purposeCode"
        errors={submit.fieldErrors}
        hint={code ? `Stored as ${code}` : "What the money is for, e.g. Events or Marketing."}
      >
        <input
          name="purposeCode"
          value={purpose}
          disabled={submit.busy}
          onChange={(event) => setPurpose(event.target.value)}
          placeholder="e.g. Events"
          className={cn(fieldClass, "font-normal")}
        />
      </Field>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose} disabled={submit.busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={!ready || submit.busy}>
          {submit.busy ? "Opening…" : "Open wallet"}
        </Button>
      </div>
    </form>
  );
}
