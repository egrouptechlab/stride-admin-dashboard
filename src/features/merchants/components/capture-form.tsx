"use client";
import { cloneElement, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { fieldClass } from "@/components/ui/form-styles";
import { useSubmissionKey } from "@/components/ui/use-submission-key";
import { cn } from "@/lib/utils";
import { captureMerchantAction } from "../actions";
import type { MerchantOptions, Option } from "../model";
import { capturedProfileHref } from "../landing";

type Values = Record<string, string>;
const emptyAddress = (type: string): Values => ({
  address_type: type,
  address_line1: "",
  address_line2: "",
  city: "",
  region: "",
  postal_code: "",
  country_code: "KE",
});
const emptyPerson = (): Values => ({
  relationship: "DIRECTOR",
  position_title: "",
  first_name: "",
  middle_name: "",
  last_name: "",
  id_type: "NATIONAL_ID",
  id_number: "",
  phone_number: "",
  email: "",
});

/**
 * Captures a merchant (spec ONB-03): the organisation, one address of each type at most, and its
 * people. Identity keeps registrations unique per country, so a duplicate opens the merchant that
 * exists; a person already known by ID, phone or email is reused, never duplicated.
 */
export function CaptureForm({ options }: { options: MerchantOptions }) {
  const router = useRouter();
  const submission = useSubmissionKey();
  const [organisation, setOrganisation] = useState<Values>({
    legal_name: "",
    trading_name: "",
    organisation_type: "PRIVATE_COMPANY",
    registration_number: "",
    tax_number: "",
    email: "",
    phone_number: "",
    website: "",
    country_code: "KE",
  });
  const [addresses, setAddresses] = useState<Values[]>([emptyAddress("REGISTERED")]);
  const [people, setPeople] = useState<Values[]>([emptyPerson()]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [existing, setExisting] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const usedTypes = new Set(addresses.map((address) => address.address_type));
  const nextType = options.addressTypes.find((type) => !usedTypes.has(type.code));

  async function submit() {
    setBusy(true);
    setMessage("");
    setErrors({});
    setExisting(null);
    const body = { ...organisation, addresses, people };
    try {
      const result = await captureMerchantAction({
        ...body,
        idempotencyKey: submission.keyFor(body),
      });
      if (result.success && result.data) {
        router.push(capturedProfileHref(result.data.id));
        return;
      }
      setMessage(result.message);
      setErrors(result.fieldErrors ?? {});
      if (result.resultCode === 422 && result.data) setExisting(result.data.id);
    } catch {
      setMessage("Could not capture the merchant. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="flex flex-col gap-5"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) void submit();
      }}
    >
      {message && (
        <div
          role="alert"
          className="rounded-[12px] border border-psp-danger-line bg-psp-danger-soft px-4 py-3 text-[14px] text-psp-danger"
        >
          {message}
          {existing && (
            <>
              {" "}
              <Link href={`/onboarding/merchants/${existing}`} className="font-semibold underline">
                Open the existing merchant
              </Link>
            </>
          )}
        </div>
      )}

      <Section
        title="Organisation"
        note="As registered. Names, contacts and country are owned by identity."
      >
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Legal name" name="legal_name" errors={errors} required>
            <input
              value={organisation.legal_name}
              onChange={set(setOrganisation, "legal_name")}
              maxLength={150}
            />
          </Field>
          <Field label="Trading name" name="trading_name" errors={errors} required>
            <input
              value={organisation.trading_name}
              onChange={set(setOrganisation, "trading_name")}
              maxLength={150}
            />
          </Field>
          <Field label="Organisation type" name="organisation_type" errors={errors} required>
            <Select
              value={organisation.organisation_type}
              onChange={set(setOrganisation, "organisation_type")}
              options={options.organisationTypes}
            />
          </Field>
          <Field label="Country" name="country_code" errors={errors} required>
            <Select
              value={organisation.country_code}
              onChange={set(setOrganisation, "country_code")}
              options={options.countries}
            />
          </Field>
          <Field
            label="Registration number"
            name="registration_number"
            errors={errors}
            required
            hint="Unique per country."
          >
            <input
              value={organisation.registration_number}
              onChange={set(setOrganisation, "registration_number")}
              maxLength={40}
              autoComplete="off"
            />
          </Field>
          <Field label="Tax number (KRA PIN)" name="tax_number" errors={errors}>
            <input
              value={organisation.tax_number}
              onChange={set(setOrganisation, "tax_number")}
              maxLength={20}
              autoComplete="off"
            />
          </Field>
          <Field label="Email" name="email" errors={errors}>
            <input
              type="email"
              value={organisation.email}
              onChange={set(setOrganisation, "email")}
              maxLength={254}
            />
          </Field>
          <Field
            label="Phone"
            name="phone_number"
            errors={errors}
            hint="Kenyan numbers as 07…; others with their country code."
          >
            <input
              type="tel"
              value={organisation.phone_number}
              onChange={set(setOrganisation, "phone_number")}
              maxLength={20}
            />
          </Field>
          <Field label="Website" name="website" errors={errors} className="md:col-span-2">
            <input
              type="url"
              value={organisation.website}
              onChange={set(setOrganisation, "website")}
              maxLength={255}
              placeholder="https://"
            />
          </Field>
        </div>
      </Section>

      <Section
        title="Addresses"
        note="One of each type at most."
        error={errors.addresses}
        action={
          nextType && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setAddresses((rows) => [...rows, emptyAddress(nextType.code)])}
            >
              <Plus aria-hidden="true" />
              Add {nextType.name.toLowerCase()}
            </Button>
          )
        }
      >
        {addresses.map((address, index) => (
          <Row
            key={index}
            title={
              options.addressTypes.find((type) => type.code === address.address_type)?.name ??
              address.address_type
            }
            onRemove={
              addresses.length > 1
                ? () => setAddresses((rows) => rows.filter((_, at) => at !== index))
                : undefined
            }
          >
            <div className="grid gap-4 md:grid-cols-3">
              <Field
                label="Address line 1"
                name={`addresses.${index}.address_line1`}
                errors={errors}
                required
                className="md:col-span-2"
              >
                <input
                  value={address.address_line1}
                  onChange={setRow(setAddresses, index, "address_line1")}
                  maxLength={150}
                />
              </Field>
              <Field label="City" name={`addresses.${index}.city`} errors={errors} required>
                <input
                  value={address.city}
                  onChange={setRow(setAddresses, index, "city")}
                  maxLength={80}
                />
              </Field>
              <Field
                label="Address line 2"
                name={`addresses.${index}.address_line2`}
                errors={errors}
                className="md:col-span-2"
              >
                <input
                  value={address.address_line2}
                  onChange={setRow(setAddresses, index, "address_line2")}
                  maxLength={150}
                />
              </Field>
              <Field label="Postal code" name={`addresses.${index}.postal_code`} errors={errors}>
                <input
                  value={address.postal_code}
                  onChange={setRow(setAddresses, index, "postal_code")}
                  maxLength={20}
                />
              </Field>
            </div>
          </Row>
        ))}
      </Section>

      <Section
        title="People"
        note="Directors, beneficial owners, signatories and contacts. Someone already known by ID, phone or email is reused."
        error={errors.people}
        action={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setPeople((rows) => [...rows, emptyPerson()])}
          >
            <Plus aria-hidden="true" />
            Add person
          </Button>
        }
      >
        {people.map((person, index) => (
          <Row
            key={index}
            title={
              [person.first_name, person.last_name].filter(Boolean).join(" ") ||
              `Person ${index + 1}`
            }
            onRemove={
              people.length > 1
                ? () => setPeople((rows) => rows.filter((_, at) => at !== index))
                : undefined
            }
          >
            <div className="grid gap-4 md:grid-cols-3">
              <Field label="Role" name={`people.${index}.relationship`} errors={errors} required>
                <Select
                  value={person.relationship}
                  onChange={setRow(setPeople, index, "relationship")}
                  options={options.relationships}
                />
              </Field>
              <Field
                label="First name"
                name={`people.${index}.first_name`}
                errors={errors}
                required
              >
                <input
                  value={person.first_name}
                  onChange={setRow(setPeople, index, "first_name")}
                  maxLength={80}
                />
              </Field>
              <Field label="Last name" name={`people.${index}.last_name`} errors={errors} required>
                <input
                  value={person.last_name}
                  onChange={setRow(setPeople, index, "last_name")}
                  maxLength={80}
                />
              </Field>
              <Field label="ID type" name={`people.${index}.id_type`} errors={errors}>
                <Select
                  value={person.id_type}
                  onChange={setRow(setPeople, index, "id_type")}
                  options={options.idTypes}
                />
              </Field>
              <Field label="ID number" name={`people.${index}.id_number`} errors={errors}>
                <input
                  value={person.id_number}
                  onChange={setRow(setPeople, index, "id_number")}
                  maxLength={40}
                  autoComplete="off"
                />
              </Field>
              <Field label="Position" name={`people.${index}.position_title`} errors={errors}>
                <input
                  value={person.position_title}
                  onChange={setRow(setPeople, index, "position_title")}
                  maxLength={80}
                />
              </Field>
              <Field label="Phone" name={`people.${index}.phone_number`} errors={errors}>
                <input
                  type="tel"
                  value={person.phone_number}
                  onChange={setRow(setPeople, index, "phone_number")}
                  maxLength={20}
                />
              </Field>
              <Field
                label="Email"
                name={`people.${index}.email`}
                errors={errors}
                className="md:col-span-2"
              >
                <input
                  type="email"
                  value={person.email}
                  onChange={setRow(setPeople, index, "email")}
                  maxLength={254}
                />
              </Field>
            </div>
          </Row>
        ))}
      </Section>

      <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-3">
        <p className="mr-auto text-[13.5px] text-psp-body">
          Documents come next: once the merchant is captured, you upload their KYB documents on
          their profile.
        </p>
        <Link href="/onboarding" className={buttonVariants({ variant: "outline" })}>
          Cancel
        </Link>
        <Button type="submit" disabled={busy}>
          {busy ? "Capturing…" : "Capture merchant"}
        </Button>
      </div>
    </form>
  );
}

type Setter = React.Dispatch<React.SetStateAction<Values>>;
type RowsSetter = React.Dispatch<React.SetStateAction<Values[]>>;
type ChangeEvent = React.ChangeEvent<HTMLInputElement | HTMLSelectElement>;

const set = (setter: Setter, name: string) => (event: ChangeEvent) =>
  setter((values) => ({ ...values, [name]: event.target.value }));
const setRow = (setter: RowsSetter, index: number, name: string) => (event: ChangeEvent) =>
  setter((rows) =>
    rows.map((row, at) => (at === index ? { ...row, [name]: event.target.value } : row))
  );

function Section({
  title,
  note,
  error,
  action,
  children,
}: {
  title: string;
  note: string;
  error?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className="flex flex-col gap-4 rounded-[16px] border border-psp-line bg-white p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-heading text-[18px] font-bold text-psp-ink">{title}</h2>
          <p className="text-[13px] text-psp-muted">{note}</p>
          {error && (
            <p role="alert" className="mt-1 text-[13px] text-psp-danger">
              {error}
            </p>
          )}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Row({
  title,
  onRemove,
  children,
}: {
  title: string;
  onRemove?: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-[12px] border border-psp-divider bg-psp-surface p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[14px] font-semibold text-psp-ink-soft">{title}</h3>
        {onRemove && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onRemove}
            aria-label={`Remove ${title}`}
          >
            <Trash2 aria-hidden="true" />
            Remove
          </Button>
        )}
      </div>
      {children}
    </div>
  );
}

/** A labelled control; its error comes from the BFF (or the action) under the same name. */
function Field({
  label,
  name,
  errors,
  required = false,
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
  children: React.ReactElement<React.InputHTMLAttributes<HTMLInputElement>>;
}) {
  const id = `capture-${name.replace(/\./g, "-")}`;
  const error = errors[name];
  const control = cloneElement(children, {
    id,
    name,
    required,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error ? `${id}-error` : hint ? `${id}-hint` : undefined,
    className: cn(fieldClass, error && "border-psp-danger"),
  });
  return (
    <div className={cn("flex flex-col", className)}>
      <label htmlFor={id} className="text-[13.5px] font-semibold text-psp-ink-soft">
        {label}
        {required && <span className="text-psp-danger"> *</span>}
      </label>
      {control}
      {error ? (
        <span id={`${id}-error`} className="mt-1 text-[12.5px] text-psp-danger">
          {error}
        </span>
      ) : (
        hint && (
          <span id={`${id}-hint`} className="mt-1 text-[12.5px] text-psp-muted">
            {hint}
          </span>
        )
      )}
    </div>
  );
}

function Select({
  value,
  onChange,
  options,
  ...rest
}: {
  value: string;
  onChange: (event: ChangeEvent) => void;
  options: readonly Option[];
} & React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select value={value} onChange={onChange} {...rest}>
      {options.map((option) => (
        <option key={option.code} value={option.code}>
          {option.name}
        </option>
      ))}
    </select>
  );
}
