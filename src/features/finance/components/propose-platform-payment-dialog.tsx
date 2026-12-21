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
import { proposePlatformPaymentAction } from "../platform-payment-actions";
import { proposeWalletPaymentAction } from "../wallets/actions";
import {
  DESTINATION_TYPE_LABELS,
  MAX_ACCOUNT_REFERENCE,
  MAX_BANK_ACCOUNT_NAME,
  MAX_BANK_ACCOUNT_NUMBER,
  MAX_INVOICE_REFERENCE,
  MAX_NARRATION,
  MAX_PAYEE_NAME,
  PLATFORM_PROPOSED_MESSAGE,
  validateDestination,
  destinationsFor,
  providerLabel,
  type PlatformDestinationType,
  type PlatformFloat,
} from "../platform-payments";

const HINT =
  "Finance keeps no payee list: type who is being paid and where. Another person must approve before any money moves. Payments are never edited; to change one, reject it and propose again.";

/** A department wallet the payment is drawn from; absent for a platform payment. */
export type PaymentWallet = { walletId: string; currency: string; name: string };

const WALLET_HINT =
  "Finance keeps no payee list: type who is being paid and where. The payment is drawn from this wallet's budget once another person approves it; nothing moves before that. Payments are never edited; to change one, reject it and propose again.";

const DESTINATION_OPTIONS: { value: PlatformDestinationType; label: string }[] = (
  Object.keys(DESTINATION_TYPE_LABELS) as PlatformDestinationType[]
).map((value) => ({ value, label: DESTINATION_TYPE_LABELS[value] }));

/** "Propose platform payment" and its dialog; `floats` are the payout floats a payment can be drawn from. */
export function ProposePlatformPaymentButton({
  floats,
  disabledReason,
  availabilityMessageId,
  wallet,
}: {
  floats: PlatformFloat[];
  disabledReason?: string;
  availabilityMessageId?: string;
  /** Draws the payment from this wallet's budget instead of paying as the platform. */
  wallet?: PaymentWallet;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Button
        onClick={() => setOpen(true)}
        disabled={Boolean(disabledReason)}
        aria-describedby={availabilityMessageId}
      >
        {wallet ? "Pay from wallet" : "Initiate payment"}
      </Button>
      <ActionDialog
        open={open}
        busy={busy}
        onClose={() => setOpen(false)}
        title={wallet ? "Pay from wallet" : "Initiate payment"}
        summary={wallet ? wallet.name : undefined}
        description={wallet ? WALLET_HINT : HINT}
        size="wide"
      >
        {open && (
          <ProposePlatformPaymentForm
            floats={floats}
            wallet={wallet}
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
 * Mounted per open, so the fields start empty and a fresh `reference` is made. A retry of the same
 * dialog sends the same reference, so Finance can't propose the payment twice.
 */
function ProposePlatformPaymentForm({
  floats,
  wallet,
  onBusy,
  onClose,
}: {
  floats: PlatformFloat[];
  wallet?: PaymentWallet;
  onBusy: (busy: boolean) => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const [reference] = useState(() => randomId());
  const [payeeName, setPayeeName] = useState("");
  const [type, setType] = useState<PlatformDestinationType>("MPESA");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [bankCode, setBankCode] = useState("");
  const [bankAccountNumber, setBankAccountNumber] = useState("");
  const [bankAccountName, setBankAccountName] = useState("");
  const [shortCode, setShortCode] = useState("");
  const [accountReference, setAccountReference] = useState("");
  const [floatId, setFloatId] = useState(
    floats.length === 1 ? String(floats[0].payoutAccountId) : ""
  );
  const [value, setValue] = useState("");
  const [narration, setNarration] = useState("");
  const [invoiceReference, setInvoiceReference] = useState("");
  const selected = floats.find((candidate) => String(candidate.payoutAccountId) === floatId);
  const allowed = selected ? destinationsFor(selected.providerCode) : [];
  const submit = useActionSubmit((message) => {
    onClose();
    toast.success(message, {
      action: {
        label: wallet ? "Open wallet payments" : "Open platform payments",
        onClick: () =>
          router.push(
            wallet
              ? `/finance/wallets/${wallet.walletId}?tab=payments`
              : "/finance/platform-payments"
          ),
      },
    });
    router.refresh();
  });
  useEffect(() => {
    onBusy(submit.busy);
    return () => onBusy(false);
  }, [submit.busy, onBusy]);

  const payee = payeeName.trim();
  const note = narration.trim();
  const whole = parseWholeAmount(value, { min: BigInt(1) });
  const destination = validateDestination(
    type === "MPESA"
      ? { type, phoneNumber: phoneNumber.trim() }
      : type === "TILL"
        ? { type, shortCode: shortCode.trim() }
        : type === "PAYBILL"
          ? { type, shortCode: shortCode.trim(), accountReference }
          : type === "IM_ACCOUNT"
            ? { type, bankAccountNumber, bankAccountName }
            : { type, bankCode, bankAccountNumber, bankAccountName },
    whole
  );
  const ready =
    payee.length > 0 &&
    payee.length <= MAX_PAYEE_NAME &&
    destination.ok &&
    floatId !== "" &&
    selected !== undefined &&
    allowed.includes(type) &&
    whole !== null &&
    note.length > 0 &&
    note.length <= MAX_NARRATION;
  const destinationErrors = destination.ok ? {} : destination.fieldErrors;
  // Only surface a bank code the user has actually typed being wrong, and the PesaLink ceiling:
  // every other field's "Required" stays silent until submit, as elsewhere in this form.
  const errors = {
    ...(destinationErrors.bankCode && bankCode.trim()
      ? { bankCode: destinationErrors.bankCode }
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
        if (!ready || submit.busy) return;
        void submit.run(
          (wallet ? proposeWalletPaymentAction : proposePlatformPaymentAction)({
            ...(wallet ? { walletId: wallet.walletId } : {}),
            reference,
            payeeName: payee,
            destinationType: type,
            ...(type === "MPESA"
              ? { phoneNumber: phoneNumber.trim() }
              : type === "TILL"
                ? { shortCode: shortCode.trim() }
                : type === "PAYBILL"
                  ? { shortCode: shortCode.trim(), accountReference: accountReference.trim() }
                  : type === "IM_ACCOUNT"
                    ? {
                        bankAccountNumber: bankAccountNumber.trim(),
                        bankAccountName: bankAccountName.trim(),
                      }
                    : {
                        bankCode: bankCode.trim(),
                        bankAccountNumber: bankAccountNumber.trim(),
                        bankAccountName: bankAccountName.trim(),
                      }),
            payoutAccountId: Number(floatId),
            payoutAccountIdentifier: selected?.identifier ?? "",
            amount: value,
            currency: wallet?.currency ?? "KES",
            narration: note,
            ...(invoiceReference.trim() ? { invoiceReference: invoiceReference.trim() } : {}),
          }),
          PLATFORM_PROPOSED_MESSAGE
        );
      }}
    >
      {submit.error && (
        <p role="alert" className="text-body text-psp-danger">
          {submit.error}
        </p>
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Pay from" name="payoutAccountId" errors={errors}>
          <SearchableSelect
            name="payoutAccountId"
            value={floatId}
            disabled={submit.busy}
            required
            onChange={(next) => {
              const chosen = floats.find((candidate) => String(candidate.payoutAccountId) === next);
              setFloatId(next ?? "");
              if (!chosen || !destinationsFor(chosen.providerCode).includes(type)) setType("MPESA");
            }}
            options={floats.map((float) => ({
              value: float.payoutAccountId,
              label: `${float.name} · ${providerLabel(float.providerCode)} ${float.identifier} — ${formatMoney(float.balance, float.currency)}`,
            }))}
            emptyLabel={floats.length === 0 ? "No payout float available" : "Choose a float"}
            label="Pay from"
          />
        </Field>
        <Field label="Payee name" name="payeeName" errors={errors}>
          {input("payeeName", payeeName, setPayeeName, { maxLength: MAX_PAYEE_NAME })}
        </Field>
        <Field label="Pay to" name="destinationType" errors={errors}>
          <SearchableSelect
            name="destinationType"
            value={type}
            disabled={submit.busy || !selected}
            required
            onChange={(next) => setType((next ?? "MPESA") as PlatformDestinationType)}
            options={DESTINATION_OPTIONS.filter((option) => allowed.includes(option.value))}
            emptyLabel={selected ? "Choose a payment type" : "Choose a float first"}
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
                hint="What the payee's paybill is paid into, at most 40 characters"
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
            <Field label="Account name" name="bankAccountName" errors={errors}>
              {input("bankAccountName", bankAccountName, setBankAccountName, {
                maxLength: MAX_BANK_ACCOUNT_NAME,
              })}
            </Field>
          </>
        )}
        <MoneyInput
          label="Amount"
          name="amount"
          currency={wallet?.currency ?? "KES"}
          value={value}
          onChange={setValue}
          errors={errors}
          hint={type === "BANK" ? "PesaLink payments must stay under KES 1,000,000" : undefined}
          required
          disabled={submit.busy}
        />
        <Field
          label="Invoice reference"
          name="invoiceReference"
          errors={errors}
          required={false}
          hint="Shown to the bank or provider as the payment's narration"
        >
          {input("invoiceReference", invoiceReference, setInvoiceReference, {
            maxLength: MAX_INVOICE_REFERENCE,
          })}
        </Field>
        <Field label="Narration" name="narration" errors={errors} className="sm:col-span-2">
          <textarea
            name="narration"
            rows={2}
            maxLength={MAX_NARRATION}
            value={narration}
            disabled={submit.busy}
            onChange={(event) => setNarration(event.target.value)}
            placeholder="What this payment is for"
            className={cn(fieldClass, "resize-y font-normal")}
          />
        </Field>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose} disabled={submit.busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={!ready || submit.busy}>
          {submit.busy
            ? "Proposing…"
            : whole !== null && payee
              ? `Propose ${formatMoney(whole, wallet?.currency ?? "KES")} to ${payee}`
              : wallet
                ? "Propose wallet payment"
                : "Propose platform payment"}
        </Button>
      </div>
    </form>
  );
}
