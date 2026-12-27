"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ActionDialog } from "@/components/ui/action-dialog";
import { Button } from "@/components/ui/button";
import { fieldClass } from "@/components/ui/form-styles";
import { MoneyInput } from "@/components/ui/money-input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { useActionSubmit } from "@/components/ui/use-action-submit";
import { formatMoney, parseWholeAmount } from "@/lib/money";
import { randomId } from "@/lib/random-id";
import { cn } from "@/lib/utils";
import { requestMerchantCollectionPushAction } from "../actions";
import type { MerchantCollectionAccount, MerchantService } from "../model";

const MAX_DESCRIPTION = 100;

const HINT =
  "Sends an M-Pesa STK prompt to the phone number for the payer to approve. There's no second approval, and requests are never edited: to change one, wait for it to expire or fail and request again.";

/** "Request a payment" and its dialog: an M-Pesa STK push to a customer's phone (MER-03). */
export function RequestPushButton({
  services,
  accounts,
}: {
  services: MerchantService[];
  accounts: MerchantCollectionAccount[];
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Request a payment</Button>
      <ActionDialog
        open={open}
        busy={busy}
        onClose={() => setOpen(false)}
        title="Request a payment"
        description={HINT}
        size="wide"
      >
        {open && (
          <RequestPushForm
            services={services}
            accounts={accounts}
            onBusy={setBusy}
            onClose={() => setOpen(false)}
          />
        )}
      </ActionDialog>
    </>
  );
}

function Field({
  label,
  name,
  errors,
  required = true,
  hint,
  className,
  children,
}: {
  label: string;
  name: string;
  errors: Record<string, string>;
  required?: boolean;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={cn("flex flex-col text-body font-semibold text-psp-ink-soft", className)}>
      <span>
        {label} {required && <span className="text-psp-danger">*</span>}
      </span>
      {children}
      {hint && <span className="mt-1 text-note font-normal text-psp-muted">{hint}</span>}
      {errors[name] && (
        <span className="mt-1 text-note font-normal text-psp-danger">{errors[name]}</span>
      )}
    </label>
  );
}

/** Mounted per open, so a fresh `merchantTransactionId` is made; a retry sends the same one. */
function RequestPushForm({
  services,
  accounts,
  onBusy,
  onClose,
}: {
  services: MerchantService[];
  accounts: MerchantCollectionAccount[];
  onBusy: (busy: boolean) => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const [merchantTransactionId] = useState(() => randomId());
  const [msisdn, setMsisdn] = useState("");
  const [serviceCode, setServiceCode] = useState(
    services.length === 1 ? services[0].serviceCode : ""
  );
  const [shortcode, setShortcode] = useState(
    accounts.length === 1 ? accounts[0].shortcode : ""
  );
  const [value, setValue] = useState("");
  const [description, setDescription] = useState("");
  const submit = useActionSubmit((message) => {
    onClose();
    toast.success(message);
    router.refresh();
  });
  useEffect(() => {
    onBusy(submit.busy);
    return () => onBusy(false);
  }, [submit.busy, onBusy]);

  const selectedService = services.find((candidate) => candidate.serviceCode === serviceCode);
  const ready =
    msisdn.trim().length > 0 &&
    serviceCode.trim().length > 0 &&
    (accounts.length <= 1 || shortcode.trim().length > 0) &&
    parseWholeAmount(value, { min: BigInt(1) }) !== null;
  const errors = submit.fieldErrors;
  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready || submit.busy) return;
        void submit.run(
          requestMerchantCollectionPushAction({
            merchantTransactionId,
            msisdn: msisdn.trim(),
            serviceCode: serviceCode.trim(),
            amount: value,
            ...(shortcode.trim() ? { shortcode: shortcode.trim() } : {}),
            ...(description.trim() ? { description: description.trim() } : {}),
          }),
          "Push sent."
        );
      }}
    >
      {submit.error && (
        <p role="alert" className="text-body text-psp-danger">
          {submit.error}
        </p>
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Payer phone number" name="msisdn" errors={errors}>
          <input
            name="msisdn"
            value={msisdn}
            disabled={submit.busy}
            onChange={(event) => setMsisdn(event.target.value)}
            placeholder="254712345678"
            className={cn(fieldClass, "font-normal")}
          />
        </Field>
        <Field label="Service code" name="serviceCode" errors={errors}>
          <SearchableSelect
            name="serviceCode"
            value={serviceCode}
            disabled={submit.busy}
            required
            onChange={(next) => setServiceCode(next ?? "")}
            options={services.map((service) => ({
              value: service.serviceCode,
              label:
                service.minAmount && service.maxAmount
                  ? `${service.serviceCode} (${formatMoney(service.minAmount, "KES")} – ${formatMoney(service.maxAmount, "KES")})`
                  : service.serviceCode,
            }))}
            emptyLabel={services.length === 0 ? "No service available" : "Choose a service"}
            label="Service code"
          />
        </Field>
        <MoneyInput
          label="Amount"
          name="amount"
          currency="KES"
          value={value}
          onChange={setValue}
          errors={errors}
          required
          disabled={submit.busy}
          hint={
            selectedService?.minAmount && selectedService?.maxAmount
              ? `Between ${formatMoney(selectedService.minAmount, "KES")} and ${formatMoney(selectedService.maxAmount, "KES")} for this service`
              : undefined
          }
        />
        <Field
          label="Paybill or till number"
          name="shortcode"
          errors={errors}
          required={accounts.length > 1}
          hint={accounts.length <= 1 ? undefined : "Which of your paybills to collect into"}
        >
          <SearchableSelect
            name="shortcode"
            value={shortcode}
            disabled={submit.busy || accounts.length <= 1}
            required={accounts.length > 1}
            onChange={(next) => setShortcode(next ? String(next) : "")}
            options={accounts.map((account) => ({
              value: account.shortcode,
              label: `${account.accountName} · ${account.providerName} ${account.shortcode}`,
            }))}
            emptyLabel={accounts.length === 0 ? "No paybill or till available" : "Choose an account"}
            label="Paybill or till number"
          />
        </Field>
        <Field
          label="Reference"
          name="description"
          errors={errors}
          required={false}
          className="sm:col-span-2"
          hint="What this request is for; the reference code shown to the payer is always generated for you"
        >
          <textarea
            name="description"
            rows={2}
            maxLength={MAX_DESCRIPTION}
            value={description}
            disabled={submit.busy}
            onChange={(event) => setDescription(event.target.value)}
            className={cn(fieldClass, "resize-y font-normal")}
          />
        </Field>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose} disabled={submit.busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={!ready || submit.busy}>
          {submit.busy ? "Sending…" : "Send push"}
        </Button>
      </div>
    </form>
  );
}
