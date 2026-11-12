"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { ActionDialog } from "@/components/ui/action-dialog";
import { Button } from "@/components/ui/button";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { fieldProps } from "@/components/ui/field-error";
import { FormField } from "@/components/ui/form-field";
import { FieldGrid, SectionTitle } from "@/components/ui/record-parts";
import { useActionSubmit } from "@/components/ui/use-action-submit";
import { useSubmissionKey } from "@/components/ui/use-submission-key";
import {
  addPersonAction,
  removePersonAction,
  saveAddressAction,
  updateMerchantAction,
} from "../../actions";
import {
  optionName,
  type MerchantOptions,
  type MerchantProfile,
  type Option,
  type PersonView,
} from "../../model";

type Done = (message: string) => void;

function OptionSelect({
  name,
  errors,
  options,
  defaultValue,
}: {
  name: string;
  errors: Record<string, string>;
  options: readonly Option[];
  defaultValue?: string;
}) {
  return (
    <select {...fieldProps(errors, name)} defaultValue={defaultValue}>
      {options.map((option) => (
        <option key={option.code} value={option.code}>
          {option.name}
        </option>
      ))}
    </select>
  );
}

const formValues = (form: HTMLFormElement) =>
  Object.fromEntries(new FormData(form)) as Record<string, string>;

export function OverviewTab({
  profile,
  options,
  canEdit,
  onDone,
}: {
  profile: MerchantProfile;
  options: MerchantOptions;
  canEdit: boolean;
  onDone: Done;
}) {
  const [editing, setEditing] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      <SectionTitle
        note={
          canEdit ? (
            <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
              <Pencil aria-hidden="true" />
              Edit details
            </Button>
          ) : undefined
        }
      >
        Organisation
      </SectionTitle>
      <FieldGrid
        fields={[
          ["Legal name", profile.legalName],
          ["Trading name", profile.tradingName],
          ["Organisation type", optionName(options.organisationTypes, profile.organisationType)],
          ["Country", optionName(options.countries, profile.countryCode)],
          ["Registration number", profile.registrationNumber ?? "—"],
          ["Tax number (KRA PIN)", profile.taxNumber ?? "—"],
          ["Email", profile.email ?? "—"],
          ["Phone", profile.phone ? `+${profile.phone}` : "—"],
          ["Website", profile.website ?? "—"],
          ["Merchant code", profile.merchantCode ?? "Set in collection setup"],
          ["Organisation status", profile.status],
          ["Status note", profile.statusDescription ?? "—"],
        ]}
      />
      <ActionDialog
        open={editing}
        onClose={() => setEditing(false)}
        title={`Edit ${profile.tradingName}`}
        description="Changes apply to every service once identity publishes them."
        size="wide"
      >
        {editing && (
          <EditMerchantForm
            profile={profile}
            options={options}
            onClose={() => setEditing(false)}
            onDone={(message) => {
              setEditing(false);
              onDone(message);
            }}
          />
        )}
      </ActionDialog>
    </div>
  );
}

function EditMerchantForm({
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
  const router = useRouter();
  const submission = useSubmissionKey();
  const submit = useActionSubmit(onDone, { onStale: router.refresh });
  const errors = submit.fieldErrors;
  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        const values = formValues(event.currentTarget);
        void submit.run(
          updateMerchantAction({
            ...values,
            merchantId: profile.id,
            updatedAt: profile.updatedAt,
            idempotencyKey: submission.keyFor(values),
          }),
          "Merchant details saved"
        );
      }}
    >
      {submit.error && (
        <p role="alert" className="text-[13.5px] text-psp-danger sm:col-span-2">
          {submit.error}
        </p>
      )}
      <FormField label="Legal name" name="legal_name" errors={errors} required>
        <input
          {...fieldProps(errors, "legal_name")}
          defaultValue={profile.legalName}
          required
          maxLength={150}
        />
      </FormField>
      <FormField label="Trading name" name="trading_name" errors={errors} required>
        <input
          {...fieldProps(errors, "trading_name")}
          defaultValue={profile.tradingName}
          required
          maxLength={150}
        />
      </FormField>
      <FormField label="Organisation type" name="organisation_type" errors={errors} required>
        <OptionSelect
          name="organisation_type"
          errors={errors}
          options={options.organisationTypes}
          defaultValue={profile.organisationType}
        />
      </FormField>
      <FormField label="Country" name="country_code" errors={errors} required>
        <OptionSelect
          name="country_code"
          errors={errors}
          options={options.countries}
          defaultValue={profile.countryCode}
        />
      </FormField>
      <FormField label="Registration number" name="registration_number" errors={errors} required>
        <input
          {...fieldProps(errors, "registration_number")}
          defaultValue={profile.registrationNumber ?? ""}
          required
          maxLength={40}
        />
      </FormField>
      <FormField label="Tax number (KRA PIN)" name="tax_number" errors={errors}>
        <input
          {...fieldProps(errors, "tax_number")}
          defaultValue={profile.taxNumber ?? ""}
          maxLength={20}
        />
      </FormField>
      <FormField label="Email" name="email" errors={errors}>
        <input
          {...fieldProps(errors, "email")}
          type="email"
          defaultValue={profile.email ?? ""}
          maxLength={254}
        />
      </FormField>
      <FormField label="Phone" name="phone_number" errors={errors}>
        <input
          {...fieldProps(errors, "phone_number")}
          type="tel"
          defaultValue={profile.phone ? `+${profile.phone}` : ""}
          maxLength={20}
        />
      </FormField>
      <FormField label="Website" name="website" errors={errors} className="sm:col-span-2">
        <input
          {...fieldProps(errors, "website")}
          type="url"
          defaultValue={profile.website ?? ""}
          maxLength={255}
        />
      </FormField>
      <div>
        <Button type="button" variant="outline" onClick={onClose} disabled={submit.busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={submit.busy}>
          {submit.busy ? "Saving…" : "Save details"}
        </Button>
      </div>
    </form>
  );
}

export function AddressesTab({
  profile,
  options,
  canEdit,
  onDone,
}: {
  profile: MerchantProfile;
  options: MerchantOptions;
  canEdit: boolean;
  onDone: Done;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const address = profile.addresses.find((row) => row.addressType === editing);
  const missing = options.addressTypes.filter(
    (type) => !profile.addresses.some((row) => row.addressType === type.code)
  );
  return (
    <div className="flex flex-col gap-3">
      <SectionTitle
        note={
          canEdit && missing.length ? (
            <Button variant="outline" size="sm" onClick={() => setEditing(missing[0].code)}>
              <Plus aria-hidden="true" />
              Add address
            </Button>
          ) : undefined
        }
      >
        Addresses
      </SectionTitle>
      {profile.addresses.length === 0 && (
        <p className="text-sm text-psp-muted">No addresses yet.</p>
      )}
      <ul className="grid gap-3 md:grid-cols-2">
        {profile.addresses.map((row) => (
          <li
            key={row.addressType}
            className="flex items-start justify-between gap-3 rounded-[14px] border border-psp-line bg-white p-4"
          >
            <div className="text-[14px] text-psp-body">
              <p className="font-semibold text-psp-ink">
                {optionName(options.addressTypes, row.addressType)}
              </p>
              <p>{row.addressLine1}</p>
              {row.addressLine2 && <p>{row.addressLine2}</p>}
              <p>{[row.city, row.region, row.postalCode].filter(Boolean).join(", ")}</p>
              <p>{optionName(options.countries, row.countryCode)}</p>
            </div>
            {canEdit && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setEditing(row.addressType)}
                aria-label={`Edit ${optionName(options.addressTypes, row.addressType)}`}
              >
                <Pencil aria-hidden="true" />
              </Button>
            )}
          </li>
        ))}
      </ul>
      <ActionDialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={address ? "Edit address" : "Add address"}
        description="One address of each type; saving a type replaces it."
      >
        {editing && (
          <AddressForm
            merchantId={profile.id}
            options={options}
            type={editing}
            types={address ? options.addressTypes.filter((type) => type.code === editing) : missing}
            initial={address}
            onClose={() => setEditing(null)}
            onDone={(message) => {
              setEditing(null);
              onDone(message);
            }}
          />
        )}
      </ActionDialog>
    </div>
  );
}

function AddressForm({
  merchantId,
  options,
  type,
  types,
  initial,
  onClose,
  onDone,
}: {
  merchantId: number;
  options: MerchantOptions;
  type: string;
  types: readonly Option[];
  initial?: MerchantProfile["addresses"][number];
  onClose: () => void;
  onDone: Done;
}) {
  const submission = useSubmissionKey();
  const submit = useActionSubmit(onDone);
  const errors = submit.fieldErrors;
  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        const values = formValues(event.currentTarget);
        void submit.run(
          saveAddressAction({ ...values, merchantId, idempotencyKey: submission.keyFor(values) }),
          "Address saved"
        );
      }}
    >
      {submit.error && (
        <p role="alert" className="text-[13.5px] text-psp-danger sm:col-span-2">
          {submit.error}
        </p>
      )}
      <FormField label="Type" name="address_type" errors={errors} required>
        <OptionSelect name="address_type" errors={errors} options={types} defaultValue={type} />
      </FormField>
      <FormField label="Country" name="country_code" errors={errors} required>
        <OptionSelect
          name="country_code"
          errors={errors}
          options={options.countries}
          defaultValue={initial?.countryCode ?? "KE"}
        />
      </FormField>
      <FormField
        label="Address line 1"
        name="address_line1"
        errors={errors}
        required
        className="sm:col-span-2"
      >
        <input
          {...fieldProps(errors, "address_line1")}
          defaultValue={initial?.addressLine1}
          required
          maxLength={150}
        />
      </FormField>
      <FormField
        label="Address line 2"
        name="address_line2"
        errors={errors}
        className="sm:col-span-2"
      >
        <input
          {...fieldProps(errors, "address_line2")}
          defaultValue={initial?.addressLine2 ?? ""}
          maxLength={150}
        />
      </FormField>
      <FormField label="City" name="city" errors={errors} required>
        <input
          {...fieldProps(errors, "city")}
          defaultValue={initial?.city}
          required
          maxLength={80}
        />
      </FormField>
      <FormField label="Region" name="region" errors={errors}>
        <input
          {...fieldProps(errors, "region")}
          defaultValue={initial?.region ?? ""}
          maxLength={80}
        />
      </FormField>
      <FormField label="Postal code" name="postal_code" errors={errors}>
        <input
          {...fieldProps(errors, "postal_code")}
          defaultValue={initial?.postalCode ?? ""}
          maxLength={20}
        />
      </FormField>
      <div>
        <Button type="button" variant="outline" onClick={onClose} disabled={submit.busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={submit.busy}>
          {submit.busy ? "Saving…" : "Save address"}
        </Button>
      </div>
    </form>
  );
}

export function PeopleTab({
  profile,
  options,
  canEdit,
  onDone,
}: {
  profile: MerchantProfile;
  options: MerchantOptions;
  canEdit: boolean;
  onDone: Done;
}) {
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<PersonView | null>(null);
  return (
    <div className="flex flex-col gap-3">
      <SectionTitle
        note={
          canEdit ? (
            <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
              <Plus aria-hidden="true" />
              Add person
            </Button>
          ) : undefined
        }
      >
        People
      </SectionTitle>
      <ul className="grid gap-3 md:grid-cols-2">
        {profile.people.map((person) => (
          <li
            key={person.linkId}
            className="flex items-start justify-between gap-3 rounded-[14px] border border-psp-line bg-white p-4"
          >
            <div className="flex min-w-0 flex-col gap-0.5 text-[13.5px] text-psp-body">
              <p className="text-[15px] font-semibold text-psp-ink">{person.name}</p>
              <p className="font-semibold text-psp-ink-soft">
                {optionName(options.relationships, person.relationship)}
                {person.positionTitle ? ` · ${person.positionTitle}` : ""}
              </p>
              <p>
                {person.idType
                  ? `${optionName(options.idTypes, person.idType)} ${person.idNumber ?? ""}`
                  : "No ID recorded"}
              </p>
              <p>
                {[person.phone ? `+${person.phone}` : null, person.email]
                  .filter(Boolean)
                  .join(" · ") || "No contacts"}
              </p>
            </div>
            {canEdit && profile.people.length > 1 && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setRemoving(person)}
                aria-label={`Remove ${person.name}`}
              >
                <Trash2 aria-hidden="true" />
              </Button>
            )}
          </li>
        ))}
      </ul>
      <ActionDialog
        open={adding}
        onClose={() => setAdding(false)}
        title="Add a person"
        description="Someone already known by ID document, phone or email is linked, not duplicated."
        size="wide"
      >
        {adding && (
          <PersonForm
            merchantId={profile.id}
            options={options}
            onClose={() => setAdding(false)}
            onDone={(message) => {
              setAdding(false);
              onDone(message);
            }}
          />
        )}
      </ActionDialog>
      <ConfirmActionDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        title={`Remove ${removing?.name ?? ""}?`}
        effect={`${removing?.name ?? "This person"} is no longer linked to ${profile.tradingName} as ${removing ? optionName(options.relationships, removing.relationship).toLowerCase() : ""}. Their record and other merchants are unaffected.`}
        confirmLabel="Remove person"
        successMessage="Person removed"
        tone="danger"
        onConfirm={({ idempotencyKey }) =>
          removePersonAction({ merchantId: profile.id, linkId: removing?.linkId, idempotencyKey })
        }
        onDone={(message) => {
          setRemoving(null);
          onDone(message);
        }}
      />
    </div>
  );
}

function PersonForm({
  merchantId,
  options,
  onClose,
  onDone,
}: {
  merchantId: number;
  options: MerchantOptions;
  onClose: () => void;
  onDone: Done;
}) {
  const submission = useSubmissionKey();
  const submit = useActionSubmit(onDone);
  const errors = submit.fieldErrors;
  return (
    <form
      className="grid gap-4 sm:grid-cols-3"
      onSubmit={(event) => {
        event.preventDefault();
        const values = formValues(event.currentTarget);
        void submit.run(
          addPersonAction({ ...values, merchantId, idempotencyKey: submission.keyFor(values) }),
          "Person added"
        );
      }}
    >
      {submit.error && (
        <p role="alert" className="text-[13.5px] text-psp-danger sm:col-span-3">
          {submit.error}
        </p>
      )}
      <FormField label="Role" name="relationship" errors={errors} required>
        <OptionSelect name="relationship" errors={errors} options={options.relationships} />
      </FormField>
      <FormField label="First name" name="first_name" errors={errors} required>
        <input {...fieldProps(errors, "first_name")} required maxLength={80} />
      </FormField>
      <FormField label="Last name" name="last_name" errors={errors} required>
        <input {...fieldProps(errors, "last_name")} required maxLength={80} />
      </FormField>
      <FormField label="Middle name" name="middle_name" errors={errors}>
        <input {...fieldProps(errors, "middle_name")} maxLength={80} />
      </FormField>
      <FormField label="ID type" name="id_type" errors={errors}>
        <OptionSelect name="id_type" errors={errors} options={options.idTypes} />
      </FormField>
      <FormField label="ID number" name="id_number" errors={errors}>
        <input {...fieldProps(errors, "id_number")} maxLength={40} autoComplete="off" />
      </FormField>
      <FormField label="Position" name="position_title" errors={errors}>
        <input {...fieldProps(errors, "position_title")} maxLength={80} />
      </FormField>
      <FormField label="Phone" name="phone_number" errors={errors}>
        <input {...fieldProps(errors, "phone_number")} type="tel" maxLength={20} />
      </FormField>
      <FormField label="Email" name="email" errors={errors}>
        <input {...fieldProps(errors, "email")} type="email" maxLength={254} />
      </FormField>
      <div>
        <Button type="button" variant="outline" onClick={onClose} disabled={submit.busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={submit.busy}>
          {submit.busy ? "Adding…" : "Add person"}
        </Button>
      </div>
    </form>
  );
}
