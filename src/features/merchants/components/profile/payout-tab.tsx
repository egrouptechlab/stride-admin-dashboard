"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { BadgeCheck, Pencil, Search } from "lucide-react";
import { ActionDialog } from "@/components/ui/action-dialog";
import { AlertBanner } from "@/components/ui/alert-banner";
import { Button } from "@/components/ui/button";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { fieldProps } from "@/components/ui/field-error";
import { FormField } from "@/components/ui/form-field";
import { MaskedValue } from "@/components/ui/masked-value";
import { Money } from "@/components/ui/money";
import { MoneyInput } from "@/components/ui/money-input";
import { SectionTitle } from "@/components/ui/record-parts";
import { StatusBadge } from "@/components/ui/status-badge";
import { useActionSubmit } from "@/components/ui/use-action-submit";
import { useSubmissionKey } from "@/components/ui/use-submission-key";

import { formatMoney } from "@/lib/money";
import { formatEatDate } from "@/lib/time";
import { statusLook } from "@/lib/status";
import type { MerchantProfile } from "../../model";
import {
  addSettlementAccountAction,
  designateSettlementAction,
  nameEnquiryAction,
  savePayoutAction,
  switchAutoApprovalAction,
  switchPayoutsAction,
} from "../../setup-actions";
import {
  DESTINATION_NAMES,
  VERIFICATION_LOOKS,
  type FeeWindowView,
  type PayoutSetup,
  type SettlementAccountView,
} from "../../setup-model";
import { ReadinessList, featureActive } from "./collection-tab";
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

type Synced = Extract<PayoutSetup, { synced: true }>;

/**
 * Payout setup (spec ONB-08): approvals and limits, the webhook and its retry policy, fee plans
 * per destination type, the settlement account (verified by name enquiry) and the payouts switch.
 * Enabling payouts needs psp.payout.enable and an ACTIVE merchant; fee plans psp.payout.fee_manage.
 */
export function PayoutTab({
  profile,
  setup,
  canEdit,
  canManageFees,
  canEnable,
  canViewBeneficiaries,
  syncSlow,
  onDone,
}: {
  profile: MerchantProfile;
  setup: PayoutSetup | null;
  canEdit: boolean;
  canManageFees: boolean;
  canEnable: boolean;
  canViewBeneficiaries: boolean;
  syncSlow: boolean;
  onDone: Done;
}) {
  if (setup === null)
    return (
      <AlertBanner tone="warning">
        The payout setup could not be loaded. Refresh the page to try again.
      </AlertBanner>
    );
  return (
    <div className="flex flex-col gap-4">
      <SectionTitle>Payout</SectionTitle>
      {setup.synced ? (
        <PayoutSetupView
          profile={profile}
          setup={setup}
          canEdit={canEdit}
          canManageFees={canManageFees}
          canEnable={canEnable}
          canViewBeneficiaries={canViewBeneficiaries}
          onDone={onDone}
        />
      ) : (
        <WaitingForService profile={profile} feature="PAYOUT" syncSlow={syncSlow} />
      )}
    </div>
  );
}

function PayoutSetupView({
  profile,
  setup,
  canEdit,
  canManageFees,
  canEnable,
  canViewBeneficiaries,
  onDone,
}: {
  profile: MerchantProfile;
  setup: Synced;
  canEdit: boolean;
  canManageFees: boolean;
  canEnable: boolean;
  canViewBeneficiaries: boolean;
  onDone: Done;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [switchingAuto, setSwitchingAuto] = useState(false);
  const [adding, setAdding] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [ending, setEnding] = useState<FeeWindowView | null>(null);
  const [designating, setDesignating] = useState<SettlementAccountView | null>(null);
  const [enquiring, setEnquiring] = useState<SettlementAccountView | null>(null);
  const close = (reset: () => void) => (message: string) => {
    reset();
    onDone(message);
  };
  const currency = setup.currency;
  const active = setup.identityStatus === "ACTIVE";
  const settlement = setup.settlementAccounts.find(
    (account) => account.isSettlementAccount && account.status === "ACTIVE"
  );
  const policy = setup.options.retryPolicies.find((item) => item.id === setup.retryPolicyId);

  return (
    <>
      <IdentityStrip copy={setup} />
      <ReadinessList
        live={setup.live}
        steps={[
          ["Payout feature active", featureActive(profile, "PAYOUT")],
          ["Merchant active in identity", active],
          ["Payouts enabled", setup.payoutsEnabled],
        ]}
      />

      <SetupCard
        title={setup.payoutsEnabled ? "Payouts are enabled" : "Payouts are disabled"}
        description={
          setup.payoutsEnabled
            ? `${profile.tradingName} can send money out within its limits.`
            : active
              ? `${profile.tradingName} can't send money out until payouts are enabled.`
              : `Payouts can be enabled only while the merchant is active in identity.`
        }
        actions={
          canEnable ? (
            <Button
              size="sm"
              variant={setup.payoutsEnabled ? "outline" : "default"}
              disabled={!setup.payoutsEnabled && !active}
              onClick={() => setSwitching(true)}
            >
              {setup.payoutsEnabled ? "Disable payouts" : "Enable payouts"}
            </Button>
          ) : undefined
        }
      >
        {!canEnable && (
          <p className="text-[13px] text-psp-muted">
            A payout approver switches payouts on or off.
          </p>
        )}
      </SetupCard>

      <SetupCard
        title={
          setup.autoApproveStaffPayouts
            ? "Staff payouts go out without approval"
            : "Staff payouts need a second person"
        }
        description={
          setup.autoApproveStaffPayouts
            ? `Payouts and bulk files that staff or platform jobs make for ${profile.tradingName} are sent without a second approver. The merchant's own payouts still follow its approval settings.`
            : `Payouts and bulk files that staff or platform jobs make for ${profile.tradingName} wait in the approval queue for a second person.`
        }
        actions={
          canEnable ? (
            <Button
              size="sm"
              variant={setup.autoApproveStaffPayouts ? "default" : "outline"}
              onClick={() => setSwitchingAuto(true)}
            >
              {setup.autoApproveStaffPayouts ? "Require approval" : "Allow automatic payouts"}
            </Button>
          ) : undefined
        }
      >
        {!canEnable && (
          <p className="text-[13px] text-psp-muted">A payout approver changes this.</p>
        )}
      </SetupCard>

      <SetupCard
        title="Approvals and limits"
        description="The payout service checks every payout against these. Whole amounts only."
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
          <SettingRow label="Merchant approval">
            {setup.approvalRequired ? (
              setup.approvalThreshold ? (
                <>
                  Above <Money amount={setup.approvalThreshold} currency={currency} />
                </>
              ) : (
                "Every payout"
              )
            ) : (
              "Not required"
            )}
          </SettingRow>
          <SettingRow label="Per payout">
            <Money amount={setup.perPayoutLimit} currency={currency} />
          </SettingRow>
          <SettingRow label="Per day">
            <Money amount={setup.dailyLimit} currency={currency} />
          </SettingRow>
          <SettingRow label="Payout webhook">
            <span className="break-all">{setup.webhookUrl ?? "None"}</span>
          </SettingRow>
          <SettingRow label="Webhook retries">
            {policy ? `${policy.code} (up to ${policy.maxAttempts} attempts)` : "—"}
          </SettingRow>
        </dl>
      </SetupCard>

      <SetupCard
        title="Settlement account"
        description="Where the merchant's own settlements go. Only a verified account can be used; one per country."
        actions={
          <div className="flex flex-wrap gap-2">
            {canViewBeneficiaries && (
              <Link
                href={`/payouts/beneficiaries?merchant=${profile.id}`}
                className="inline-flex h-9 items-center justify-center rounded-[9px] border border-psp-line-strong bg-white px-3.5 text-[13.5px] font-semibold text-psp-ink-soft hover:bg-accent"
              >
                All beneficiaries
              </Link>
            )}
            {canEdit && <AddButton onClick={() => setAdding(true)}>Add account</AddButton>}
          </div>
        }
      >
        {setup.settlementAccounts.length === 0 ? (
          <p className="text-[13.5px] text-psp-warning">No settlement account yet.</p>
        ) : (
          <ul className="grid gap-2 md:grid-cols-2">
            {setup.settlementAccounts.map((account) => {
              const look = statusLook(VERIFICATION_LOOKS, account.verificationStatus);
              return (
                <li
                  key={account.id}
                  className="flex flex-col gap-2 rounded-[12px] border border-psp-line p-3 text-[13px] text-psp-body"
                >
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="text-[14px] font-semibold text-psp-ink">
                      {account.displayName}
                    </span>
                    <StatusBadge tone={look.tone}>{look.label}</StatusBadge>
                    {account.isSettlementAccount && (
                      <StatusBadge tone="success">
                        <BadgeCheck size={12} aria-hidden="true" />
                        Settlement account
                      </StatusBadge>
                    )}
                  </p>
                  <p className="flex flex-wrap items-center gap-2">
                    {DESTINATION_NAMES[account.destinationType] ?? account.destinationType} ·{" "}
                    {account.bankName ??
                      setup.options.mobileProviders.find(
                        (item) => item.code === account.mobileProvider
                      )?.name ??
                      account.mobileProvider}{" "}
                    · <MaskedValue value={account.destinationMasked} />
                  </p>
                  {account.lastEnquiry && (
                    <p className="text-psp-muted">
                      Name enquiry {formatEatDate(account.lastEnquiry.requestedAt)}:{" "}
                      {account.lastEnquiry.returnedName
                        ? `${account.lastEnquiry.returnedName}${
                            account.lastEnquiry.matchScore !== null
                              ? ` (match ${account.lastEnquiry.matchScore}%)`
                              : ""
                          }`
                        : "account not found"}
                    </p>
                  )}
                  {canEdit && (
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" onClick={() => setEnquiring(account)}>
                        <Search aria-hidden="true" />
                        {account.lastEnquiry ? "Run again" : "Name enquiry"}
                      </Button>
                      {!account.isSettlementAccount &&
                        account.verificationStatus === "VERIFIED" && (
                          <Button size="sm" onClick={() => setDesignating(account)}>
                            Use for settlement
                          </Button>
                        )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </SetupCard>

      <SetupCard
        title="Fee plans"
        description="Optionally per destination type; a specific type takes precedence over all destinations."
        actions={
          canManageFees ? (
            <AddButton onClick={() => setAssigning(true)}>Assign plan</AddButton>
          ) : undefined
        }
      >
        <FeeWindowList
          windows={setup.feePlans}
          canManage={canManageFees}
          onEnd={setEnding}
          empty="No fee plan: a payout approver assigns one."
        />
      </SetupCard>

      <ActionDialog
        open={editing}
        onClose={() => setEditing(false)}
        title="Approvals and limits"
        description="The daily limit is at least the per-payout limit. Leave the threshold empty to approve every payout."
        size="wide"
      >
        {editing && (
          <PayoutSettingsForm
            merchantId={profile.id}
            setup={setup}
            currency={currency}
            onClose={() => setEditing(false)}
            onDone={close(() => setEditing(false))}
          />
        )}
      </ActionDialog>
      <ConfirmActionDialog
        open={switching}
        onClose={() => setSwitching(false)}
        title={setup.payoutsEnabled ? "Disable payouts?" : "Enable payouts?"}
        effect={
          setup.payoutsEnabled
            ? `${profile.tradingName} can't start new payouts. Payouts already in flight complete.`
            : `${profile.tradingName} can send payouts of up to ${formatMoney(setup.perPayoutLimit, currency)} each and ${formatMoney(setup.dailyLimit, currency)} a day.`
        }
        confirmLabel={setup.payoutsEnabled ? "Disable payouts" : "Enable payouts"}
        successMessage={setup.payoutsEnabled ? "Payouts disabled" : "Payouts enabled"}
        tone={setup.payoutsEnabled ? "danger" : "default"}
        reason={
          setup.payoutsEnabled
            ? { label: "Reason", placeholder: "Recorded in the audit log" }
            : undefined
        }
        onConfirm={({ reason, idempotencyKey }) =>
          switchPayoutsAction({
            merchantId: profile.id,
            enabled: !setup.payoutsEnabled,
            reason,
            updatedAt: setup.updatedAt,
            idempotencyKey,
          })
        }
        onDone={close(() => setSwitching(false))}
        onStale={router.refresh}
      />
      <ConfirmActionDialog
        open={switchingAuto}
        onClose={() => setSwitchingAuto(false)}
        title={
          setup.autoApproveStaffPayouts
            ? "Require approval for staff payouts?"
            : "Allow automatic payouts for staff-made payouts?"
        }
        effect={
          setup.autoApproveStaffPayouts
            ? `Payouts and bulk files that staff or platform jobs make for ${profile.tradingName} go back to the approval queue.`
            : `Payouts and bulk files that staff or platform jobs make for ${profile.tradingName} are sent without a second person checking them. Approvals of the merchant's own payouts don't change.`
        }
        confirmLabel={
          setup.autoApproveStaffPayouts ? "Require approval" : "Allow automatic payouts"
        }
        successMessage={
          setup.autoApproveStaffPayouts
            ? "Staff payouts need approval again"
            : "Automatic payouts allowed"
        }
        tone={setup.autoApproveStaffPayouts ? "default" : "danger"}
        reason={{ label: "Reason", placeholder: "Recorded in the audit log" }}
        onConfirm={({ reason, idempotencyKey }) =>
          switchAutoApprovalAction({
            merchantId: profile.id,
            enabled: !setup.autoApproveStaffPayouts,
            reason,
            updatedAt: setup.updatedAt,
            idempotencyKey,
          })
        }
        onDone={close(() => setSwitchingAuto(false))}
        onStale={router.refresh}
      />
      <ActionDialog
        open={adding}
        onClose={() => setAdding(false)}
        title="Add a settlement account"
        description="The number is stored by the payout service and shown masked. Run a name enquiry to verify it."
      >
        {adding && (
          <SettlementAccountForm
            merchantId={profile.id}
            setup={setup}
            onClose={() => setAdding(false)}
            onDone={close(() => setAdding(false))}
          />
        )}
      </ActionDialog>
      <ConfirmActionDialog
        open={enquiring !== null}
        onClose={() => setEnquiring(null)}
        title="Run a name enquiry?"
        effect={`Asks the provider whose name ${enquiring?.destinationMasked ?? "the account"} is in and compares it with "${enquiring?.displayName ?? ""}". A match verifies the account.`}
        confirmLabel="Run name enquiry"
        successMessage="Name enquiry done"
        onConfirm={({ idempotencyKey }) =>
          nameEnquiryAction({
            merchantId: profile.id,
            beneficiaryId: enquiring?.id,
            idempotencyKey,
          })
        }
        onDone={close(() => setEnquiring(null))}
      />
      <ConfirmActionDialog
        open={designating !== null}
        onClose={() => setDesignating(null)}
        title="Use this account for settlement?"
        effect={`${profile.tradingName}'s settlements in ${designating?.countryCode ?? ""} go to ${designating?.displayName ?? ""} (${designating?.destinationMasked ?? ""})${
          settlement && settlement.countryCode === designating?.countryCode
            ? `, replacing ${settlement.displayName} (${settlement.destinationMasked})`
            : ""
        }.`}
        confirmLabel="Use for settlement"
        successMessage="Settlement account set"
        onConfirm={({ idempotencyKey }) =>
          designateSettlementAction({
            merchantId: profile.id,
            beneficiaryId: designating?.id,
            updatedAt: designating?.updatedAt,
            idempotencyKey,
          })
        }
        onDone={close(() => setDesignating(null))}
        onStale={router.refresh}
      />
      <AssignFeePlanDialog
        open={assigning}
        onClose={() => setAssigning(false)}
        merchantId={profile.id}
        scope="PAYOUT"
        currency={currency}
        plans={setup.options.feePlans}
        destinationTypes={setup.options.destinationTypes}
        subject={profile.tradingName}
        onDone={close(() => setAssigning(false))}
      />
      <EndFeePlanDialog
        window={ending}
        onClose={() => setEnding(null)}
        merchantId={profile.id}
        scope="PAYOUT"
        onDone={close(() => setEnding(null))}
      />
    </>
  );
}

function PayoutSettingsForm({
  merchantId,
  setup,
  currency,
  onClose,
  onDone,
}: {
  merchantId: number;
  setup: Synced;
  currency: string;
  onClose: () => void;
  onDone: Done;
}) {
  const router = useRouter();
  const submission = useSubmissionKey();
  const submit = useActionSubmit(onDone, { onStale: router.refresh });
  const errors = submit.fieldErrors;
  const [threshold, setThreshold] = useState(setup.approvalThreshold ?? "");
  const [perPayout, setPerPayout] = useState(setup.perPayoutLimit);
  const [daily, setDaily] = useState(setup.dailyLimit);
  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        const values = formValues(event.currentTarget);
        const body = {
          merchantId,
          approvalRequired: values.approvalRequired === "on",
          approvalThreshold: threshold,
          perPayoutLimit: perPayout,
          dailyLimit: daily,
          webhookUrl: values.webhookUrl,
          retryPolicyId: values.retryPolicyId,
          updatedAt: setup.updatedAt,
        };
        void submit.run(
          savePayoutAction({ ...body, idempotencyKey: submission.keyFor(body) }),
          "Payout settings saved"
        );
      }}
    >
      {submit.error && (
        <p role="alert" className="text-[13.5px] text-psp-danger sm:col-span-2">
          {submit.error}
        </p>
      )}
      <CheckField
        name="approvalRequired"
        label="Merchant approval required"
        hint="A checker at the merchant approves payouts before they go"
        defaultChecked={setup.approvalRequired}
        className="sm:col-span-2"
      />
      <MoneyInput
        label="Approve only above"
        name="approvalThreshold"
        currency={currency}
        value={threshold}
        onChange={setThreshold}
        errors={errors}
        hint="Empty: every payout needs approval"
      />
      <span aria-hidden="true" className="hidden sm:block" />
      <MoneyInput
        label="Per-payout limit"
        name="perPayoutLimit"
        currency={currency}
        value={perPayout}
        onChange={setPerPayout}
        errors={errors}
        required
      />
      <MoneyInput
        label="Daily limit"
        name="dailyLimit"
        currency={currency}
        value={daily}
        onChange={setDaily}
        errors={errors}
        required
        hint="At least the per-payout limit"
      />
      <FormField label="Payout webhook URL" name="webhookUrl" errors={errors} hint="https:// only">
        <input
          {...fieldProps(errors, "webhookUrl")}
          type="url"
          defaultValue={setup.webhookUrl ?? ""}
          maxLength={500}
          placeholder="https://"
        />
      </FormField>
      <FormField label="Retry policy" name="retryPolicyId" errors={errors} required>
        <select {...fieldProps(errors, "retryPolicyId")} defaultValue={setup.retryPolicyId}>
          {setup.options.retryPolicies.map((policy) => (
            <option key={policy.id} value={policy.id}>
              {policy.code} (up to {policy.maxAttempts} attempts)
            </option>
          ))}
        </select>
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

function SettlementAccountForm({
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
  const submission = useSubmissionKey();
  const submit = useActionSubmit(onDone);
  const errors = submit.fieldErrors;
  const [type, setType] = useState<"BANK_ACCOUNT" | "MOBILE_MONEY">("BANK_ACCOUNT");
  const country = setup.countryCode;
  const banks = setup.options.banks.filter((bank) => bank.countryCode === country);
  const providers = setup.options.mobileProviders.filter((item) => item.countryCode === country);
  return (
    <form
      className="grid gap-4"
      autoComplete="off"
      onSubmit={(event) => {
        event.preventDefault();
        const values = formValues(event.currentTarget);
        const body = { ...values, merchantId, destinationType: type, countryCode: country };
        void submit.run(
          addSettlementAccountAction({ ...body, idempotencyKey: submission.keyFor(body) }),
          "Account added. Run a name enquiry to verify it."
        );
      }}
    >
      {submit.error && (
        <p role="alert" className="text-[13.5px] text-psp-danger">
          {submit.error}
        </p>
      )}
      <fieldset className="flex flex-wrap gap-2">
        <legend className="mb-1 text-[12.5px] font-medium text-psp-ink-soft">Account type</legend>
        {(["BANK_ACCOUNT", "MOBILE_MONEY"] as const).map((option) => (
          <label
            key={option}
            className="flex min-h-11 cursor-pointer items-center gap-2 rounded-[10px] border border-psp-line-strong px-3 has-[:checked]:border-primary has-[:checked]:bg-psp-brand-soft"
          >
            <input
              type="radio"
              name="destinationTypeChoice"
              value={option}
              checked={type === option}
              onChange={() => setType(option)}
              className="accent-primary"
            />
            <span className="text-[13.5px] font-medium">{DESTINATION_NAMES[option]}</span>
          </label>
        ))}
      </fieldset>
      <FormField
        label="Account name"
        name="displayName"
        errors={errors}
        required
        hint="As the merchant gave it; the name enquiry compares against it"
      >
        <input
          {...fieldProps(errors, "displayName")}
          required
          maxLength={120}
          defaultValue={setup.tradingName}
        />
      </FormField>
      {type === "BANK_ACCOUNT" ? (
        <>
          <FormField label="Bank" name="bankCode" errors={errors} required>
            <select {...fieldProps(errors, "bankCode")} required defaultValue="">
              <option value="" disabled>
                Choose a bank
              </option>
              {banks.map((bank) => (
                <option key={bank.code} value={bank.code}>
                  {bank.name}
                </option>
              ))}
            </select>
          </FormField>
          <FormField
            label="Account number"
            name="accountNumber"
            errors={errors}
            required
            hint="6 to 20 digits"
          >
            <input
              {...fieldProps(errors, "accountNumber")}
              required
              inputMode="numeric"
              maxLength={24}
            />
          </FormField>
        </>
      ) : (
        <>
          <FormField label="Provider" name="mobileProvider" errors={errors} required>
            <select {...fieldProps(errors, "mobileProvider")} required defaultValue="">
              <option value="" disabled>
                Choose a provider
              </option>
              {providers.map((provider) => (
                <option key={provider.code} value={provider.code}>
                  {provider.name}
                </option>
              ))}
            </select>
          </FormField>
          <FormField label="Phone number" name="phoneNumber" errors={errors} required>
            <input {...fieldProps(errors, "phoneNumber")} required type="tel" maxLength={20} />
          </FormField>
        </>
      )}
      <div>
        <Button type="button" variant="outline" onClick={onClose} disabled={submit.busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={submit.busy}>
          {submit.busy ? "Adding…" : "Add account"}
        </Button>
      </div>
    </form>
  );
}
