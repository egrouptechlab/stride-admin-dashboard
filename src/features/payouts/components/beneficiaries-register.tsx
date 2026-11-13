"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BadgeCheck, Ban, CircleX, Plus, Search, ShieldCheck } from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { toolbarSelectClass } from "@/components/data-table/list-toolbar";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { RegisterLayout } from "@/components/data-table/register-layout";
import { usePagedList } from "@/components/data-table/use-paged-list";
import { Button } from "@/components/ui/button";
import { ActionDialog } from "@/components/ui/action-dialog";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { FormBanner } from "@/components/ui/form-banner";
import { fieldProps } from "@/components/ui/field-error";
import { FormField } from "@/components/ui/form-field";
import { MaskedValue } from "@/components/ui/masked-value";
import { StatusBadge } from "@/components/ui/status-badge";
import { useActionSubmit } from "@/components/ui/use-action-submit";
import { useSubmissionKey } from "@/components/ui/use-submission-key";
import { statusLook } from "@/lib/status";
import { formatDateTime } from "@/lib/time";
import {
  addBeneficiaryAction,
  loadBeneficiariesPageAction,
  nameEnquiryAction,
  setBeneficiaryStatusAction,
} from "../beneficiary-actions";
import {
  BENEFICIARY_STATUS_LOOKS,
  DESTINATION_TYPE_LABELS,
  VERIFICATION_LOOKS,
  labelOf,
  type BeneficiaryMerchantOption,
  type BeneficiaryInstitutionOption,
  type BeneficiaryPage,
  type BeneficiaryQuery,
  type BeneficiarySummary,
} from "../model";
import { canNameEnquiry, beneficiaryProblems, type BeneficiaryInput } from "../beneficiaries";

type Props = {
  initial: BeneficiaryPage;
  initialQuery: BeneficiaryQuery;
  merchants: BeneficiaryMerchantOption[];
  banks: BeneficiaryInstitutionOption[];
  mobileProviders: BeneficiaryInstitutionOption[];
  canManage: boolean;
};

const columns: DataColumn<BeneficiarySummary>[] = [
  {
    id: "displayName",
    header: "Beneficiary · merchant",
    sortValue: (row) => row.displayName,
    cell: (row) => (
      <span className="flex flex-col">
        <Link
          href={`/payouts/beneficiaries/${encodeURIComponent(row.publicId)}`}
          onClick={(event) => event.stopPropagation()}
          className="font-semibold text-primary underline-offset-2 hover:underline"
        >
          {row.displayName}
        </Link>
        <span className="text-[12.5px] text-psp-body">{row.merchantName}</span>
      </span>
    ),
  },
  {
    id: "destination",
    header: "Destination",
    cell: (row) => (
      <span className="flex flex-col items-start gap-1">
        <span>{labelOf(DESTINATION_TYPE_LABELS, row.destinationType)}</span>
        <MaskedValue value={row.destinationMasked} />
        {row.institution && (
          <span className="text-[12.5px] text-psp-body">{row.institution.name}</span>
        )}
      </span>
    ),
  },
  {
    id: "verification",
    header: "Verification",
    cell: (row) => {
      const look = statusLook(VERIFICATION_LOOKS, row.verificationStatus);
      return (
        <span className="flex flex-col items-start gap-1">
          <StatusBadge tone={look.tone}>{look.label}</StatusBadge>
          {row.verifiedName && (
            <span className="text-[12.5px] text-psp-body">{row.verifiedName}</span>
          )}
        </span>
      );
    },
  },
  {
    id: "status",
    header: "Status",
    cell: (row) => {
      const look = statusLook(BENEFICIARY_STATUS_LOOKS, row.status);
      return (
        <span className="flex flex-col items-start gap-1">
          <StatusBadge tone={look.tone}>{look.label}</StatusBadge>
          {row.isSettlementAccount && (
            <span className="inline-flex items-center gap-1 text-[12px] text-psp-success">
              <BadgeCheck size={13} aria-hidden="true" />
              Settlement account
            </span>
          )}
        </span>
      );
    },
  },
  {
    id: "createdAt",
    header: "Added",
    sortValue: (row) => row.createdAt,
    cell: (row) => <span className="whitespace-nowrap">{formatDateTime(row.createdAt)}</span>,
  },
];

export function BeneficiariesRegister({
  initial,
  initialQuery,
  merchants,
  banks,
  mobileProviders,
  canManage,
}: Props) {
  const list = usePagedList(initial, initialQuery, loadBeneficiariesPageAction);
  const router = useRouter();
  const page = list.data as BeneficiaryPage;
  const [adding, setAdding] = useState(false);
  const [enquiring, setEnquiring] = useState<BeneficiarySummary | null>(null);
  const [changingStatus, setChangingStatus] = useState<{
    row: BeneficiarySummary;
    status: "ACTIVE" | "DISABLED";
  } | null>(null);
  const [notice, setNotice] = useState("");

  const onDone = (message: string) => {
    setNotice(message);
    void list.refresh();
  };

  const stats = [
    {
      icon: ShieldCheck,
      label: "Verified",
      value: page.totals.VERIFIED ?? 0,
      tone: "success" as const,
    },
    {
      icon: Search,
      label: "Not verified",
      value: page.totals.UNVERIFIED ?? 0,
      tone: "warning" as const,
    },
    {
      icon: BadgeCheck,
      label: "Name mismatch",
      value: page.totals.NAME_MISMATCH ?? 0,
      tone: "danger" as const,
    },
    { icon: CircleX, label: "Failed", value: page.totals.FAILED ?? 0, tone: "danger" as const },
    { icon: Ban, label: "Disabled", value: page.totals.disabled ?? 0, tone: "neutral" as const },
  ];

  return (
    <>
      <RegisterLayout
        stats={stats}
        banner={notice ? <FormBanner tone="success">{notice}</FormBanner> : undefined}
        toolbar={{
          search: {
            value: list.query.search ?? "",
            onChange: (search) => list.filter({ search: search || undefined }),
            label: "Search beneficiaries",
            placeholder: "Name or verified name",
          },
          filters: (
            <>
              <label>
                <span className="sr-only">Merchant</span>
                <select
                  className={toolbarSelectClass}
                  value={list.query.merchantId ?? ""}
                  onChange={(event) =>
                    list.filter({
                      merchantId: event.target.value ? Number(event.target.value) : undefined,
                    })
                  }
                >
                  <option value="">Every merchant</option>
                  {merchants.map((merchant) => (
                    <option key={merchant.id} value={merchant.id}>
                      {merchant.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className="sr-only">Destination type</span>
                <select
                  className={toolbarSelectClass}
                  value={list.query.destinationType ?? ""}
                  onChange={(event) =>
                    list.filter({
                      destinationType: (event.target.value || undefined) as
                        BeneficiaryQuery["destinationType"] | undefined,
                    })
                  }
                >
                  <option value="">Every destination</option>
                  {Object.entries(DESTINATION_TYPE_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className="sr-only">Verification status</span>
                <select
                  className={toolbarSelectClass}
                  value={list.query.verificationStatus ?? ""}
                  onChange={(event) =>
                    list.filter({
                      verificationStatus: (event.target.value || undefined) as
                        BeneficiaryQuery["verificationStatus"] | undefined,
                    })
                  }
                >
                  <option value="">Every verification status</option>
                  {Object.entries(VERIFICATION_LOOKS).map(([value, look]) => (
                    <option key={value} value={value}>
                      {look.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className="sr-only">Beneficiary status</span>
                <select
                  className={toolbarSelectClass}
                  value={list.query.status ?? ""}
                  onChange={(event) =>
                    list.filter({
                      status: (event.target.value || undefined) as
                        BeneficiaryQuery["status"] | undefined,
                    })
                  }
                >
                  <option value="">Active and disabled</option>
                  <option value="ACTIVE">Active</option>
                  <option value="DISABLED">Disabled</option>
                </select>
              </label>
            </>
          ),
          actions:
            canManage && merchants.length ? (
              <Button variant="accent" onClick={() => setAdding(true)}>
                <Plus aria-hidden="true" />
                Add beneficiary
              </Button>
            ) : undefined,
        }}
        table={
          <DataTable
            framed={false}
            look="modern"
            label="Beneficiaries"
            columns={columns}
            rows={page.items}
            getRowId={(row) => row.publicId}
            loading={list.loading}
            error={list.error || undefined}
            filtered={Boolean(
              list.query.search ||
              list.query.merchantId ||
              list.query.destinationType ||
              list.query.verificationStatus ||
              list.query.status
            )}
            onRetry={list.refresh}
            sort={list.query.sort}
            onSortChange={(sort) => list.filter({ sort })}
            onRowOpen={(row) => {
              router.push(`/payouts/beneficiaries/${encodeURIComponent(row.publicId)}`);
            }}
            rowOpenLabel={(row) => `Open ${row.displayName}`}
            rowActions={
              canManage
                ? (row) => (
                    <span className="flex flex-wrap justify-end gap-2">
                      {canNameEnquiry(row.destinationType) && (
                        <Button size="sm" variant="outline" onClick={() => setEnquiring(row)}>
                          <Search aria-hidden="true" />
                          Name enquiry
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant={row.status === "ACTIVE" ? "outline" : "default"}
                        onClick={() =>
                          setChangingStatus({
                            row,
                            status: row.status === "ACTIVE" ? "DISABLED" : "ACTIVE",
                          })
                        }
                      >
                        {row.status === "ACTIVE" ? "Disable" : "Re-enable"}
                      </Button>
                    </span>
                  )
                : undefined
            }
          />
        }
        pagination={
          page.totalItems > page.pageSize ? (
            <Pagination
              layout="centered"
              page={page.page}
              pageSize={page.pageSize as PageSize}
              totalItems={page.totalItems}
              onPageChange={(next) => list.filter({ page: next }, false)}
              onPageSizeChange={(pageSize) => list.filter({ pageSize })}
              hint="Newest first"
            />
          ) : undefined
        }
      />

      <AddBeneficiaryDialog
        open={adding}
        onClose={() => setAdding(false)}
        onDone={(message) => {
          setAdding(false);
          onDone(message);
        }}
        merchants={merchants}
        banks={banks}
        mobileProviders={mobileProviders}
      />
      <ConfirmActionDialog
        open={enquiring !== null}
        onClose={() => setEnquiring(null)}
        onStale={list.refresh}
        title={`Run a name enquiry for ${enquiring?.displayName ?? "this beneficiary"}?`}
        effect={
          enquiring &&
          `The payout provider checks who owns ${enquiring.destinationMasked}. A match marks this beneficiary as verified.`
        }
        confirmLabel="Run name enquiry"
        successMessage="Name enquiry completed"
        onConfirm={({ idempotencyKey }) => {
          if (!enquiring)
            return Promise.resolve({ success: false, message: "No beneficiary selected" });
          return nameEnquiryAction({
            publicId: enquiring.publicId,
            updatedAt: enquiring.updatedAt,
            idempotencyKey,
          });
        }}
        onDone={(message) => {
          setEnquiring(null);
          onDone(message);
        }}
      />
      <ConfirmActionDialog
        open={changingStatus !== null}
        onClose={() => setChangingStatus(null)}
        onStale={list.refresh}
        title={
          changingStatus
            ? `${changingStatus.status === "DISABLED" ? "Disable" : "Re-enable"} ${changingStatus.row.displayName}?`
            : ""
        }
        effect={
          changingStatus?.status === "DISABLED"
            ? "New payouts can't use this beneficiary. Payouts already in flight will finish. The active settlement account must be replaced first."
            : changingStatus
              ? "New payouts can use this beneficiary again. Its verification status will not change."
              : ""
        }
        confirmLabel={
          changingStatus?.status === "DISABLED" ? "Disable beneficiary" : "Re-enable beneficiary"
        }
        successMessage={
          changingStatus?.status === "DISABLED" ? "Beneficiary disabled" : "Beneficiary re-enabled"
        }
        tone={changingStatus?.status === "DISABLED" ? "danger" : "default"}
        reason={{ label: "Reason", placeholder: "Recorded in the audit log" }}
        onConfirm={({ reason, idempotencyKey }) => {
          if (!changingStatus)
            return Promise.resolve({ success: false, message: "No beneficiary selected" });
          return setBeneficiaryStatusAction({
            publicId: changingStatus.row.publicId,
            status: changingStatus.status,
            reason: reason ?? "",
            updatedAt: changingStatus.row.updatedAt,
            idempotencyKey,
          });
        }}
        onDone={(message) => {
          setChangingStatus(null);
          onDone(message);
        }}
      />
    </>
  );
}

function AddBeneficiaryDialog({
  open,
  onClose,
  onDone,
  merchants,
  banks,
  mobileProviders,
}: {
  open: boolean;
  onClose: () => void;
  onDone: (message: string) => void;
  merchants: BeneficiaryMerchantOption[];
  banks: BeneficiaryInstitutionOption[];
  mobileProviders: BeneficiaryInstitutionOption[];
}) {
  if (!open) return null;
  return (
    <AddBeneficiaryForm
      onClose={onClose}
      onDone={onDone}
      merchants={merchants}
      banks={banks}
      mobileProviders={mobileProviders}
    />
  );
}

function AddBeneficiaryForm({
  onClose,
  onDone,
  merchants,
  banks,
  mobileProviders,
}: {
  onClose: () => void;
  onDone: (message: string) => void;
  merchants: BeneficiaryMerchantOption[];
  banks: BeneficiaryInstitutionOption[];
  mobileProviders: BeneficiaryInstitutionOption[];
}) {
  const initialMerchant = merchants[0];
  const [input, setInput] = useState<BeneficiaryInput>({
    destinationType: "",
    displayName: "",
    phoneNumber: "",
    mobileProvider: "",
    bankCode: "",
    accountNumber: "",
    businessShortcode: "",
    businessAccountRef: "",
  });
  const [merchantId, setMerchantId] = useState(initialMerchant?.id ?? 0);
  const [countryCode, setCountryCode] = useState(initialMerchant?.countryCode ?? "");
  const submit = useActionSubmit(onDone);
  const submission = useSubmissionKey();
  const merchant = merchants.find((item) => item.id === merchantId);
  const countries = [
    ...new Set([
      ...merchants.map((item) => item.countryCode),
      ...banks.map((item) => item.countryCode),
      ...mobileProviders.map((item) => item.countryCode),
    ]),
  ].sort();
  const errors = {
    ...beneficiaryProblems(input),
    ...submit.fieldErrors,
  };
  const set = (key: keyof BeneficiaryInput, value: string) =>
    setInput((current) => ({ ...current, [key]: value }));
  const banksInCountry = banks.filter((item) => item.countryCode === countryCode);
  const mobileProvidersInCountry = mobileProviders.filter(
    (item) => item.countryCode === countryCode
  );

  return (
    <ActionDialog
      open
      busy={submit.busy}
      onClose={onClose}
      title="Add a beneficiary"
      description="The payout service stores the destination. The number is shown masked after saving; verify it with a name enquiry before paying."
      error={submit.error}
      size="wide"
    >
      <form
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          const problems = beneficiaryProblems(input);
          if (Object.keys(problems).length || !merchant) return;
          const body = {
            merchantId,
            countryCode,
            ...input,
          };
          void submit.run(
            addBeneficiaryAction({
              ...body,
              idempotencyKey: submission.keyFor(body),
            }),
            "Beneficiary added"
          );
        }}
      >
        <FormField label="Merchant" name="merchant" errors={{}} required>
          <select
            id="field-merchant"
            value={merchantId}
            onChange={(event) => {
              const next = merchants.find((item) => item.id === Number(event.target.value));
              setMerchantId(next?.id ?? 0);
              if (next) setCountryCode(next.countryCode);
            }}
            className="mt-1.5 block min-h-11 w-full rounded-[10px] border border-psp-line-strong bg-white px-3.5 text-[14.5px]"
            required
          >
            {merchants.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label="Destination country" name="countryCode" errors={{}} required>
          <select
            id="field-countryCode"
            value={countryCode}
            onChange={(event) => setCountryCode(event.target.value)}
            className="mt-1.5 block min-h-11 w-full rounded-[10px] border border-psp-line-strong bg-white px-3.5 text-[14.5px]"
            required
          >
            {countries.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label="Destination type" name="destinationType" errors={errors} required>
          <select
            {...fieldProps(errors, "destinationType")}
            value={input.destinationType}
            onChange={(event) => set("destinationType", event.target.value)}
            required
          >
            <option value="">Choose a destination type</option>
            {Object.entries(DESTINATION_TYPE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label="Display name" name="displayName" errors={errors} required>
          <input
            {...fieldProps(errors, "displayName")}
            value={input.displayName}
            maxLength={120}
            onChange={(event) => set("displayName", event.target.value)}
            required
          />
        </FormField>
        {(input.destinationType === "MOBILE_MONEY" ||
          input.destinationType === "PESALINK_PHONE") && (
          <FormField label="Phone number" name="phoneNumber" errors={errors} required>
            <input
              {...fieldProps(errors, "phoneNumber")}
              type="tel"
              autoComplete="off"
              value={input.phoneNumber}
              onChange={(event) => set("phoneNumber", event.target.value)}
              required
            />
          </FormField>
        )}
        {input.destinationType === "MOBILE_MONEY" && (
          <FormField label="Mobile provider" name="mobileProvider" errors={errors} required>
            <select
              {...fieldProps(errors, "mobileProvider")}
              value={input.mobileProvider}
              onChange={(event) => set("mobileProvider", event.target.value)}
              required
            >
              <option value="">Choose a provider</option>
              {mobileProvidersInCountry.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.name}
                </option>
              ))}
            </select>
          </FormField>
        )}
        {input.destinationType === "BANK_ACCOUNT" && (
          <>
            <FormField label="Bank" name="bankCode" errors={errors} required>
              <select
                {...fieldProps(errors, "bankCode")}
                value={input.bankCode}
                onChange={(event) => set("bankCode", event.target.value)}
                required
              >
                <option value="">Choose a bank</option>
                {banksInCountry.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.name}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField
              label="Account number"
              name="accountNumber"
              errors={errors}
              required
              hint="The bank checks its account-number format."
            >
              <input
                {...fieldProps(errors, "accountNumber")}
                inputMode="numeric"
                autoComplete="off"
                value={input.accountNumber}
                onChange={(event) => set("accountNumber", event.target.value)}
                required
              />
            </FormField>
          </>
        )}
        {(input.destinationType === "TILL" || input.destinationType === "PAYBILL") && (
          <FormField label="Business shortcode" name="businessShortcode" errors={errors} required>
            <input
              {...fieldProps(errors, "businessShortcode")}
              inputMode="numeric"
              autoComplete="off"
              value={input.businessShortcode}
              onChange={(event) => set("businessShortcode", event.target.value)}
              required
            />
          </FormField>
        )}
        {input.destinationType === "PAYBILL" && (
          <FormField
            label="Business account reference"
            name="businessAccountRef"
            errors={errors}
            required
          >
            <input
              {...fieldProps(errors, "businessAccountRef")}
              autoComplete="off"
              value={input.businessAccountRef}
              onChange={(event) => set("businessAccountRef", event.target.value)}
              required
            />
          </FormField>
        )}
        <div className="flex justify-end gap-2 border-t border-psp-divider pt-4 sm:col-span-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={submit.busy}>
            Cancel
          </Button>
          <Button type="submit" disabled={submit.busy || !merchants.length}>
            {submit.busy ? "Adding…" : "Add beneficiary"}
          </Button>
        </div>
      </form>
    </ActionDialog>
  );
}
