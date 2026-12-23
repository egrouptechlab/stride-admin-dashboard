"use client";
import { useEffect, useId, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { BadgeCheck, CircleAlert, RefreshCw, ShieldOff, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { FormBanner } from "@/components/ui/form-banner";
import { StatusBadge } from "@/components/ui/status-badge";
import { HistoryTab } from "@/features/audit/components/history-tab";
import { DELIVERY_TARGETS, TARGET_NAMES, outcomeLook } from "@/features/reference/model";
import { formatDate } from "@/lib/format";
import { statusLook } from "@/lib/status";
import { cn } from "@/lib/utils";
import { decideKybAction } from "../../actions";
import {
  EFFECTIVE_LOOKS,
  KYB_LOOKS,
  STAGE_LOOKS,
  type MerchantOptions,
  type MerchantProfile,
} from "../../model";
import { resyncMerchantAction } from "../../resync-actions";
import { AddressesTab, OverviewTab, PeopleTab } from "./details-tabs";
import { DocumentsTab } from "./documents-tab";
import type {
  ApiClientView,
  CollectionSetup,
  MerchantUserView,
  PayoutSetup,
  AccessList,
} from "../../setup-model";
import { ApiKeysTab } from "./api-keys-tab";
import { CollectionTab } from "./collection-tab";
import { FeaturesTab } from "./features-tab";
import { PayoutTab } from "./payout-tab";
import { ServiceLinkTab } from "./service-link-tab";
import type { MerchantSyncResult, ServiceLink } from "../../service-links";
import { UsersTab } from "./users-tab";

/** Refresh every 3 s while a feature waits for its service, for two minutes at most. */
const SYNC_POLL_MS = 3000;
const SYNC_POLLS = 40;

export interface ProfileAccess {
  edit: boolean;
  review: boolean;
  approve: boolean;
  features: boolean;
  /** psp.fee.manage: collection fee plans (the CBO). */
  collectionFees: boolean;
  /** psp.payout.fee_manage: payout fee plans (the CBO). */
  payoutFees: boolean;
  /** psp.payout.view: opens the beneficiary register from the merchant profile. */
  payoutView: boolean;
  /** Identity mode: KYB documents may be recorded as test references (no storage yet). */
  testDocuments?: boolean;
  /** psp.collection.view: opens the merchant's collection setup screen. */
  collectionView?: boolean;
  /** Whether the History tab is offered: in identity mode it needs psp.audit.view. */
  history?: boolean;
  /** psp.payout.enable: switching payouts on or off (the CBO). */
  enablePayouts: boolean;
  /** psp.merchant.sync: an on-demand resync to Collection, Payout and Finance. */
  resync: boolean;
  /** The signed-in staff member, for the KYB maker-checker hint. */
  selfId: number;
}

/** What the setup and access tabs show (spec ONB-07 to ONB-10); null when it couldn't load. */
export interface ProfileSetup {
  collection: CollectionSetup | null;
  payout: PayoutSetup | null;
  users: AccessList<MerchantUserView> | null;
  apiClients: AccessList<ApiClientView> | null;
  /**
   * Identity mode only: the merchant's copy in each service, which owns its setup. null for a
   * service the viewer may not read.
   */
  links?: { collection: ServiceLink | null; payout: ServiceLink | null };
}

/**
 * One merchant across identity and the services (spec ONB-02): the effective status the way
 * identity computes it, the KYB decision when it is due, and tabs for its details, documents,
 * features and history.
 */
export function MerchantProfileView({
  profile,
  options,
  setup,
  can,
  identityMode = false,
  landing = { tab: "overview", notice: "" },
}: {
  profile: MerchantProfile;
  options: MerchantOptions;
  setup: ProfileSetup;
  can: ProfileAccess;
  identityMode?: boolean;
  /** The opening tab and notice; just after capture, Documents and checks (see landing.ts). */
  landing?: { tab: string; notice: string };
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [notice, setNotice] = useState(landing.notice);
  const [tab, setTab] = useState(landing.tab);
  const [syncResult, setSyncResult] = useState<MerchantSyncResult | null>(null);
  const [syncMessage, setSyncMessage] = useState("");
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncError, setSyncError] = useState("");
  // Drop ?captured=1 once shown, so a refresh or a shared link opens the profile plainly.
  const justCaptured = Boolean(landing.notice);
  useEffect(() => {
    if (justCaptured) router.replace(pathname, { scroll: false });
  }, [justCaptured, router, pathname]);
  const baseId = useId();
  const done = (message: string) => {
    setNotice(message);
    router.refresh();
  };
  async function resync() {
    setSyncBusy(true);
    setSyncError("");
    try {
      const reply = await resyncMerchantAction({
        merchantId: profile.id,
        idempotencyKey: crypto.randomUUID(),
      });
      if (!reply.success || !reply.result) {
        setSyncError(reply.message);
        return;
      }
      setSyncResult(reply.result);
      setSyncMessage(reply.message);
      // collectionLink/payoutLink are computed server-side; refresh so the Service Link tabs
      // below pick up the merchant this resync just sent. syncResult/syncBusy/syncError are
      // client state and survive the refresh, so the badges above stay put.
      router.refresh();
    } catch {
      setSyncError("Couldn't reach the portal. Check your connection and try again.");
    } finally {
      setSyncBusy(false);
    }
  }
  // A feature just switched on waits for its service; refresh until it has synced (rule 4), for
  // two minutes at most, then say so instead of polling a page left open all day.
  const waiting = !identityMode && profile.features.some((feature) => !feature.synced);
  const [syncSlow, setSyncSlow] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    let polls = 0;
    const timer = setInterval(() => {
      polls += 1;
      if (polls > SYNC_POLLS) {
        clearInterval(timer);
        setSyncSlow(true);
      } else router.refresh();
    }, SYNC_POLL_MS);
    return () => clearInterval(timer);
  }, [waiting, router]);

  const effective = statusLook(EFFECTIVE_LOOKS, profile.effectiveStatus);
  const stage = statusLook(STAGE_LOOKS, profile.stage);
  const tabs = [
    {
      id: "overview",
      label: "Overview",
      content: <OverviewTab profile={profile} options={options} canEdit={can.edit} onDone={done} />,
    },
    {
      id: "addresses",
      label: `Addresses (${profile.addresses.length})`,
      content: (
        <AddressesTab profile={profile} options={options} canEdit={can.edit} onDone={done} />
      ),
    },
    {
      id: "people",
      label: `People (${profile.people.length})`,
      content: <PeopleTab profile={profile} options={options} canEdit={can.edit} onDone={done} />,
    },
    {
      id: "documents",
      label: `Documents and checks (${profile.documents.length})`,
      content: (
        <DocumentsTab
          profile={profile}
          options={options}
          canUpload={can.edit && (!identityMode || Boolean(can.testDocuments))}
          canReview={can.review}
          identityMode={identityMode}
          onDone={done}
        />
      ),
    },
    {
      id: "features",
      label: "Products and features",
      content: (
        <FeaturesTab profile={profile} canManage={can.features} syncSlow={syncSlow} onDone={done} />
      ),
    },
    {
      id: "collection",
      label: "Collection",
      content: identityMode ? (
        <ServiceLinkTab
          profile={profile}
          link={setup.links?.collection ?? null}
          canOpen={Boolean(can.collectionView)}
          canResync={can.resync}
        />
      ) : (
        <CollectionTab
          profile={profile}
          setup={setup.collection}
          canEdit={can.edit}
          canManageFees={can.collectionFees}
          syncSlow={syncSlow}
          onDone={done}
        />
      ),
    },
    {
      id: "payout",
      label: "Payout",
      content: identityMode ? (
        <ServiceLinkTab
          profile={profile}
          link={setup.links?.payout ?? null}
          canOpen={can.payoutView}
          canResync={can.resync}
        />
      ) : (
        <PayoutTab
          profile={profile}
          setup={setup.payout}
          canEdit={can.edit}
          canManageFees={can.payoutFees}
          canEnable={can.enablePayouts}
          syncSlow={syncSlow}
          onDone={done}
        />
      ),
    },
    {
      id: "users",
      label: setup.users ? `Users (${setup.users.total})` : "Users",
      content: (
        <UsersTab
          profile={profile}
          users={setup.users}
          canEdit={can.edit}
          identityMode={identityMode}
          onDone={done}
        />
      ),
    },
    {
      id: "api-keys",
      label: setup.apiClients ? `API keys (${setup.apiClients.total})` : "API keys",
      content: (
        <ApiKeysTab profile={profile} clients={setup.apiClients} canEdit={can.edit} onDone={done} />
      ),
    },
    {
      id: "history",
      label: "History",
      content: (
        <HistoryTab key={profile.updatedAt} entityType="organisation" entityId={profile.id} />
      ),
    },
  ]
    // Identity has no feature route (ONB-06). History reads identity's audit log, which needs
    // psp.audit.view there.
    .filter(
      (item) =>
        (item.id !== "features" || !identityMode) &&
        (item.id !== "history" || can.history !== false)
    );

  return (
    <div className="flex flex-col gap-5">
      <FormBanner tone="success">{notice}</FormBanner>
      <section
        aria-label="Merchant"
        className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-psp-line surface-card p-5"
        style={{
          borderLeft: "4px solid var(--psp-workspace-onboarding)",
        }}
      >
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="font-heading text-figure font-bold text-psp-ink">{profile.tradingName}</h2>
          <p className="text-body text-psp-body">
            {profile.legalName}
            {profile.registrationNumber ? ` · ${profile.registrationNumber}` : ""}
            {profile.merchantCode ? ` · ${profile.merchantCode}` : ""}
          </p>
          <p className="text-note text-psp-muted">
            Captured {formatDate(profile.createdAt)}
            {profile.createdBy ? ` by ${profile.createdBy.name}` : ""}
            {profile.kybDecidedBy
              ? ` · KYB ${profile.kybStatus === "REJECTED" ? "rejected" : "approved"} ${formatDate(profile.kybDecidedBy.at)} by ${profile.kybDecidedBy.name}`
              : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge tone={effective.tone} dot>
            {effective.label}
          </StatusBadge>
          <StatusBadge tone={stage.tone}>{stage.label}</StatusBadge>
          {identityMode && can.resync && (
            <Button variant="outline" size="sm" disabled={syncBusy} onClick={() => void resync()}>
              <RefreshCw aria-hidden="true" />
              {syncBusy ? "Resyncing…" : "Resync"}
            </Button>
          )}
        </div>
      </section>

      {(syncError || syncResult) && (
        <div aria-live="polite" aria-atomic="true" className="flex flex-col gap-2">
          {syncError ? (
            <FormBanner tone="error">{syncError}</FormBanner>
          ) : (
            syncResult && (
              <>
                <FormBanner tone="success">{syncMessage}</FormBanner>
                <div className="flex flex-wrap items-center gap-2">
                  {DELIVERY_TARGETS.map((target) => {
                    const outcome = syncResult.results[target];
                    if (outcome === undefined) return null;
                    const look = outcomeLook(outcome);
                    return (
                      <StatusBadge key={target} tone={look.tone}>
                        {TARGET_NAMES[target]}: {look.label}
                      </StatusBadge>
                    );
                  })}
                </div>
              </>
            )
          )}
        </div>
      )}

      <KybPanel profile={profile} can={can} onDone={done} />

      <div>
        <div
          role="tablist"
          aria-label="Merchant sections"
          onKeyDown={(event) => {
            // The ARIA tabs pattern: arrows move between tabs, Home and End jump to the ends.
            const at = tabs.findIndex((item) => item.id === tab);
            const next =
              event.key === "ArrowRight"
                ? (at + 1) % tabs.length
                : event.key === "ArrowLeft"
                  ? (at - 1 + tabs.length) % tabs.length
                  : event.key === "Home"
                    ? 0
                    : event.key === "End"
                      ? tabs.length - 1
                      : -1;
            if (next < 0) return;
            event.preventDefault();
            setTab(tabs[next].id);
            document.getElementById(`${baseId}-${tabs[next].id}-tab`)?.focus();
          }}
          className="flex flex-wrap gap-1 border-b border-psp-line"
        >
          {tabs.map((item) => (
            <button
              key={item.id}
              id={`${baseId}-${item.id}-tab`}
              role="tab"
              type="button"
              aria-selected={tab === item.id}
              tabIndex={tab === item.id ? 0 : -1}
              aria-controls={`${baseId}-${item.id}-panel`}
              onClick={() => setTab(item.id)}
              className={cn(
                "-mb-px border-b-2 px-3.5 py-2.5 text-body font-semibold",
                tab === item.id
                  ? "border-psp-accent text-psp-accent-strong"
                  : "border-transparent text-psp-body hover:text-psp-ink"
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
        {tabs.map((item) => (
          <div
            key={item.id}
            id={`${baseId}-${item.id}-panel`}
            role="tabpanel"
            aria-labelledby={`${baseId}-${item.id}-tab`}
            hidden={tab !== item.id}
            className="pt-5"
          >
            {tab === item.id && item.content}
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * KYB status and decision (spec ONB-05). While KYB is pending, approvers see what still blocks
 * approval before the button; whoever captured the merchant sees that another approver decides.
 */
function KybPanel({
  profile,
  can,
  onDone,
}: {
  profile: MerchantProfile;
  can: ProfileAccess;
  onDone: (message: string) => void;
}) {
  const router = useRouter();
  const [pending, setPending] = useState<"APPROVE" | "REJECT" | null>(null);
  const kyb = statusLook(KYB_LOOKS, profile.kybStatus);
  const unreviewed = profile.documents.filter((doc) => doc.status === "UPLOADED").length;
  const latest = new Map<string, (typeof profile.checks)[number]>();
  for (const check of profile.checks) {
    const key = `${check.subjectType}:${check.subjectId}`;
    if (!latest.has(key)) latest.set(key, check);
  }
  const failing = [...latest.values()].filter((check) => check.result !== "PASS");
  const blockers = [
    ...(unreviewed ? [`${unreviewed} document${unreviewed === 1 ? "" : "s"} still to review`] : []),
    ...failing.map(
      (check) => `${check.subjectName}: latest check is ${check.result.toLowerCase()}`
    ),
  ];
  const captured = profile.createdBy?.id === can.selfId;

  if (profile.kybStatus !== "PENDING")
    return (
      <section
        aria-label="KYB"
        className="flex items-start gap-3 rounded-xl border border-psp-line surface-card px-5 py-4"
      >
        {profile.kybStatus === "ACTIVE" ? (
          <BadgeCheck aria-hidden="true" className="mt-0.5 shrink-0 text-psp-success" />
        ) : (
          <XCircle aria-hidden="true" className="mt-0.5 shrink-0 text-psp-danger" />
        )}
        <div>
          <StatusBadge tone={kyb.tone}>{kyb.label}</StatusBadge>
          {profile.kybStatusDescription && (
            <p className="mt-1.5 text-body text-psp-body">{profile.kybStatusDescription}</p>
          )}
        </div>
      </section>
    );

  return (
    <section
      aria-label="KYB decision"
      className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-psp-warning-line bg-psp-warning-soft px-5 py-4"
    >
      <div className="flex min-w-0 flex-col gap-1.5">
        <p className="font-semibold text-psp-ink">KYB decision pending</p>
        {blockers.length ? (
          <ul className="flex flex-col gap-1 text-body text-psp-warning">
            {blockers.map((blocker) => (
              <li key={blocker} className="flex items-center gap-1.5">
                <CircleAlert size={15} aria-hidden="true" className="shrink-0" />
                {blocker}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-body text-psp-body">
            Every document is reviewed and every subject&apos;s latest check passed.
          </p>
        )}
      </div>
      {can.approve &&
        (captured ? (
          <p className="flex max-w-[360px] items-start gap-1.5 text-note text-psp-body">
            <ShieldOff size={15} aria-hidden="true" className="mt-0.5 shrink-0" />
            You captured this merchant, so another approver decides its KYB.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setPending("REJECT")}>
              Reject KYB
            </Button>
            <Button
              onClick={() => setPending("APPROVE")}
              disabled={blockers.length > 0}
              title={blockers.length ? "Resolve the items listed first" : undefined}
            >
              Approve KYB
            </Button>
          </div>
        ))}
      <ConfirmActionDialog
        onStale={router.refresh}
        open={pending === "APPROVE"}
        onClose={() => setPending(null)}
        question={`Approve KYB for ${profile.tradingName}?`}
        effect={`${profile.legalName} becomes active, and its PSP features can then be switched on.`}
        confirmLabel="Approve KYB"
        successMessage={`KYB approved for ${profile.tradingName}`}
        onConfirm={({ idempotencyKey }) =>
          decideKybAction({
            merchantId: profile.id,
            decision: "APPROVE",
            updatedAt: profile.updatedAt,
            idempotencyKey,
          })
        }
        onDone={(message) => {
          setPending(null);
          onDone(message);
        }}
      />
      <ConfirmActionDialog
        onStale={router.refresh}
        open={pending === "REJECT"}
        onClose={() => setPending(null)}
        question={`Reject KYB for ${profile.tradingName}?`}
        effect="The merchant can't go live. The reason is recorded on the merchant and in the audit log."
        confirmLabel="Reject KYB"
        successMessage={`KYB rejected for ${profile.tradingName}`}
        tone="danger"
        reason={{
          label: "Reason",
          placeholder: "e.g. The registry name doesn't match the certificate",
        }}
        onConfirm={({ reason, idempotencyKey }) =>
          decideKybAction({
            merchantId: profile.id,
            decision: "REJECT",
            reason,
            updatedAt: profile.updatedAt,
            idempotencyKey,
          })
        }
        onDone={(message) => {
          setPending(null);
          onDone(message);
        }}
      />
    </section>
  );
}
