"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { Ban, CircleCheck, Pencil } from "lucide-react";
import { RowActions } from "@/components/data-table/row-actions";
import { Button } from "@/components/ui/button";
import { ActionDialog } from "@/components/ui/action-dialog";
import { AlertBanner } from "@/components/ui/alert-banner";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { fieldProps } from "@/components/ui/field-error";
import { FormField } from "@/components/ui/form-field";
import { MaskedValue } from "@/components/ui/masked-value";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatMoney } from "@/lib/money";
import { labelOf } from "../model";
import {
  DESTINATION_TYPE_LABELS,
  FUNDING_ACCOUNT_TYPE_LABELS,
  RAIL_LABELS,
  type PayoutRoute,
  type PayoutRoutePage,
  type PayoutRoutePreview,
  type PayoutRoutingAccount,
  type PayoutRoutingOptions,
  type PayoutRoutingProvider,
} from "../model";
import {
  createPayoutRouteAction,
  previewPayoutRouteAction,
  setPayoutFundingAccountStatusAction,
  setPayoutProviderStatusAction,
  updatePayoutRouteAction,
} from "../routing-actions";
import { useActionSubmit } from "@/components/ui/use-action-submit";
import { useSubmissionKey } from "@/components/ui/use-submission-key";

type Props = {
  initial: PayoutRoutePage;
  options: PayoutRoutingOptions;
};

type RouteDraft = {
  countryCode: string;
  destinationType: string;
  rail: string;
  destinationProviderId: number | null;
  payoutAccountId: number;
  minAmount: string;
  maxAmount: string;
  priority: number;
  active: boolean;
};

type StatusTarget =
  | { kind: "account"; item: PayoutRoutingAccount }
  | { kind: "provider"; item: PayoutRoutingProvider };

const RAILS_BY_DESTINATION: Record<string, readonly string[]> = {
  MOBILE_MONEY: ["MOBILE_MONEY"],
  BANK_ACCOUNT: ["PESALINK", "BANK_EFT", "RTGS"],
  PESALINK_PHONE: ["PESALINK"],
  TILL: ["B2B"],
  PAYBILL: ["B2B"],
};

function routeColumns(options: PayoutRoutingOptions): DataColumn<PayoutRoute>[] {
  return [
    {
      id: "destination",
      header: "Destination",
      cell: (route) => (
        <span className="flex flex-col gap-1">
          <span className="font-semibold">
            {labelOf(DESTINATION_TYPE_LABELS, route.destinationType)}
          </span>
          <span className="text-note text-psp-body">{route.countryCode}</span>
        </span>
      ),
    },
    {
      id: "provider",
      header: "Destination provider",
      cell: (route) => {
        const provider = options.providers.find((item) => item.id === route.destinationProviderId);
        return route.destinationProvider ? (
          <span className="flex flex-col items-start gap-1">
            <span>{route.destinationProvider.name}</span>
            {provider && <ResourceStatus status={provider.status} />}
          </span>
        ) : (
          "Any provider"
        );
      },
    },
    {
      id: "rail",
      header: "Rail",
      cell: (route) => labelOf(RAIL_LABELS, route.rail),
    },
    {
      id: "account",
      header: "Funding account",
      cell: (route) => (
        <span className="flex flex-col items-start gap-1">
          <span className="font-semibold">{route.payoutAccount.name}</span>
          <MaskedValue value={route.payoutAccount.identifierMasked} />
          <ResourceStatus status={route.payoutAccount.status} />
        </span>
      ),
    },
    {
      id: "amount",
      header: "Amount band",
      className: "text-right tabular-nums",
      cell: (route) => (
        <span className="whitespace-nowrap">
          {formatMoney(route.minAmount, route.payoutAccount.currency)} –{" "}
          {formatMoney(route.maxAmount, route.payoutAccount.currency)}
        </span>
      ),
    },
    {
      id: "priority",
      header: "Priority",
      className: "text-right tabular-nums",
      cell: (route) => route.priority,
    },
    {
      id: "status",
      header: "Status",
      cell: (route) => {
        const accountProviderActive = options.providers.some(
          (provider) =>
            provider.id === route.payoutAccount.provider.id && provider.status === "ACTIVE"
        );
        const destinationProviderActive =
          route.destinationProviderId === null ||
          options.providers.some(
            (provider) =>
              provider.id === route.destinationProviderId && provider.status === "ACTIVE"
          );
        const usable =
          route.payoutAccount.status === "ACTIVE" &&
          accountProviderActive &&
          destinationProviderActive;
        return (
          <StatusBadge tone={!route.active ? "neutral" : usable ? "success" : "warning"} dot>
            {!route.active ? "Inactive" : usable ? "Active" : "Excluded"}
          </StatusBadge>
        );
      },
    },
  ];
}

export function RoutingRegister({ initial, options }: Props) {
  const router = useRouter();
  const [editing, setEditing] = useState<PayoutRoute | null | undefined>(undefined);
  const [statusTarget, setStatusTarget] = useState<StatusTarget | null>(null);
  const [notice, setNotice] = useState("");

  function changed(message: string) {
    setNotice(message);
    setEditing(undefined);
    setStatusTarget(null);
    router.refresh();
  }

  function refreshedAfterStale() {
    setNotice(
      "Changed by someone else. The latest routing data is shown; review it before trying again. (STALE_VERSION)"
    );
    setEditing(undefined);
    setStatusTarget(null);
    router.refresh();
  }

  const providerColumns: DataColumn<PayoutRoutingProvider>[] = [
    {
      id: "provider",
      header: "Provider",
      cell: (provider) => (
        <span className="flex flex-col gap-1">
          <span className="font-semibold">{provider.name}</span>
          <span className="text-note text-psp-body">
            {provider.code} · {provider.providerType} · {provider.countryCode}
          </span>
        </span>
      ),
    },
    {
      id: "status",
      header: "Status",
      cell: (provider) => <ResourceStatus status={provider.status} />,
    },
  ];

  const accountColumns: DataColumn<PayoutRoutingAccount>[] = [
    {
      id: "account",
      header: "Funding account",
      cell: (account) => (
        <span className="flex flex-col gap-1">
          <span className="font-semibold">{account.name}</span>
          <span className="text-note text-psp-body">
            {account.provider.name} · {labelOf(FUNDING_ACCOUNT_TYPE_LABELS, account.accountType)} ·{" "}
            {account.currency}
          </span>
          <MaskedValue value={account.identifierMasked} />
        </span>
      ),
    },
    {
      id: "status",
      header: "Status",
      cell: (account) => <ResourceStatus status={account.status} />,
    },
  ];

  const bankColumns = [
    {
      id: "bank",
      header: "Bank",
      cell: (bank: PayoutRoutingOptions["banks"][number]) => (
        <span className="flex flex-col gap-1">
          <span className="font-semibold">{bank.name}</span>
          <span className="text-note text-psp-body">
            {bank.code} · {bank.countryCode}
          </span>
        </span>
      ),
    },
    {
      id: "pesalink",
      header: "PesaLink",
      cell: (bank: PayoutRoutingOptions["banks"][number]) => (
        <RailCapability enabled={bank.pesalinkEnabled} />
      ),
    },
    {
      id: "eft",
      header: "Bank EFT",
      cell: (bank: PayoutRoutingOptions["banks"][number]) => (
        <RailCapability enabled={bank.eftEnabled} />
      ),
    },
    {
      id: "status",
      header: "Status",
      cell: (bank: PayoutRoutingOptions["banks"][number]) => (
        <ResourceStatus status={bank.status} />
      ),
    },
  ] satisfies DataColumn<PayoutRoutingOptions["banks"][number]>[];

  const routeActions = (route: PayoutRoute) => (
    <RowActions
      label={`route ${route.id}`}
      actions={[{ label: "Edit route", icon: Pencil, onSelect: () => setEditing(route) }]}
    />
  );
  const resourceActions = (target: StatusTarget) => {
    const active = target.item.status === "ACTIVE";
    return (
      <RowActions
        label={`${target.kind} ${target.item.id}`}
        actions={[
          {
            label: active ? "Disable" : "Enable",
            icon: active ? Ban : CircleCheck,
            destructive: active,
            onSelect: () => setStatusTarget(target),
          },
        ]}
      />
    );
  };

  return (
    <div className="flex flex-col gap-6">
      {notice && <AlertBanner tone="info">{notice}</AlertBanner>}
      <p className="text-body text-psp-body">
        Route selection and previews are calculated by the payout service. Disabling a provider or
        funding account affects previews and new payouts, not payouts already submitted.
      </p>
      <RoutePreview options={options} />
      <section aria-labelledby="routes-heading" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="routes-heading" className="text-heading font-semibold">
              Payout routes
            </h2>
            <p className="text-body text-psp-body">Inactive routes remain configured.</p>
          </div>
          <Button type="button" variant="accent" onClick={() => setEditing(null)}>
            Add route
          </Button>
        </div>
        <DataTable
          columns={routeColumns(options)}
          rows={initial.items}
          getRowId={(route) => route.id}
          label="Payout routes"
          look="modern"
          rowActions={routeActions}
        />
      </section>
      <section aria-labelledby="providers-heading" className="flex flex-col gap-3">
        <div>
          <h2 id="providers-heading" className="text-heading font-semibold">
            Payout providers
          </h2>
          <p className="text-body text-psp-body">
            Status changes require a reason and are recorded in the audit history.
          </p>
        </div>
        <DataTable
          columns={providerColumns}
          rows={options.providers}
          getRowId={(provider) => provider.id}
          label="Payout providers"
          look="modern"
          rowActions={(provider) => resourceActions({ kind: "provider", item: provider })}
        />
      </section>
      <section aria-labelledby="accounts-heading" className="flex flex-col gap-3">
        <div>
          <h2 id="accounts-heading" className="text-heading font-semibold">
            Funding accounts
          </h2>
          <p className="text-body text-psp-body">
            Account identifiers stay masked. Status changes keep route definitions intact.
          </p>
        </div>
        <DataTable
          columns={accountColumns}
          rows={options.fundingAccounts}
          getRowId={(account) => account.id}
          label="Payout funding accounts"
          look="modern"
          rowActions={(account) => resourceActions({ kind: "account", item: account })}
        />
      </section>
      <section aria-labelledby="banks-heading" className="flex flex-col gap-3">
        <div>
          <h2 id="banks-heading" className="text-heading font-semibold">
            Banks and rail support
          </h2>
          <p className="text-body text-psp-body">
            Capabilities and status come from the payout service.
          </p>
        </div>
        <DataTable
          columns={bankColumns}
          rows={options.banks}
          getRowId={(bank) => bank.id}
          label="Banks and rail support"
          look="modern"
        />
      </section>
      {editing !== undefined && (
        <RouteEditor
          route={editing}
          options={options}
          onClose={() => setEditing(undefined)}
          onDone={changed}
          onStale={refreshedAfterStale}
        />
      )}
      {statusTarget && (
        <ConfirmActionDialog
          open
          onClose={() => setStatusTarget(null)}
          question={`${statusTarget.item.status === "ACTIVE" ? "Disable" : "Enable"} ${statusTarget.kind === "account" ? "funding account" : "provider"}?`}
          effect={
            statusTarget.item.status === "ACTIVE"
              ? `${statusTarget.item.name} will be excluded from route previews and new payouts. Payouts already submitted are unaffected.`
              : `${statusTarget.item.name} will be available to active routes and new payout previews.`
          }
          confirmLabel={statusTarget.item.status === "ACTIVE" ? "Disable" : "Enable"}
          successMessage={
            statusTarget.item.status === "ACTIVE"
              ? `${statusTarget.item.name} disabled`
              : `${statusTarget.item.name} enabled`
          }
          tone={statusTarget.item.status === "ACTIVE" ? "danger" : "default"}
          reason={{ label: "Reason for this status change" }}
          onConfirm={({ reason, idempotencyKey }) => {
            const input = {
              id: statusTarget.item.id,
              status: statusTarget.item.status === "ACTIVE" ? "DISABLED" : "ACTIVE",
              reason: reason ?? "",
              version: statusTarget.item.version,
              idempotencyKey,
            };
            return statusTarget.kind === "account"
              ? setPayoutFundingAccountStatusAction(input)
              : setPayoutProviderStatusAction(input);
          }}
          onDone={changed}
          onStale={refreshedAfterStale}
        />
      )}
    </div>
  );
}

function ResourceStatus({ status }: { status: string }) {
  return (
    <StatusBadge tone={status === "ACTIVE" ? "success" : "neutral"} dot>
      {status === "ACTIVE" ? "Active" : status === "DISABLED" ? "Disabled" : status}
    </StatusBadge>
  );
}

function RailCapability({ enabled }: { enabled: boolean }) {
  return (
    <StatusBadge tone={enabled ? "success" : "neutral"}>
      {enabled ? "Supported" : "Not supported"}
    </StatusBadge>
  );
}

function RoutePreview({ options }: { options: PayoutRoutingOptions }) {
  const [countryCode, setCountryCode] = useState(options.countries[0] ?? "");
  const [destinationType, setDestinationType] = useState(options.destinationTypes[0] ?? "");
  const [destinationProviderId, setDestinationProviderId] = useState("");
  const [amount, setAmount] = useState("");
  const [result, setResult] = useState<PayoutRoutePreview | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const providers = options.providers.filter(
    (provider) => provider.countryCode === countryCode && provider.status === "ACTIVE"
  );

  async function preview(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const reply = await previewPayoutRouteAction({
        countryCode,
        destinationType,
        destinationProviderId: destinationProviderId ? Number(destinationProviderId) : null,
        amount,
      });
      if (reply.success) setResult(reply.data);
      else setError(reply.message);
    } catch {
      setError("Route preview could not be loaded. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby="route-preview-heading"
      className="flex flex-col gap-4 rounded-xl border border-psp-line surface-card p-5"
    >
      <div>
        <h2 id="route-preview-heading" className="text-heading font-semibold">
          Preview a route
        </h2>
        <p className="text-body text-psp-body">
          Enter the payout details without a destination number. The payout service selects the
          route; this page does not estimate it.
        </p>
      </div>
      <form className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" onSubmit={preview}>
        <FormField label="Country" name="previewCountry" errors={{}}>
          <select
            id="field-previewCountry"
            value={countryCode}
            onChange={(event) => {
              setCountryCode(event.target.value);
              setDestinationProviderId("");
            }}
            required
            className="mt-1.5 block min-h-11 w-full rounded-[10px] border border-psp-line-strong bg-white px-3.5 text-body"
          >
            {options.countries.map((country) => (
              <option key={country} value={country}>
                {country}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label="Destination type" name="previewDestination" errors={{}}>
          <select
            id="field-previewDestination"
            value={destinationType}
            onChange={(event) => setDestinationType(event.target.value)}
            required
            className="mt-1.5 block min-h-11 w-full rounded-[10px] border border-psp-line-strong bg-white px-3.5 text-body"
          >
            {options.destinationTypes.map((type) => (
              <option key={type} value={type}>
                {labelOf(DESTINATION_TYPE_LABELS, type)}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label="Destination provider" name="previewProvider" errors={{}}>
          <select
            id="field-previewProvider"
            value={destinationProviderId}
            onChange={(event) => setDestinationProviderId(event.target.value)}
            className="mt-1.5 block min-h-11 w-full rounded-[10px] border border-psp-line-strong bg-white px-3.5 text-body"
          >
            <option value="">Any provider</option>
            {providers.map((provider) => (
              <option key={provider.id} value={provider.id}>
                {provider.name}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label="Amount (whole units)" name="previewAmount" errors={{}}>
          <input
            id="field-previewAmount"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="off"
            required
            className="mt-1.5 block min-h-11 w-full rounded-[10px] border border-psp-line-strong bg-white px-3.5 text-body"
          />
        </FormField>
        <div className="flex items-end sm:col-span-2 lg:col-span-4">
          <Button type="submit" disabled={busy || !options.countries.length}>
            {busy ? "Checking route…" : "Preview route"}
          </Button>
        </div>
      </form>
      {error && <AlertBanner tone="danger">{error}</AlertBanner>}
      {result &&
        (result.route && result.fundingAccount ? (
          <AlertBanner tone="info">
            {formatMoney(amount, result.fundingAccount.currency)} matched to{" "}
            <span className="font-semibold">route #{result.route.id}</span> ·{" "}
            {labelOf(RAIL_LABELS, result.route.rail)} · {result.route.payoutAccount.name} ·{" "}
            <MaskedValue value={result.fundingAccount.identifierMasked} />. Calculated by the payout
            service.
          </AlertBanner>
        ) : (
          <AlertBanner tone="warning">No active route matches these details.</AlertBanner>
        ))}
    </section>
  );
}

function RouteEditor({
  route,
  options,
  onClose,
  onDone,
  onStale,
}: {
  route: PayoutRoute | null;
  options: PayoutRoutingOptions;
  onClose: () => void;
  onDone: (message: string) => void;
  onStale: () => void;
}) {
  const initialDestinationType = route?.destinationType ?? options.destinationTypes[0] ?? "";
  const initialRails = (RAILS_BY_DESTINATION[initialDestinationType] ?? options.rails).filter(
    (rail) => options.rails.includes(rail)
  );
  const initialDraft: RouteDraft = route
    ? {
        countryCode: route.countryCode,
        destinationType: route.destinationType,
        rail: route.rail,
        destinationProviderId: route.destinationProviderId,
        payoutAccountId: route.payoutAccountId,
        minAmount: route.minAmount,
        maxAmount: route.maxAmount,
        priority: route.priority,
        active: route.active,
      }
    : {
        countryCode: options.countries[0] ?? "",
        destinationType: initialDestinationType,
        rail: initialRails[0] ?? "",
        destinationProviderId: null,
        payoutAccountId:
          options.fundingAccounts.find((account) => account.status === "ACTIVE")?.id ??
          options.fundingAccounts[0]?.id ??
          0,
        minAmount: "1",
        maxAmount: "",
        priority: 100,
        active: true,
      };
  const [draft, setDraft] = useState(initialDraft);
  const providers = options.providers.filter(
    (provider) => provider.countryCode === draft.countryCode
  );
  const compatibleRails = (RAILS_BY_DESTINATION[draft.destinationType] ?? options.rails).filter(
    (rail) => options.rails.includes(rail)
  );
  const [versioned] = useState(route?.version ?? "");
  const submission = useSubmissionKey();
  const submit = useActionSubmit(onDone, { onStale });
  const errors = submit.fieldErrors;
  const selectedProvider = options.providers.find(
    (provider) => provider.id === draft.destinationProviderId
  );
  const selectedAccount = options.fundingAccounts.find(
    (account) => account.id === draft.payoutAccountId
  );
  const accountProviderActive = options.providers.some(
    (provider) => provider.id === selectedAccount?.provider.id && provider.status === "ACTIVE"
  );
  const inactiveReferences =
    draft.active &&
    (selectedAccount?.status !== "ACTIVE" ||
      !accountProviderActive ||
      (selectedProvider !== undefined && selectedProvider.status !== "ACTIVE"));
  const set = <K extends keyof RouteDraft>(key: K, value: RouteDraft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));

  return (
    <ActionDialog
      open
      busy={submit.busy}
      onClose={onClose}
      title={route ? "Edit payout route" : "Add payout route"}
      description="Route bands use whole-unit amounts. The payout service validates and selects routes."
      error={submit.error}
      size="wide"
    >
      <form
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          const body = { ...draft, ...(route ? { id: route.id, version: versioned } : {}) };
          void submit.run(
            route
              ? updatePayoutRouteAction({
                  ...body,
                  idempotencyKey: submission.keyFor(body),
                })
              : createPayoutRouteAction({
                  ...body,
                  idempotencyKey: submission.keyFor(body),
                }),
            route ? "Route updated" : "Route added"
          );
        }}
      >
        <FormField label="Country" name="countryCode" errors={errors} required>
          <select
            {...fieldProps(errors, "countryCode")}
            value={draft.countryCode}
            onChange={(event) => {
              set("countryCode", event.target.value);
              set("destinationProviderId", null);
            }}
            required
          >
            {options.countries.map((country) => (
              <option key={country} value={country}>
                {country}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label="Destination type" name="destinationType" errors={errors} required>
          <select
            {...fieldProps(errors, "destinationType")}
            value={draft.destinationType}
            onChange={(event) => {
              const next = event.target.value;
              const rails = (RAILS_BY_DESTINATION[next] ?? options.rails).filter((rail) =>
                options.rails.includes(rail)
              );
              setDraft((current) => ({
                ...current,
                destinationType: next,
                rail: rails.includes(current.rail) ? current.rail : (rails[0] ?? ""),
              }));
            }}
            required
          >
            {options.destinationTypes.map((type) => (
              <option key={type} value={type}>
                {labelOf(DESTINATION_TYPE_LABELS, type)}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label="Rail" name="rail" errors={errors} required>
          <select
            {...fieldProps(errors, "rail")}
            value={draft.rail}
            onChange={(event) => set("rail", event.target.value)}
            required
          >
            {compatibleRails.map((rail) => (
              <option key={rail} value={rail}>
                {labelOf(RAIL_LABELS, rail)}
              </option>
            ))}
          </select>
        </FormField>
        <FormField
          label="Destination provider"
          name="destinationProviderId"
          errors={errors}
          hint="Choose Any provider for a catch-all route."
        >
          <select
            {...fieldProps(errors, "destinationProviderId")}
            value={draft.destinationProviderId ?? ""}
            onChange={(event) =>
              set("destinationProviderId", event.target.value ? Number(event.target.value) : null)
            }
          >
            <option value="">Any provider</option>
            {providers.map((provider) => (
              <option key={provider.id} value={provider.id}>
                {provider.name} · {provider.status === "ACTIVE" ? "Active" : "Disabled"}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label="Funding account" name="payoutAccountId" errors={errors} required>
          <select
            {...fieldProps(errors, "payoutAccountId")}
            value={draft.payoutAccountId}
            onChange={(event) => set("payoutAccountId", Number(event.target.value))}
            required
          >
            {options.fundingAccounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name} · {account.identifierMasked} ·{" "}
                {account.status === "ACTIVE" ? "Active" : "Disabled"}
              </option>
            ))}
          </select>
        </FormField>
        <FormField
          label={`Minimum amount (${selectedAccount?.currency ?? "whole units"})`}
          name="minAmount"
          errors={errors}
          required
          hint="Whole units; minimum 1."
        >
          <input
            {...fieldProps(errors, "minAmount")}
            value={draft.minAmount}
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={13}
            onChange={(event) => set("minAmount", event.target.value)}
            required
          />
        </FormField>
        <FormField
          label={`Maximum amount (${selectedAccount?.currency ?? "whole units"})`}
          name="maxAmount"
          errors={errors}
          required
        >
          <input
            {...fieldProps(errors, "maxAmount")}
            value={draft.maxAmount}
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={13}
            onChange={(event) => set("maxAmount", event.target.value)}
            required
          />
        </FormField>
        <FormField label="Priority" name="priority" errors={errors} required>
          <input
            {...fieldProps(errors, "priority")}
            type="number"
            min={0}
            max={65535}
            step={1}
            value={draft.priority}
            onChange={(event) => set("priority", Number(event.target.value))}
            required
          />
        </FormField>
        <label className="flex items-center gap-2 self-center text-body font-medium">
          <input
            type="checkbox"
            checked={draft.active}
            onChange={(event) => set("active", event.target.checked)}
            className="size-4 accent-primary"
          />
          Active route
        </label>
        {inactiveReferences && (
          <AlertBanner tone="warning">
            Active routes need active providers and funding accounts. Disable this route or choose
            active resources.
          </AlertBanner>
        )}
        <div className="flex justify-end gap-2 border-t border-psp-divider pt-4 sm:col-span-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={submit.busy}>
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={
              submit.busy ||
              !options.countries.length ||
              !options.destinationTypes.length ||
              !compatibleRails.length ||
              !options.fundingAccounts.length
            }
          >
            {submit.busy ? "Saving…" : route ? "Save route" : "Add route"}
          </Button>
        </div>
      </form>
    </ActionDialog>
  );
}
