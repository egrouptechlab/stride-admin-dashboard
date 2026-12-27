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
import {
  destinationsFor,
  providerLabel,
  validateDestination,
  MAX_ACCOUNT_REFERENCE,
  MAX_BANK_ACCOUNT_NAME,
  MAX_BANK_ACCOUNT_NUMBER,
  type PlatformDestinationType,
} from "@/features/finance/platform-payments";
import { initiateMerchantPayoutAction } from "../actions";
import type { MerchantPayoutAccount, MerchantPayoutService } from "../model";

const MAX_REFERENCE = 150;

const DESTINATION_OPTIONS: { value: PlatformDestinationType; label: string }[] = [
  { value: "MPESA", label: "M-Pesa number" },
  { value: "BANK", label: "Bank" },
  { value: "IM_ACCOUNT", label: "I&M account" },
  { value: "PAYBILL", label: "Paybill" },
  { value: "TILL", label: "Till" },
];

const HINT = "Sends the payout to the recipient straight away.";

/**
 * "Initiate payout" and its dialog; `accounts` are the merchant's own assigned payout sources,
 * `services` its own payout services - a payout must name one (rule enforced by payout-service).
 */
export function InitiatePayoutButton({
  accounts,
  services,
}: {
  accounts: MerchantPayoutAccount[];
  services: MerchantPayoutService[];
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Initiate payout</Button>
      <ActionDialog
        open={open}
        busy={busy}
        onClose={() => setOpen(false)}
        title="Initiate payout"
        description={HINT}
        size="wide"
      >
        {open && (
          <InitiatePayoutForm
            accounts={accounts}
            services={services}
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

/**
 * Mounted per open, so the fields start empty and a fresh `merchantTransactionId` is made. A retry
 * of the same dialog sends the same ID, so Finance can't take the same payout twice.
 */
function InitiatePayoutForm({
  accounts,
  services,
  onBusy,
  onClose,
}: {
  accounts: MerchantPayoutAccount[];
  services: MerchantPayoutService[];
  onBusy: (busy: boolean) => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const [merchantTransactionId] = useState(() => randomId());
  const [accountId, setAccountId] = useState(
    accounts.length === 1 ? String(accounts[0].payoutAccountId) : ""
  );
  const [serviceCode, setServiceCode] = useState(
    services.length === 1 ? services[0].serviceCode : ""
  );
  const [type, setType] = useState<PlatformDestinationType>("MPESA");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [bankCode, setBankCode] = useState("");
  const [bankAccountNumber, setBankAccountNumber] = useState("");
  /** Who the money goes to, whatever the destination type (payout-service's own recipientName). */
  const [recipientName, setRecipientName] = useState("");
  const [shortCode, setShortCode] = useState("");
  const [accountReference, setAccountReference] = useState("");
  const [value, setValue] = useState("");
  const [reference, setReference] = useState("");
  const selected = accounts.find((candidate) => String(candidate.payoutAccountId) === accountId);
  const allowed = selected ? destinationsFor(selected.providerCode) : [];
  const submit = useActionSubmit((message) => {
    onClose();
    toast.success(message);
    router.refresh();
  });
  useEffect(() => {
    onBusy(submit.busy);
    return () => onBusy(false);
  }, [submit.busy, onBusy]);

  const note = reference.trim();
  const whole = parseWholeAmount(value, { min: BigInt(1) });
  const destination = validateDestination(
    type === "MPESA"
      ? { type, phoneNumber: phoneNumber.trim() }
      : type === "TILL"
        ? { type, shortCode: shortCode.trim() }
        : type === "PAYBILL"
          ? { type, shortCode: shortCode.trim(), accountReference }
          : type === "IM_ACCOUNT"
            ? { type, bankAccountNumber, bankAccountName: recipientName }
            : { type, bankCode, bankAccountNumber, bankAccountName: recipientName },
    whole
  );
  const selectedService = services.find((candidate) => candidate.serviceCode === serviceCode);
  const name = recipientName.trim();
  const ready =
    selected !== undefined &&
    serviceCode.trim().length > 0 &&
    allowed.includes(type) &&
    destination.ok &&
    name.length > 0 &&
    name.length <= MAX_BANK_ACCOUNT_NAME &&
    whole !== null &&
    note.length > 0 &&
    note.length <= MAX_REFERENCE;
  const destinationErrors = destination.ok ? {} : destination.fieldErrors;
  /** Shown once the field has something in it, so a fresh empty form never flashes "Required". */
  const destinationErrorShown = (field: string, current: string) =>
    destinationErrors[field] && current.trim() ? { [field]: destinationErrors[field] } : {};
  const errors = {
    ...destinationErrorShown("phoneNumber", phoneNumber),
    ...destinationErrorShown("shortCode", shortCode),
    ...destinationErrorShown("accountReference", accountReference),
    ...destinationErrorShown("bankAccountNumber", bankAccountNumber),
    ...destinationErrorShown("bankCode", bankCode),
    ...(name && name.length > MAX_BANK_ACCOUNT_NAME
      ? { recipientName: `At most ${MAX_BANK_ACCOUNT_NAME} characters` }
      : {}),
    ...(destinationErrors.amount ? { amount: destinationErrors.amount } : {}),
    ...submit.fieldErrors,
  };
  const input = (
    name: string,
    current: string,
    set: (next: string) => void,
    options: { maxLength?: number; placeholder?: string } = {}
  ) => (
    <input
      name={name}
      value={current}
      disabled={submit.busy}
      onChange={(event) => set(event.target.value)}
      className={cn(fieldClass, "font-normal")}
      {...options}
    />
  );
  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready || submit.busy || !selected) return;
        void submit.run(
          initiateMerchantPayoutAction({
            merchantTransactionId,
            serviceCode,
            reference: note,
            recipientName: name,
            destinationType: type,
            ...(type === "MPESA"
              ? { phoneNumber: phoneNumber.trim() }
              : type === "TILL"
                ? { shortCode: shortCode.trim() }
                : type === "PAYBILL"
                  ? { shortCode: shortCode.trim(), accountReference: accountReference.trim() }
                  : type === "IM_ACCOUNT"
                    ? { bankAccountNumber: bankAccountNumber.trim() }
                    : { bankCode: bankCode.trim(), bankAccountNumber: bankAccountNumber.trim() }),
            payoutAccountIdentifier: selected.identifier,
            amount: value,
            currency: "KES",
          }),
          "Payout initiated."
        );
      }}
    >
      {submit.error && (
        <p role="alert" className="text-body text-psp-danger">
          {submit.error}
        </p>
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Pay from" name="payoutAccountIdentifier" errors={errors}>
          <SearchableSelect
            name="payoutAccountIdentifier"
            value={accountId}
            disabled={submit.busy}
            required
            onChange={(next) => {
              const chosen = accounts.find(
                (candidate) => String(candidate.payoutAccountId) === next
              );
              setAccountId(next ?? "");
              if (!chosen || !destinationsFor(chosen.providerCode).includes(type)) setType("MPESA");
            }}
            options={accounts.map((account) => ({
              value: account.payoutAccountId,
              label: `${account.name} · ${providerLabel(account.providerCode)} ${account.identifier}`,
            }))}
            emptyLabel={accounts.length === 0 ? "No payout account available" : "Choose an account"}
            label="Pay from"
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
        <Field label="Pay to" name="destinationType" errors={errors}>
          <SearchableSelect
            name="destinationType"
            value={type}
            disabled={submit.busy || !selected}
            required
            onChange={(next) => setType((next ?? "MPESA") as PlatformDestinationType)}
            options={DESTINATION_OPTIONS.filter((option) => allowed.includes(option.value))}
            emptyLabel={selected ? "Choose a payment type" : "Choose an account first"}
            label="Pay to"
          />
        </Field>
        {type === "MPESA" ? (
          <Field label="M-Pesa number" name="phoneNumber" errors={errors}>
            {input("phoneNumber", phoneNumber, setPhoneNumber, { placeholder: "254712345678" })}
          </Field>
        ) : type === "TILL" || type === "PAYBILL" ? (
          <>
            <Field
              label={type === "TILL" ? "Till number" : "Paybill number"}
              name="shortCode"
              errors={errors}
            >
              {input("shortCode", shortCode, setShortCode)}
            </Field>
            {type === "PAYBILL" && (
              <Field
                label="Account reference"
                name="accountReference"
                errors={errors}
                hint={`What the payee's paybill is paid into, at most ${MAX_ACCOUNT_REFERENCE} characters`}
              >
                {input("accountReference", accountReference, setAccountReference, {
                  maxLength: MAX_ACCOUNT_REFERENCE,
                })}
              </Field>
            )}
          </>
        ) : (
          <>
            {type === "BANK" && (
              <Field
                label="Bank code"
                name="bankCode"
                errors={errors}
                hint='Numeric, up to 4 digits. For I&M itself, choose "I&M account" instead.'
              >
                {input("bankCode", bankCode, setBankCode)}
              </Field>
            )}
            <Field label="Account number" name="bankAccountNumber" errors={errors}>
              {input("bankAccountNumber", bankAccountNumber, setBankAccountNumber, {
                maxLength: MAX_BANK_ACCOUNT_NUMBER,
              })}
            </Field>
          </>
        )}
        <Field label="Receiver name" name="recipientName" errors={errors}>
          {input("recipientName", recipientName, setRecipientName, {
            maxLength: MAX_BANK_ACCOUNT_NAME,
          })}
        </Field>
        <MoneyInput
          label="Amount"
          name="amount"
          currency="KES"
          value={value}
          onChange={setValue}
          errors={errors}
          hint={[
            type === "BANK" ? "PesaLink payments must stay under KES 1,000,000" : null,
            selectedService?.minAmount && selectedService?.maxAmount
              ? `Between ${formatMoney(selectedService.minAmount, "KES")} and ${formatMoney(selectedService.maxAmount, "KES")} for this service`
              : null,
          ]
            .filter(Boolean)
            .join(" ") || undefined}
          required
          disabled={submit.busy}
        />
        <Field
          label="Note"
          name="reference"
          errors={errors}
          className="sm:col-span-2"
          hint="What this payout is for"
        >
          <textarea
            name="reference"
            rows={2}
            maxLength={MAX_REFERENCE}
            value={reference}
            disabled={submit.busy}
            onChange={(event) => setReference(event.target.value)}
            className={cn(fieldClass, "resize-y font-normal")}
          />
        </Field>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose} disabled={submit.busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={!ready || submit.busy}>
          {submit.busy ? "Initiating…" : "Initiate payout"}
        </Button>
      </div>
    </form>
  );
}
