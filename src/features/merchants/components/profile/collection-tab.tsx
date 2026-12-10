"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { CircleCheck, CircleDashed, Pencil, Plus } from "lucide-react";
import { ActionDialog } from "@/components/ui/action-dialog";
import { AlertBanner } from "@/components/ui/alert-banner";
import { Button } from "@/components/ui/button";
import { fieldProps } from "@/components/ui/field-error";
import { FormField } from "@/components/ui/form-field";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Money } from "@/components/ui/money";
import { MoneyInput } from "@/components/ui/money-input";
import { SectionTitle } from "@/components/ui/record-parts";
import { StatusBadge } from "@/components/ui/status-badge";
import { useActionSubmit } from "@/components/ui/use-action-submit";
import { useSubmissionKey } from "@/components/ui/use-submission-key";
import { statusLook } from "@/lib/status";
import type { MerchantProfile } from "../../model";
import { saveCollectionAction, savePaybillAction, saveServiceAction } from "../../setup-actions";
import {
  ACTIVE_LOOKS,
  type CollectionSetup,
  type FeeWindowView,
  type PaybillLinkView,
  type ServiceView,
} from "../../setup-model";
import {
  AddButton,
  AssignFeePlanDialog,
  CheckField,
  EndFeePlanDialog,
  FeeWindowList,
  IdentityStrip,
  SettingRow,
  SetupCard,
  WaitingForService,
  formValues,
  type Done,
} from "./setup-parts";

type Synced = Extract<CollectionSetup, { synced: true }>;

/**
 * Collection setup (spec ONB-07): the merchant code customers type, MCC and webhook; services with
 * their limits and fee plans; and the shared paybills customers pay through. Identity's fields
 * are read-only here. Fee plans need psp.fee.manage (the CBO).
 */
export function CollectionTab({
  profile,
  setup,
  canEdit,
  canManageFees,
  syncSlow,
  onDone,
}: {
  profile: MerchantProfile;
  setup: CollectionSetup | null;
  canEdit: boolean;
  canManageFees: boolean;
  syncSlow: boolean;
  onDone: Done;
}) {
  if (setup === null)
    return (
      <AlertBanner tone="warning">
        The collection setup could not be loaded. Refresh the page to try again.
      </AlertBanner>
    );
  return (
    <div className="flex flex-col gap-4">
      <SectionTitle>Collection</SectionTitle>
      {setup.synced ? (
        <CollectionSetupView
          profile={profile}
          setup={setup}
          canEdit={canEdit}
          canManageFees={canManageFees}
          onDone={onDone}
        />
      ) : (
        <WaitingForService profile={profile} feature="COLLECTION" syncSlow={syncSlow} />
      )}
    </div>
  );
}

function CollectionSetupView({
  profile,
  setup,
  canEdit,
  canManageFees,
  onDone,
}: {
  profile: MerchantProfile;
  setup: Synced;
  canEdit: boolean;
  canManageFees: boolean;
  onDone: Done;
}) {
  const [editing, setEditing] = useState(false);
  const [service, setService] = useState<ServiceView | "new" | null>(null);
  const [link, setLink] = useState<PaybillLinkView | "new" | null>(null);
  const [assigning, setAssigning] = useState<ServiceView | null>(null);
  const [ending, setEnding] = useState<{ window: FeeWindowView; serviceId: number } | null>(null);
  const close = (reset: () => void) => (message: string) => {
    reset();
    onDone(message);
  };
  const activeService = setup.services.some((row) => row.status === "ACTIVE");
  const activeLink = setup.paybills.some((row) => row.status === "ACTIVE");

  return (
    <>
      <IdentityStrip copy={setup} />
      <ReadinessList
        live={setup.live}
        steps={[
          ["Collection feature active", featureActive(profile, "COLLECTION")],
          ["Merchant active in identity", setup.identityStatus === "ACTIVE"],
          ["An active service", activeService],
          ["An active paybill link", activeLink],
        ]}
      />

      <SetupCard
        title="Merchant settings"
        description="Customers type the merchant code before their reference on a shared paybill, e.g. ACME#INV45."
        actions={
          canEdit ? (
            <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
              <Pencil aria-hidden="true" />
              Edit
            </Button>
          ) : undefined
        }
      >
        <dl className="grid gap-3 sm:grid-cols-3">
          <SettingRow label="Merchant code">
            {setup.merchantCode ? (
              <span className="font-mono">{setup.merchantCode}</span>
            ) : (
              <span className="text-psp-warning">Not set</span>
            )}
          </SettingRow>
          <SettingRow label="MCC">{setup.industryMcc ?? "Not set"}</SettingRow>
          <SettingRow label="Collection webhook">
            <span className="break-all">{setup.webhookUrl ?? "None"}</span>
          </SettingRow>
        </dl>
      </SetupCard>

      <SetupCard
        title={`Services (${setup.services.length})`}
        description="What customers pay for. One active default service; limits are whole amounts."
        actions={
          canEdit ? <AddButton onClick={() => setService("new")}>Add service</AddButton> : undefined
        }
      >
        {setup.services.length === 0 ? (
          <p className="text-body text-psp-muted">No services yet. Add one to start collecting.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {setup.services.map((row) => {
              const look = statusLook(ACTIVE_LOOKS, row.status);
              return (
                <li
                  key={row.id}
                  className="flex flex-col gap-2.5 rounded-[12px] border border-psp-line p-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-col gap-1">
                      <p className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-body font-semibold text-psp-ink">
                          {row.serviceCode}
                        </span>
                        <StatusBadge tone={look.tone}>{look.label}</StatusBadge>
                        {row.isDefault && <StatusBadge tone="info">Default</StatusBadge>}
                      </p>
                      <p className="text-note text-psp-body">
                        <Money amount={row.minAmount} currency={row.currency} /> to{" "}
                        <Money amount={row.maxAmount} currency={row.currency} />
                        {" · "}
                        {serviceFlags(row)}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {canManageFees && (
                        <Button size="sm" variant="outline" onClick={() => setAssigning(row)}>
                          <Plus aria-hidden="true" />
                          Fee plan
                        </Button>
                      )}
                      {canEdit && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setService(row)}
                          aria-label={`Edit ${row.serviceCode}`}
                        >
                          <Pencil aria-hidden="true" />
                          Edit
                        </Button>
                      )}
                    </div>
                  </div>
                  <FeeWindowList
                    windows={row.feePlans}
                    canManage={canManageFees}
                    onEnd={(window) => setEnding({ window, serviceId: row.id })}
                    empty="No fee plan: the CBO assigns one."
                  />
                </li>
              );
            })}
          </ul>
        )}
      </SetupCard>

      <SetupCard
        title={`Paybills (${setup.paybills.length})`}
        description="Shared paybills customers pay through, and how they may identify this merchant on each."
        actions={
          canEdit ? <AddButton onClick={() => setLink("new")}>Link paybill</AddButton> : undefined
        }
      >
        {setup.paybills.length === 0 ? (
          <p className="text-body text-psp-muted">No paybill linked yet.</p>
        ) : (
          <ul className="grid gap-2 md:grid-cols-2">
            {setup.paybills.map((row) => {
              const look = statusLook(ACTIVE_LOOKS, row.status);
              return (
                <li
                  key={row.id}
                  className="flex items-start justify-between gap-2 rounded-[12px] border border-psp-line p-3"
                >
                  <div className="flex min-w-0 flex-col gap-1 text-note text-psp-body">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-body font-semibold text-psp-ink">
                        {row.shortcode}
                      </span>
                      <StatusBadge tone={look.tone}>{look.label}</StatusBadge>
                    </p>
                    <p>
                      {row.name} · {row.provider}
                    </p>
                    <p>{methodsText(row, setup.merchantCode)}</p>
                  </div>
                  {canEdit && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setLink(row)}
                      aria-label={`Edit paybill ${row.shortcode}`}
                    >
                      <Pencil aria-hidden="true" />
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </SetupCard>

      <ActionDialog
        open={editing}
        onClose={() => setEditing(false)}
        title="Collection settings"
        description="The code is unique across merchants. Identity's fields can't be changed here."
      >
        {editing && (
          <CollectionSettingsForm
            merchantId={profile.id}
            setup={setup}
            onClose={() => setEditing(false)}
            onDone={close(() => setEditing(false))}
          />
        )}
      </ActionDialog>
      <ActionDialog
        open={service !== null}
        onClose={() => setService(null)}
        title={service === "new" ? "Add a service" : `Edit ${service?.serviceCode ?? "service"}`}
        description="Limits are whole amounts, from 1 up; the maximum is at least the minimum."
        size="wide"
      >
        {service !== null && (
          <ServiceForm
            merchantId={profile.id}
            service={service === "new" ? null : service}
            currencies={setup.options.currencies}
            onClose={() => setService(null)}
            onDone={close(() => setService(null))}
          />
        )}
      </ActionDialog>
      <ActionDialog
        open={link !== null}
        onClose={() => setLink(null)}
        title={link === "new" ? "Link a paybill" : `Paybill ${link?.shortcode ?? ""}`}
        description="Choose at least one way customers identify this merchant."
      >
        {link !== null && (
          <PaybillForm
            merchantId={profile.id}
            link={link === "new" ? null : link}
            setup={setup}
            onClose={() => setLink(null)}
            onDone={close(() => setLink(null))}
          />
        )}
      </ActionDialog>
      <AssignFeePlanDialog
        open={assigning !== null}
        onClose={() => setAssigning(null)}
        merchantId={profile.id}
        scope="COLLECTION"
        serviceId={assigning?.id}
        currency={assigning?.currency ?? "KES"}
        plans={setup.options.feePlans}
        subject={assigning?.serviceCode ?? ""}
        onDone={close(() => setAssigning(null))}
      />
      <EndFeePlanDialog
        window={ending?.window ?? null}
        onClose={() => setEnding(null)}
        merchantId={profile.id}
        scope="COLLECTION"
        serviceId={ending?.serviceId}
        onDone={close(() => setEnding(null))}
      />
    </>
  );
}

/** Whether the feature is switched on and not suspended (ONB-06). */
export const featureActive = (profile: MerchantProfile, feature: "COLLECTION" | "PAYOUT") =>
  profile.features.some((row) => row.feature === feature && row.status === "ACTIVE");

/**
 * The conditions that make the feature live, as the spec defines Live (ONB-01) and the BFF computes
 * it: each ticked or not. `live` is the BFF's answer, so the list explains it and never overrides it.
 */
export function ReadinessList({
  live,
  steps,
}: {
  live: boolean;
  steps: [label: string, done: boolean][];
}) {
  return (
    <div
      className={
        live
          ? "flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[12px] bg-psp-success-soft px-4 py-2.5 text-note text-psp-success"
          : "flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[12px] bg-psp-warning-soft px-4 py-2.5 text-note text-psp-ink-soft"
      }
    >
      <span className="font-semibold">{live ? "Live" : "Not live yet:"}</span>
      {steps.map(([label, done]) => (
        <span key={label} className="inline-flex items-center gap-1.5">
          {done ? (
            <CircleCheck size={14} aria-hidden="true" className="text-psp-success" />
          ) : (
            <CircleDashed size={14} aria-hidden="true" className="text-psp-warning" />
          )}
          {label}
          <span className="sr-only">{done ? "(done)" : "(to do)"}</span>
        </span>
      ))}
    </div>
  );
}

function serviceFlags(row: ServiceView): string {
  const flags = [
    row.notifyCustomer && "notifies customers",
    row.allowsReversal && "reversals",
    row.allowsPartialPayment && "partial payments",
    row.allowsOverpayment && "overpayments",
  ].filter(Boolean);
  return flags.length ? flags.join(", ") : "no extras";
}

function methodsText(row: PaybillLinkView, code: string | null): string {
  const ways = [
    row.acceptMerchantPrefix && `merchant prefix (${code ?? "code"}#reference)`,
    row.acceptGeneratedRef && "generated reference",
  ].filter(Boolean);
  return `Pays by ${ways.join(" or ")}`;
}

function CollectionSettingsForm({
  merchantId,
  setup,
  onClose,
  onDone,
}: {
  merchantId: number;
  setup: Synced;
  onClose: () => void;
  onDone: Done;
}) {
  const router = useRouter();
  const submission = useSubmissionKey();
  const submit = useActionSubmit(onDone, { onStale: router.refresh });
  const errors = submit.fieldErrors;
  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const values = formValues(event.currentTarget);
        void submit.run(
          saveCollectionAction({
            ...values,
            merchantId,
            updatedAt: setup.updatedAt,
            idempotencyKey: submission.keyFor(values),
          }),
          "Collection settings saved"
        );
      }}
    >
      {submit.error && (
        <p role="alert" className="text-body text-psp-danger">
          {submit.error}
        </p>
      )}
      <FormField
        label="Merchant code"
        name="merchantCode"
        errors={errors}
        required
        hint="3 to 8 capital letters and digits, starting with a letter"
      >
        <input
          {...fieldProps(errors, "merchantCode")}
          defaultValue={setup.merchantCode ?? ""}
          required
          maxLength={8}
          autoComplete="off"
          className={`${fieldProps(errors, "merchantCode").className} font-mono uppercase`}
        />
      </FormField>
      <FormField
        label="MCC"
        name="industryMcc"
        errors={errors}
        required
        hint="Four digits, e.g. 5411"
      >
        <input
          {...fieldProps(errors, "industryMcc")}
          defaultValue={setup.industryMcc ?? ""}
          required
          inputMode="numeric"
          maxLength={4}
        />
      </FormField>
      <FormField
        label="Collection webhook URL"
        name="webhookUrl"
        errors={errors}
        hint="https:// only"
      >
        <input
          {...fieldProps(errors, "webhookUrl")}
          type="url"
          defaultValue={setup.webhookUrl ?? ""}
          maxLength={500}
          placeholder="https://"
        />
      </FormField>
      <div>
        <Button type="button" variant="outline" onClick={onClose} disabled={submit.busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={submit.busy}>
          {submit.busy ? "Saving…" : "Save settings"}
        </Button>
      </div>
    </form>
  );
}

function ServiceForm({
  merchantId,
  service,
  currencies,
  onClose,
  onDone,
}: {
  merchantId: number;
  service: ServiceView | null;
  currencies: string[];
  onClose: () => void;
  onDone: Done;
}) {
  const router = useRouter();
  const submission = useSubmissionKey();
  const submit = useActionSubmit(onDone, { onStale: router.refresh });
  const errors = submit.fieldErrors;
  const [currency, setCurrency] = useState(service?.currency ?? currencies[0] ?? "KES");
  const [min, setMin] = useState(service?.minAmount ?? "10");
  const [max, setMax] = useState(service?.maxAmount ?? "250000");
  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        const values = formValues(event.currentTarget);
        const body = {
          merchantId,
          serviceId: service?.id,
          serviceCode: values.serviceCode,
          currency,
          isDefault: values.isDefault === "on",
          notifyCustomer: values.notifyCustomer === "on",
          allowsReversal: values.allowsReversal === "on",
          allowsPartialPayment: values.allowsPartialPayment === "on",
          allowsOverpayment: values.allowsOverpayment === "on",
          minAmount: min,
          maxAmount: max,
          status: service ? values.status : undefined,
          updatedAt: service?.updatedAt,
        };
        void submit.run(
          saveServiceAction({ ...body, idempotencyKey: submission.keyFor(body) }),
          service ? `Service ${service.serviceCode} saved` : "Service added"
        );
      }}
    >
      {submit.error && (
        <p role="alert" className="text-body text-psp-danger sm:col-span-2">
          {submit.error}
        </p>
      )}
      {service ? (
        <FormField label="Service code" name="serviceCode" errors={errors} hint="Can't be changed">
          <input
            {...fieldProps(errors, "serviceCode")}
            value={service.serviceCode}
            readOnly
            className={`${fieldProps(errors, "serviceCode").className} font-mono`}
          />
        </FormField>
      ) : (
        <FormField
          label="Service code"
          name="serviceCode"
          errors={errors}
          required
          hint="Capitals, digits and underscores, e.g. ACME_SHOP"
        >
          <input
            {...fieldProps(errors, "serviceCode")}
            required
            maxLength={40}
            autoComplete="off"
            className={`${fieldProps(errors, "serviceCode").className} font-mono uppercase`}
          />
        </FormField>
      )}
      <FormField label="Currency" name="currency" errors={errors} required>
        <SearchableSelect
          name="currency"
          value={currency}
          onChange={(next) => setCurrency(next ?? "")}
          options={currencies.map((code) => ({ value: code, label: code }))}
          emptyLabel="Choose a currency"
          label="Currency"
          required
        />
      </FormField>
      <MoneyInput
        label="Minimum amount"
        name="minAmount"
        currency={currency}
        value={min}
        onChange={setMin}
        errors={errors}
        required
      />
      <MoneyInput
        label="Maximum amount"
        name="maxAmount"
        currency={currency}
        value={max}
        onChange={setMax}
        errors={errors}
        required
      />
      <CheckField
        name="isDefault"
        label="Default service"
        hint="Used when the customer doesn't name one"
        defaultChecked={service?.isDefault ?? false}
        errors={errors}
      />
      <CheckField
        name="notifyCustomer"
        label="Notify customers"
        hint="Send the customer a receipt message"
        defaultChecked={service?.notifyCustomer ?? true}
      />
      <CheckField
        name="allowsReversal"
        label="Allow reversals"
        defaultChecked={service?.allowsReversal ?? false}
      />
      <CheckField
        name="allowsPartialPayment"
        label="Allow partial payments"
        defaultChecked={service?.allowsPartialPayment ?? false}
      />
      <CheckField
        name="allowsOverpayment"
        label="Allow overpayments"
        defaultChecked={service?.allowsOverpayment ?? false}
      />
      {service && (
        <FormField label="Status" name="status" errors={errors}>
          <SearchableSelect
            name="status"
            defaultValue={service.status}
            options={[
              { value: "ACTIVE", label: "Active" },
              { value: "DISABLED", label: "Disabled" },
            ]}
            emptyLabel="Choose a status"
            label="Status"
            required
          />
        </FormField>
      )}
      <div>
        <Button type="button" variant="outline" onClick={onClose} disabled={submit.busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={submit.busy}>
          {submit.busy ? "Saving…" : service ? "Save service" : "Add service"}
        </Button>
      </div>
    </form>
  );
}

function PaybillForm({
  merchantId,
  link,
  setup,
  onClose,
  onDone,
}: {
  merchantId: number;
  link: PaybillLinkView | null;
  setup: Synced;
  onClose: () => void;
  onDone: Done;
}) {
  const router = useRouter();
  const submission = useSubmissionKey();
  const submit = useActionSubmit(onDone, { onStale: router.refresh });
  const errors = submit.fieldErrors;
  const linked = new Set(setup.paybills.map((row) => row.collectionAccountId));
  const available = setup.options.paybills.filter((account) => !linked.has(account.id));
  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const values = formValues(event.currentTarget);
        const body = {
          merchantId,
          linkId: link?.id,
          collectionAccountId: link ? undefined : values.collectionAccountId,
          acceptMerchantPrefix: values.acceptMerchantPrefix === "on",
          acceptGeneratedRef: values.acceptGeneratedRef === "on",
          status: link ? values.status : undefined,
          updatedAt: link?.updatedAt,
        };
        void submit.run(
          savePaybillAction({ ...body, idempotencyKey: submission.keyFor(body) }),
          link ? "Paybill link saved" : "Paybill linked"
        );
      }}
    >
      {submit.error && (
        <p role="alert" className="text-body text-psp-danger">
          {submit.error}
        </p>
      )}
      {!link && (
        <FormField label="Paybill" name="collectionAccountId" errors={errors} required>
          <SearchableSelect
            name="collectionAccountId"
            defaultValue={null}
            options={available.map((account) => ({
              value: account.id,
              label: `${account.shortcode} · ${account.name} (${account.provider})`,
            }))}
            emptyLabel={available.length ? "Choose a paybill" : "Every active paybill is linked"}
            label="Paybill"
            required
          />
        </FormField>
      )}
      <fieldset className="flex flex-col gap-1">
        <legend className="text-note font-medium text-psp-ink-soft">How customers pay</legend>
        <CheckField
          name="acceptMerchantPrefix"
          label="Merchant prefix"
          hint={
            setup.merchantCode
              ? `The customer types ${setup.merchantCode}#their-reference`
              : "Set the merchant code first"
          }
          defaultChecked={link?.acceptMerchantPrefix ?? Boolean(setup.merchantCode)}
          errors={errors}
        />
        <CheckField
          name="acceptGeneratedRef"
          label="Generated reference"
          hint="A reference the merchant issues per payment request"
          defaultChecked={link?.acceptGeneratedRef ?? true}
        />
      </fieldset>
      {link && (
        <FormField label="Status" name="status" errors={errors}>
          <SearchableSelect
            name="status"
            defaultValue={link.status}
            options={[
              { value: "ACTIVE", label: "Active" },
              { value: "DISABLED", label: "Disabled" },
            ]}
            emptyLabel="Choose a status"
            label="Status"
            required
          />
        </FormField>
      )}
      <div>
        <Button type="button" variant="outline" onClick={onClose} disabled={submit.busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={submit.busy || (!link && !available.length)}>
          {submit.busy ? "Saving…" : link ? "Save link" : "Link paybill"}
        </Button>
      </div>
    </form>
  );
}
