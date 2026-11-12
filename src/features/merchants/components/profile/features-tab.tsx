"use client";
import { useState } from "react";
import { ArrowDownToLine, ArrowUpFromLine, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { SectionTitle } from "@/components/ui/record-parts";
import { StatusBadge } from "@/components/ui/status-badge";
import { statusLook } from "@/lib/status";
import { changeFeatureAction } from "../../actions";
import { FEATURE_LOOKS, FEATURE_NAMES, type MerchantProfile } from "../../model";

type Done = (message: string) => void;
type Change = { feature: "COLLECTION" | "PAYOUT"; action: "ENABLE" | "SUSPEND" | "REACTIVATE" };

const FEATURES = [
  {
    feature: "COLLECTION",
    icon: ArrowDownToLine,
    purpose: "Take payments from customers through shared paybills and pushes.",
  },
  {
    feature: "PAYOUT",
    icon: ArrowUpFromLine,
    purpose: "Send money out to mobile money, banks, tills and paybills.",
  },
] as const;

/**
 * PSP features (spec ONB-06): collection and payout, switched on after KYB approval and suspended
 * or reactivated with a reason. A new feature waits for its service to pick the merchant up; until
 * then its setup can't start, and the page refreshes itself.
 */
export function FeaturesTab({
  profile,
  canManage,
  syncSlow = false,
  onDone,
}: {
  profile: MerchantProfile;
  canManage: boolean;
  /** Still not synced after the page stopped polling. */
  syncSlow?: boolean;
  onDone: Done;
}) {
  const [change, setChange] = useState<Change | null>(null);
  const approved = profile.kybStatus === "ACTIVE" && profile.status === "ACTIVE";
  const name = change ? FEATURE_NAMES[change.feature] : "";
  const effects: Record<Change["action"], string> = {
    ENABLE: `${name} is switched on for ${profile.tradingName}. Identity publishes the merchant, and the ${name.toLowerCase()} service picks it up shortly; setup starts then.`,
    SUSPEND: `${profile.tradingName} can't start new ${name.toLowerCase()} transactions. Ones already in flight complete.`,
    REACTIVATE: `${profile.tradingName} can start ${name.toLowerCase()} transactions again.`,
  };
  const labels: Record<Change["action"], string> = {
    ENABLE: `Switch on ${name.toLowerCase()}`,
    SUSPEND: `Suspend ${name.toLowerCase()}`,
    REACTIVATE: `Reactivate ${name.toLowerCase()}`,
  };

  return (
    <div className="flex flex-col gap-3">
      <SectionTitle>Products and features</SectionTitle>
      {!approved && (
        <p className="rounded-[12px] border border-psp-line bg-psp-surface px-4 py-3 text-[13.5px] text-psp-body">
          Features can be switched on once KYB is approved and the merchant is active.
        </p>
      )}
      <ul className="grid gap-3 md:grid-cols-2">
        {FEATURES.map(({ feature, icon: Icon, purpose }) => {
          const row = profile.features.find((item) => item.feature === feature);
          const look = row ? statusLook(FEATURE_LOOKS, row.status) : null;
          return (
            <li
              key={feature}
              className="flex flex-col gap-3 rounded-[14px] border border-psp-line bg-white p-4"
            >
              <div className="flex items-start gap-3">
                <span
                  aria-hidden="true"
                  className="flex size-10 shrink-0 items-center justify-center rounded-[12px] bg-psp-brand-soft text-primary"
                >
                  <Icon size={20} />
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <p className="flex flex-wrap items-center gap-2 font-semibold text-psp-ink">
                    {FEATURE_NAMES[feature]}
                    {look ? (
                      <StatusBadge tone={look.tone}>{look.label}</StatusBadge>
                    ) : (
                      <StatusBadge tone="neutral">Off</StatusBadge>
                    )}
                    {row && !row.synced && (
                      <StatusBadge tone="info">
                        <Loader2
                          size={12}
                          aria-hidden="true"
                          className="animate-spin motion-reduce:animate-none"
                        />
                        Waiting for sync
                      </StatusBadge>
                    )}
                  </p>
                  <p className="text-[13px] text-psp-body">{purpose}</p>
                  {row?.statusDescription && (
                    <p className="text-[13px] text-psp-muted">Reason: {row.statusDescription}</p>
                  )}
                  {row && !row.synced && (
                    <p className="text-[12.5px] text-psp-muted">
                      The {FEATURE_NAMES[feature].toLowerCase()} service hasn&apos;t picked the
                      merchant up yet.{" "}
                      {syncSlow
                        ? "It's taking longer than usual: refresh the page later, or check with the platform team."
                        : "This page updates when it does."}
                    </p>
                  )}
                </div>
              </div>
              {canManage && approved && (
                <div className="flex justify-end">
                  {!row && (
                    <Button size="sm" onClick={() => setChange({ feature, action: "ENABLE" })}>
                      Switch on
                    </Button>
                  )}
                  {row?.status === "ACTIVE" && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setChange({ feature, action: "SUSPEND" })}
                    >
                      Suspend
                    </Button>
                  )}
                  {row?.status === "SUSPENDED" && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setChange({ feature, action: "REACTIVATE" })}
                    >
                      Reactivate
                    </Button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <ConfirmActionDialog
        open={change !== null}
        onClose={() => setChange(null)}
        title={change ? `${labels[change.action]}?` : ""}
        effect={change ? effects[change.action] : ""}
        confirmLabel={change ? labels[change.action] : ""}
        successMessage={
          change
            ? `${name} ${change.action === "ENABLE" ? "switched on" : change.action === "SUSPEND" ? "suspended" : "reactivated"}`
            : ""
        }
        tone={change?.action === "SUSPEND" ? "danger" : "default"}
        reason={
          change && change.action !== "ENABLE"
            ? { label: "Reason", placeholder: "Recorded on the feature and in the audit log" }
            : undefined
        }
        onConfirm={({ reason, idempotencyKey }) =>
          changeFeatureAction({
            merchantId: profile.id,
            feature: change?.feature,
            action: change?.action,
            reason,
            idempotencyKey,
          })
        }
        onDone={(message) => {
          setChange(null);
          onDone(message);
        }}
      />
    </div>
  );
}
