"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { BadgeCheck, Search } from "lucide-react";
import { AlertBanner } from "@/components/ui/alert-banner";
import { Button } from "@/components/ui/button";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { FormBanner } from "@/components/ui/form-banner";
import { FieldGrid, SectionTitle } from "@/components/ui/record-parts";
import { MaskedValue } from "@/components/ui/masked-value";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatDateTime } from "@/lib/time";
import { statusLook } from "@/lib/status";
import { nameEnquiryAction, setBeneficiaryStatusAction } from "../beneficiary-actions";
import {
  BENEFICIARY_STATUS_LOOKS,
  VERIFICATION_LOOKS,
  type BeneficiaryDetail as Beneficiary,
} from "../model";
import { canNameEnquiry } from "../beneficiaries";

export function BeneficiaryDetailView({
  beneficiary,
  canManage,
}: {
  beneficiary: Beneficiary;
  canManage: boolean;
}) {
  const router = useRouter();
  const [enquiring, setEnquiring] = useState(false);
  const [changingStatus, setChangingStatus] = useState(false);
  const [notice, setNotice] = useState("");
  const verification = statusLook(VERIFICATION_LOOKS, beneficiary.verificationStatus);
  const status = statusLook(BENEFICIARY_STATUS_LOOKS, beneficiary.status);
  const nextStatus = beneficiary.status === "ACTIVE" ? "DISABLED" : "ACTIVE";
  const done = (message: string) => {
    setNotice(message);
    router.refresh();
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-2">
          <Link
            href="/payouts/beneficiaries"
            className="text-[13px] font-semibold text-primary underline-offset-2 hover:underline"
          >
            Back to beneficiaries
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-heading text-2xl font-bold">{beneficiary.displayName}</h2>
            <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
            <StatusBadge tone={verification.tone}>{verification.label}</StatusBadge>
            {beneficiary.isSettlementAccount && (
              <StatusBadge tone="success">
                <BadgeCheck size={12} aria-hidden="true" />
                Settlement account
              </StatusBadge>
            )}
          </div>
          <p className="text-[13.5px] text-psp-body">{beneficiary.merchantName}</p>
        </div>
        {canManage && (
          <div className="flex flex-wrap gap-2">
            {canNameEnquiry(beneficiary.destinationType) && (
              <Button variant="outline" onClick={() => setEnquiring(true)}>
                <Search aria-hidden="true" />
                Name enquiry
              </Button>
            )}
            <Button
              variant={nextStatus === "DISABLED" ? "outline" : "default"}
              onClick={() => setChangingStatus(true)}
            >
              {nextStatus === "DISABLED" ? "Disable" : "Re-enable"}
            </Button>
          </div>
        )}
      </div>

      {notice && <FormBanner tone="success">{notice}</FormBanner>}
      {beneficiary.statusDescription && (
        <AlertBanner tone="warning">{beneficiary.statusDescription}</AlertBanner>
      )}

      <section className="flex flex-col gap-3">
        <SectionTitle>Destination</SectionTitle>
        <FieldGrid
          fields={[
            ["Type", beneficiary.destinationType.replaceAll("_", " ")],
            ["Country", beneficiary.countryCode],
            [
              "Destination",
              <MaskedValue key="destination" value={beneficiary.destinationMasked} />,
            ],
            ["Bank or provider", beneficiary.institution?.name ?? "—"],
            ["Display name", beneficiary.displayName],
            ["Name returned by provider", beneficiary.verifiedName ?? "—"],
            [
              "Verification",
              <StatusBadge key="verification" tone={verification.tone}>
                {verification.label}
              </StatusBadge>,
            ],
            ["Verified at", beneficiary.verifiedAt ? formatDateTime(beneficiary.verifiedAt) : "—"],
            ["Added by", beneficiary.createdBy?.name ?? "—"],
            ["Added", formatDateTime(beneficiary.createdAt)],
            ["Updated", formatDateTime(beneficiary.updatedAt)],
          ]}
        />
      </section>

      <section className="flex flex-col gap-3">
        <SectionTitle note={`${beneficiary.enquiries.length} recorded`}>
          Name enquiry history
        </SectionTitle>
        {beneficiary.enquiries.length ? (
          <ol className="flex flex-col divide-y divide-psp-divider rounded-[14px] border border-psp-line bg-white">
            {beneficiary.enquiries.map((enquiry) => {
              const look = statusLook(
                {
                  MATCH: { label: "Match", tone: "success" },
                  PARTIAL_MATCH: { label: "Partial match", tone: "warning" },
                  NO_MATCH: { label: "No match", tone: "danger" },
                  ACCOUNT_NOT_FOUND: { label: "Account not found", tone: "danger" },
                  ERROR: { label: "Error", tone: "danger" },
                },
                enquiry.result
              );
              return (
                <li key={enquiry.id} className="flex flex-wrap items-center gap-3 px-4 py-3.5">
                  <StatusBadge tone={look.tone}>{look.label}</StatusBadge>
                  <span className="font-semibold">
                    {enquiry.returnedName ?? "No name returned"}
                  </span>
                  {enquiry.matchScore !== null && (
                    <span className="text-[12.5px] text-psp-body">
                      Match score {enquiry.matchScore}%
                    </span>
                  )}
                  <span className="ml-auto text-[12.5px] text-psp-muted">
                    {enquiry.provider} · {formatDateTime(enquiry.requestedAt)}
                  </span>
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="rounded-[14px] border border-psp-line bg-white p-4 text-[13.5px] text-psp-body">
            No name enquiries have been run.
          </p>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <SectionTitle>Payouts</SectionTitle>
        <FieldGrid
          fields={[
            ["Payouts sent to this beneficiary", beneficiary.payouts.count],
            [
              "Most recent payout",
              beneficiary.payouts.lastAt ? formatDateTime(beneficiary.payouts.lastAt) : "None",
            ],
          ]}
        />
      </section>

      <ConfirmActionDialog
        open={enquiring}
        onClose={() => setEnquiring(false)}
        onStale={router.refresh}
        title={`Run a name enquiry for ${beneficiary.displayName}?`}
        effect={`The payout provider checks who owns ${beneficiary.destinationMasked}. A match marks this beneficiary as verified.`}
        confirmLabel="Run name enquiry"
        successMessage="Name enquiry completed"
        onConfirm={({ idempotencyKey }) =>
          nameEnquiryAction({
            publicId: beneficiary.publicId,
            updatedAt: beneficiary.updatedAt,
            idempotencyKey,
          })
        }
        onDone={(message) => {
          setEnquiring(false);
          done(message);
        }}
      />
      <ConfirmActionDialog
        open={changingStatus}
        onClose={() => setChangingStatus(false)}
        onStale={router.refresh}
        title={`${nextStatus === "DISABLED" ? "Disable" : "Re-enable"} ${beneficiary.displayName}?`}
        effect={
          nextStatus === "DISABLED"
            ? "New payouts can't use this beneficiary. Payouts already in flight will finish. The active settlement account must be replaced first."
            : "New payouts can use this beneficiary again. Its verification status will not change."
        }
        confirmLabel={nextStatus === "DISABLED" ? "Disable beneficiary" : "Re-enable beneficiary"}
        successMessage={
          nextStatus === "DISABLED" ? "Beneficiary disabled" : "Beneficiary re-enabled"
        }
        tone={nextStatus === "DISABLED" ? "danger" : "default"}
        reason={{ label: "Reason", placeholder: "Recorded in the audit log" }}
        onConfirm={({ reason, idempotencyKey }) =>
          setBeneficiaryStatusAction({
            publicId: beneficiary.publicId,
            status: nextStatus,
            reason: reason ?? "",
            updatedAt: beneficiary.updatedAt,
            idempotencyKey,
          })
        }
        onDone={(message) => {
          setChangingStatus(false);
          done(message);
        }}
      />
    </div>
  );
}
