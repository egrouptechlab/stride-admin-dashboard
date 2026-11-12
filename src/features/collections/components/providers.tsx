"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Ban, Building, CircleCheck, Landmark, PlayCircle } from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { ListStats } from "@/components/data-table/list-stats";
import { RowActions } from "@/components/data-table/row-actions";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { FormBanner } from "@/components/ui/form-banner";
import { titleCase } from "@/lib/format";
import { formatDateTime } from "@/lib/time";
import { setPaybillStatusAction, setProviderStatusAction } from "../provider-actions";
import { ENABLED_LOOKS, type PaybillView, type ProviderView } from "../model";
import { takesPushes } from "../providers";
import { Status } from "./parts";

type Change =
  | { kind: "provider"; target: ProviderView; to: "ACTIVE" | "DISABLED" }
  | { kind: "paybill"; target: PaybillView; provider: ProviderView; to: "ACTIVE" | "DISABLED" };

const toggleTo = (status: string) =>
  (status === "ACTIVE" ? "DISABLED" : "ACTIVE") as "ACTIVE" | "DISABLED";

/**
 * COL-06: every provider and its paybills, with linked merchants and the reference-code length in
 * use. Supervisors disable or re-enable either, with a reason. Credentials are never shown here.
 */
export function ProvidersPage({
  providers,
  canManage,
}: {
  providers: ProviderView[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [change, setChange] = useState<Change | null>(null);
  const [notice, setNotice] = useState("");
  const paybills = providers.flatMap((provider) =>
    provider.paybills.map((paybill) => ({ provider, paybill }))
  );
  const live = paybills.filter(({ provider, paybill }) => takesPushes(provider, paybill).ok).length;

  const columns = (provider: ProviderView): DataColumn<PaybillView>[] => [
    {
      id: "paybill",
      header: "Paybill",
      cell: (row) => (
        <span className="flex flex-col">
          <span className="font-mono text-[13px] font-semibold">{row.shortcode}</span>
          <span className="text-[12.5px] text-psp-body">{row.name}</span>
        </span>
      ),
    },
    { id: "type", header: "Type", cell: (row) => titleCase(row.accountType) },
    { id: "currency", header: "Currency", cell: (row) => row.currency },
    {
      id: "status",
      header: "Status",
      cell: (row) => (
        <Status looks={ENABLED_LOOKS} value={row.status} description={row.statusDescription} />
      ),
    },
    {
      id: "pushes",
      header: "New pushes",
      cell: (row) => {
        const state = takesPushes(provider, row);
        return state.ok ? (
          <span className="font-semibold text-psp-success">Taking pushes</span>
        ) : (
          <span className="text-psp-body">{state.why}</span>
        );
      },
    },
    {
      id: "merchants",
      header: "Linked merchants",
      className: "text-right",
      cell: (row) => row.linkedMerchants,
    },
    {
      id: "length",
      header: "Reference length",
      className: "text-right",
      cell: (row) =>
        row.referenceCodeLength ? `${row.referenceCodeLength} digits` : "None issued",
    },
    {
      id: "updated",
      header: "Last changed",
      cell: (row) => <span className="whitespace-nowrap">{formatDateTime(row.updatedAt)}</span>,
    },
  ];

  return (
    <div className="flex flex-col gap-5">
      <ListStats
        items={[
          { icon: Building, value: providers.length, label: "Providers" },
          { icon: Landmark, value: paybills.length, label: "Paybills" },
          { icon: CircleCheck, value: live, label: "Taking new pushes", tone: "success" },
          { icon: Ban, value: paybills.length - live, label: "Not taking pushes", tone: "neutral" },
        ]}
      />
      <FormBanner tone="success">{notice}</FormBanner>
      <p className="text-[13.5px] text-psp-body">
        Disabling a provider or a paybill stops new pushes through it. Payments already sent are
        still received and matched. Credentials, endpoints and limits are configuration and
        aren&apos;t shown here.
      </p>
      {providers.map((provider) => (
        <section
          key={provider.id}
          aria-label={provider.name}
          className="card-shade overflow-hidden rounded-2xl border border-psp-line bg-white"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-psp-divider px-5 py-4">
            <div className="flex min-w-0 flex-col gap-0.5">
              <h2 className="font-heading text-lg font-bold text-psp-ink">{provider.name}</h2>
              <p className="text-[12.5px] text-psp-body">
                <span className="font-mono">{provider.code}</span> ·{" "}
                {titleCase(provider.providerType)} · {provider.countryCode}
              </p>
            </div>
            <span className="flex items-center gap-3">
              <Status
                looks={ENABLED_LOOKS}
                value={provider.status}
                description={provider.statusDescription}
              />
              {canManage && (
                <RowActions
                  label={provider.name}
                  actions={[
                    {
                      label:
                        provider.status === "ACTIVE" ? "Disable provider" : "Re-enable provider",
                      icon: provider.status === "ACTIVE" ? Ban : PlayCircle,
                      destructive: provider.status === "ACTIVE",
                      onSelect: () =>
                        setChange({
                          kind: "provider",
                          target: provider,
                          to: toggleTo(provider.status),
                        }),
                    },
                  ]}
                />
              )}
            </span>
          </div>
          <DataTable
            framed={false}
            look="modern"
            label={`${provider.name} paybills`}
            columns={columns(provider)}
            rows={provider.paybills}
            getRowId={(row) => row.id}
            rowActions={
              canManage
                ? (row) => (
                    <RowActions
                      label={`Paybill ${row.shortcode}`}
                      actions={[
                        {
                          label: row.status === "ACTIVE" ? "Disable paybill" : "Re-enable paybill",
                          icon: row.status === "ACTIVE" ? Ban : PlayCircle,
                          destructive: row.status === "ACTIVE",
                          onSelect: () =>
                            setChange({
                              kind: "paybill",
                              target: row,
                              provider,
                              to: toggleTo(row.status),
                            }),
                        },
                      ]}
                    />
                  )
                : undefined
            }
          />
        </section>
      ))}

      <ConfirmActionDialog
        open={change !== null}
        onClose={() => setChange(null)}
        onStale={router.refresh}
        title={
          change
            ? `${change.to === "DISABLED" ? "Disable" : "Re-enable"} ${
                change.kind === "provider"
                  ? change.target.name
                  : `paybill ${change.target.shortcode}`
              }?`
            : ""
        }
        effect={
          change?.to === "DISABLED"
            ? change.kind === "provider"
              ? `No new pushes go through ${change.target.name} on any of its ${change.target.paybills.length} paybills. Payments already sent are still received and matched.`
              : `No new pushes go through paybill ${change.target.shortcode} (${change.target.linkedMerchants} linked merchants). Payments already sent are still received and matched.`
            : change?.kind === "paybill" && change.provider.status !== "ACTIVE"
              ? `The paybill is re-enabled, but takes no pushes until ${change.provider.name} is re-enabled too.`
              : "New pushes go through it again."
        }
        confirmLabel={change?.to === "DISABLED" ? "Disable" : "Re-enable"}
        successMessage={change?.to === "DISABLED" ? "Disabled" : "Re-enabled"}
        tone={change?.to === "DISABLED" ? "danger" : "default"}
        reason={{
          label: "Reason",
          placeholder:
            change?.to === "DISABLED"
              ? "e.g. Provider maintenance tonight"
              : "e.g. Maintenance finished",
        }}
        onConfirm={({ reason, idempotencyKey }) => {
          if (!change) return Promise.resolve({ success: false, message: "Nothing to change" });
          const body = {
            id: change.target.id,
            status: change.to,
            reason,
            // The version now shown: after a refused stale edit the page holds the fresh row.
            updatedAt:
              (change.kind === "provider"
                ? providers.find((row) => row.id === change.target.id)
                : paybills.find(({ paybill }) => paybill.id === change.target.id)?.paybill
              )?.updatedAt ?? change.target.updatedAt,
            idempotencyKey,
          };
          return change.kind === "provider"
            ? setProviderStatusAction(body)
            : setPaybillStatusAction(body);
        }}
        onDone={(message) => {
          setChange(null);
          setNotice(message);
          router.refresh();
        }}
      />
    </div>
  );
}
