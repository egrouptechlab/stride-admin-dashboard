"use client";
import { ActionDialog } from "@/components/ui/action-dialog";
import { Button } from "@/components/ui/button";
import { fieldProps } from "@/components/ui/field-error";
import { FormField } from "@/components/ui/form-field";
import { MaskedValue } from "@/components/ui/masked-value";
import { useActionSubmit } from "@/components/ui/use-action-submit";
import { useSubmissionKey } from "@/components/ui/use-submission-key";
import { createStaffAction, updateStaffAction } from "../actions";
import type { StaffView } from "../model";

/** Creates a staff account with initial credentials and no roles yet, or edits one's details. */
export function StaffFormDialog({
  open,
  staff,
  onClose,
  onSaved,
}: {
  open: boolean;
  /** The account being edited; none to create one. */
  staff?: StaffView;
  onClose: () => void;
  onSaved: (message: string, id?: number) => void;
}) {
  const submit = useActionSubmit((message) => onSaved(message));
  return (
    <ActionDialog
      open={open}
      busy={submit.busy}
      onClose={onClose}
      title={staff ? `Edit ${staff.name}` : "New user"}
      description={
        staff
          ? "Names and contacts. Roles, status and back office access have their own actions."
          : "The person receives a username and initial password by email. They must change it at first sign-in. Add roles once the account exists."
      }
      error={submit.error}
      size="wide"
    >
      {open && <StaffForm staff={staff} submit={submit} onClose={onClose} />}
    </ActionDialog>
  );
}

/** Mounted per open, so each open is a new submission with its own idempotency key. */
function StaffForm({
  staff,
  submit,
  onClose,
}: {
  staff?: StaffView;
  submit: ReturnType<typeof useActionSubmit>;
  onClose: () => void;
}) {
  const submission = useSubmissionKey();
  const errors = submit.fieldErrors;
  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        const data = Object.fromEntries(new FormData(event.currentTarget)) as Record<
          string,
          string
        >;
        const idempotencyKey = submission.keyFor(data);
        void submit.run(
          staff
            ? updateStaffAction({
                ...data,
                id: staff.id,
                updatedAt: staff.updatedAt,
                idempotencyKey,
              })
            : createStaffAction({ ...data, idempotencyKey }),
          staff ? "Details saved" : "User created. Initial credentials will be emailed."
        );
      }}
    >
      <FormField label="First name" name="firstName" errors={errors} required>
        <input
          {...fieldProps(errors, "firstName")}
          defaultValue={staff?.firstName}
          required
          maxLength={80}
          autoComplete="off"
        />
      </FormField>
      <FormField label="Last name" name="lastName" errors={errors} required>
        <input
          {...fieldProps(errors, "lastName")}
          defaultValue={staff?.lastName}
          required
          maxLength={80}
          autoComplete="off"
        />
      </FormField>
      <FormField label="Middle name" name="middleName" errors={errors}>
        <input
          {...fieldProps(errors, "middleName")}
          defaultValue={staff?.middleName ?? ""}
          maxLength={80}
          autoComplete="off"
        />
      </FormField>
      {staff ? (
        <div className="flex flex-col text-body font-semibold text-psp-ink-soft">
          Username
          <span className="mt-1.5 flex min-h-11 items-center font-mono text-body font-normal text-psp-body">
            {staff.username}
          </span>
        </div>
      ) : (
        <FormField
          label="Username"
          name="username"
          errors={errors}
          required
          hint="Lower case, e.g. amina.hassan. It can't be changed later."
        >
          <input
            {...fieldProps(errors, "username")}
            required
            maxLength={60}
            autoComplete="off"
            spellCheck={false}
          />
        </FormField>
      )}
      <FormField
        label="Work email"
        name="email"
        errors={errors}
        required={!staff}
        hint={staff ? `Now ${staff.email ?? "not set"}. Leave blank to keep it.` : undefined}
      >
        <input
          {...fieldProps(errors, "email")}
          type="email"
          required={!staff}
          maxLength={254}
          autoComplete="off"
        />
      </FormField>
      <FormField
        label="Phone number"
        name="phone"
        errors={errors}
        required={!staff}
        hint={
          staff ? (
            <span className="inline-flex items-center gap-1.5">
              Now <MaskedValue value={staff.phoneMasked} />. Leave blank to keep it.
            </span>
          ) : (
            "Kenyan numbers as 07…; other countries with their code (+256…). The sign-in code goes here."
          )
        }
      >
        <input
          {...fieldProps(errors, "phone")}
          type="tel"
          required={!staff}
          maxLength={20}
          autoComplete="off"
        />
      </FormField>
      <div>
        <Button type="button" variant="outline" onClick={onClose} disabled={submit.busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={submit.busy}>
          {submit.busy ? "Saving…" : staff ? "Save details" : "Create account"}
        </Button>
      </div>
    </form>
  );
}
