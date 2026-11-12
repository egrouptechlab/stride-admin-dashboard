"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Ban, Building, CircleCheck, Landmark, PlayCircle } from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { toolbarSelectClass } from "@/components/data-table/list-toolbar";
import { Pagination } from "@/components/data-table/pagination";
import { RegisterLayout } from "@/components/data-table/register-layout";
import { useClientPaging } from "@/components/data-table/use-client-paging";
import { RowActions } from "@/components/data-table/row-actions";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { FormBanner } from "@/components/ui/form-banner";
import { titleCase } from "@/lib/format";
import { formatDateTime } from "@/lib/time";
import { setPaybillStatusAction, setProviderStatusAction } from "../provider-actions";
import { ENABLED_LOOKS, type PaybillView, type ProviderView } from "../model";
import { takesPushes } from "../providers";
import { Status } from "./parts";

type Row = { provider: ProviderView; paybill: PaybillView | null };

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

  const [search, setSearch] = useState("");
  const [providerId, setProviderId] = useState("");
  const [pushes, setPushes] = useState("");
  // One row per paybill; a provider with no paybills yet still gets a row, so it can be managed.
  const rows = providers.flatMap((provider): Row[] =>
    provider.paybills.length
      ? provider.paybills.map((paybill) => ({ provider, paybill }))
      : [{ provider, paybill: null }]
  );
  const text = search.trim().toLowerCase();
  const shown = rows.filter(
    ({ provider, paybill }) =>
      (!providerId || String(provider.id) === providerId) &&
      (!pushes || (paybill !== null && takesPushes(provider, paybill).ok) === (pushes === "yes")) &&
      (!text ||
        [provider.name, provider.code, paybill?.shortcode, paybill?.name].some((value) =>
          value?.toLowerCase().includes(text)
        ))
  );
  const { pageRows, pager, resetPage } = useClientPaging(shown, 25);

  const columns: DataColumn<Row>[] = [
    {
      id: "provider",
      header: "Provider",
      cell: ({ provider }) => (
        <span className="flex flex-col items-start gap-1">
          <span className="font-semibold whitespace-nowrap">{provider.name}</span>
          <span className="text-[12.5px] whitespace-nowrap text-psp-body">
            <span className="font-mono">{provider.code}</span> · {provider.countryCode}
          </span>
          {provider.status !== "ACTIVE" && (
            <Status
              looks={ENABLED_LOOKS}
              value={provider.status}
              description={provider.statusDescription}
            />
          )}
        </span>
      ),
    },
    {
      id: "paybill",
      header: "Paybill",
      cell: ({ paybill }) =>
        paybill ? (
          <span className="flex flex-col">
            <span className="font-mono text-[13px] font-semibold">{paybill.shortcode}</span>
            <span className="text-[12.5px] whitespace-nowrap text-psp-body">{paybill.name}</span>
          </span>
        ) : (
          <span className="text-[13px] text-psp-muted">No paybills yet</span>
        ),
    },
    {
      id: "type",
      header: "Type",
      cell: ({ paybill }) => (paybill ? titleCase(paybill.accountType) : "—"),
    },
    { id: "currency", header: "Currency", cell: ({ paybill }) => paybill?.currency ?? "—" },
    {
      id: "status",
      header: "Paybill status",
      cell: ({ paybill }) =>
        paybill ? (
          <Status
            looks={ENABLED_LOOKS}
            value={paybill.status}
            description={paybill.statusDescription}
          />
        ) : (
          "—"
        ),
    },
    {
      id: "pushes",
      header: "New pushes",
      cell: ({ provider, paybill }) => {
        if (!paybill) return "—";
        const state = takesPushes(provider, paybill);
        return state.ok ? (
          <span className="font-semibold whitespace-nowrap text-psp-success">Taking pushes</span>
        ) : (
          <span className="text-psp-body">{state.why}</span>
        );
      },
    },
    {
      id: "merchants",
      header: "Linked merchants",
      className: "text-right",
      cell: ({ paybill }) => paybill?.linkedMerchants ?? "—",
    },
    {
      id: "length",
      header: "Reference length",
      className: "text-right",
      cell: ({ paybill }) =>
        !paybill
          ? "—"
          : paybill.referenceCodeLength
            ? `${paybill.referenceCodeLength} digits`
            : "None issued",
    },
    {
      id: "updated",
      header: "Last changed",
      cell: ({ provider, paybill }) => (
        <span className="whitespace-nowrap">{formatDateTime((paybill ?? provider).updatedAt)}</span>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-5">
      <p className="text-[13.5px] text-psp-body">
        Disabling a provider or a paybill stops new pushes through it. Payments already sent are
        still received and matched. Credentials, endpoints and limits are configuration and
        aren&apos;t shown here.
      </p>
      <RegisterLayout
        stats={[
          { icon: Building, value: providers.length, label: "Providers" },
          { icon: Landmark, value: paybills.length, label: "Paybills" },
          { icon: CircleCheck, value: live, label: "Taking new pushes", tone: "success" },
          {
            icon: Ban,
            value: paybills.length - live,
            label: "Not taking pushes",
            tone: "neutral",
          },
        ]}
        banner={<FormBanner tone="success">{notice}</FormBanner>}
        toolbar={{
          search: {
            value: search,
            onChange: (value) => {
              setSearch(value);
              resetPage();
            },
            label: "Search providers and paybills",
            placeholder: "Search by provider, shortcode or paybill name",
          },
          filters: (
            <>
              <label>
                <span className="sr-only">Provider</span>
                <select
                  className={toolbarSelectClass}
                  value={providerId}
                  onChange={(event) => {
                    setProviderId(event.target.value);
                    resetPage();
                  }}
                >
                  <option value="">All providers</option>
                  {providers.map((provider) => (
                    <option key={provider.id} value={provider.id}>
                      {provider.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className="sr-only">New pushes</span>
                <select
                  className={toolbarSelectClass}
                  value={pushes}
                  onChange={(event) => {
                    setPushes(event.target.value);
                    resetPage();
                  }}
                >
                  <option value="">Taking pushes or not</option>
                  <option value="yes">Taking new pushes</option>
                  <option value="no">Not taking pushes</option>
                </select>
              </label>
            </>
          ),
        }}
        table={
          <DataTable
            framed={false}
            look="modern"
            label="Providers and paybills"
            columns={columns}
            rows={pageRows}
            getRowId={({ provider, paybill }) =>
              paybill ? `paybill-${paybill.id}` : `provider-${provider.id}`
            }
            filtered={Boolean(text || providerId || pushes)}
            rowActions={
              canManage
                ? ({ provider, paybill }) => (
                    <RowActions
                      label={paybill ? `Paybill ${paybill.shortcode}` : provider.name}
                      actions={[
                        ...(paybill
                          ? [
                              {
                                label:
                                  paybill.status === "ACTIVE"
                                    ? "Disable paybill"
                                    : "Re-enable paybill",
                                icon: paybill.status === "ACTIVE" ? Ban : PlayCircle,
                                destructive: paybill.status === "ACTIVE",
                                onSelect: () =>
                                  setChange({
                                    kind: "paybill",
                                    target: paybill,
                                    provider,
                                    to: toggleTo(paybill.status),
                                  }),
                              },
                            ]
                          : []),
                        {
                          label: `${provider.status === "ACTIVE" ? "Disable" : "Re-enable"} ${provider.name}`,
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
                  )
                : undefined
            }
          />
        }
        pagination={
          shown.length > 25 ? (
            <Pagination layout="centered" {...pager} hint="One row per paybill" />
          ) : undefined
        }
      />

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
