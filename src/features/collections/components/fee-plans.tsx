"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Ban, CircleCheck, ExternalLink, Layers, PlayCircle, Plus, Trash2 } from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { toolbarSelectClass } from "@/components/data-table/list-toolbar";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { RegisterLayout } from "@/components/data-table/register-layout";
import { RowActions } from "@/components/data-table/row-actions";
import { serverSortable } from "@/components/data-table/sorting";
import { usePagedList } from "@/components/data-table/use-paged-list";
import { ActionDialog } from "@/components/ui/action-dialog";
import { Button } from "@/components/ui/button";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { FormBanner } from "@/components/ui/form-banner";
import { fieldClass } from "@/components/ui/form-styles";
import { Money } from "@/components/ui/money";
import { useActionSubmit } from "@/components/ui/use-action-submit";
import { useSubmissionKey } from "@/components/ui/use-submission-key";
import { formatDate } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { formatDateTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import {
  createFeePlanAction,
  loadFeePlansPageAction,
  previewFeeAction,
  setFeePlanStatusAction,
} from "../fee-plan-actions";
import { formatBps, type BandInput } from "../fee-plans";
import {
  ENABLED_LOOKS,
  FEE_PLAN_SORT_FIELDS,
  type BandView,
  type FeePlanDetail,
  type FeePlanListQuery,
  type FeePlanPage,
  type FeePlanView,
  type FeePreview,
} from "../model";
import { Card, MerchantName, Status } from "./parts";

export const feePlanHref = (id: number) => `/collections/fee-plans/${id}`;

/** "1.50% · fee 5–200" for one band; the plan's bands joined for the list. */
function bandSummary(band: BandView, currency: string) {
  const parts = [];
  if (band.fixedFee !== "0") parts.push(formatMoney(band.fixedFee, currency));
  if (band.percentBps) parts.push(formatBps(band.percentBps));
  const caps =
    band.minFee !== "0" || band.maxFee
      ? ` · fee ${formatMoney(band.minFee, currency)}–${band.maxFee ? formatMoney(band.maxFee, currency) : "no max"}`
      : "";
  return `${parts.join(" + ") || "Free"}${caps}`;
}
const rangeOf = (band: BandView, currency: string) =>
  `${formatMoney(band.minAmount, currency)} – ${band.maxAmount ? formatMoney(band.maxAmount, currency) : "and above"}`;

type StatusChange = { plan: FeePlanView; to: "ACTIVE" | "DISABLED" } | null;

/** COL-07 list: collection fee plans with their bands and how many services use each now. */
export function FeePlanRegister({
  initial,
  initialQuery,
  canManage,
}: {
  initial: FeePlanPage;
  initialQuery: FeePlanListQuery;
  canManage: boolean;
}) {
  const router = useRouter();
  const list = usePagedList(initial, initialQuery, loadFeePlansPageAction);
  const { query } = list;
  const page = list.data as FeePlanPage;
  const totals = page.totals ?? {};
  const [creating, setCreating] = useState(false);
  const [change, setChange] = useState<StatusChange>(null);
  const [notice, setNotice] = useState("");
  const done = (message: string) => {
    setCreating(false);
    setChange(null);
    setNotice(message);
    void list.refresh();
  };
  const columns: DataColumn<FeePlanView>[] = [
    {
      id: "plan",
      header: "Plan",
      cell: (row) => (
        <span className="flex flex-col">
          <span className="font-semibold">{row.name}</span>
          <span className="font-mono text-[12.5px] text-psp-body">{row.code}</span>
        </span>
      ),
    },
    { id: "currency", header: "Currency", cell: (row) => row.currency },
    {
      id: "bands",
      header: "Bands",
      cell: (row) => (
        <ul className="flex flex-col gap-0.5 text-[13px]">
          {row.bands.map((band) => (
            <li key={band.minAmount}>
              <span className="text-psp-body">{rangeOf(band, row.currency)}:</span>{" "}
              {bandSummary(band, row.currency)}
            </li>
          ))}
        </ul>
      ),
    },
    {
      id: "usage",
      header: "Services now",
      className: "text-right",
      cell: (row) => row.currentUsage,
    },
    {
      id: "status",
      header: "Status",
      cell: (row) => (
        <Status looks={ENABLED_LOOKS} value={row.status} description={row.statusDescription} />
      ),
    },
    {
      id: "created",
      header: "Created",
      cell: (row) => <span className="whitespace-nowrap">{formatDate(row.createdAt)}</span>,
    },
  ];
  return (
    <>
      <RegisterLayout
        stats={[
          {
            icon: Layers,
            value: Object.values(totals).reduce((a, b) => a + b, 0),
            label: "Fee plans",
          },
          {
            icon: CircleCheck,
            value: totals.ACTIVE ?? 0,
            label: "Active",
            tone: "success",
            active: query.status === "ACTIVE",
          },
          {
            icon: Ban,
            value: totals.DISABLED ?? 0,
            label: "Disabled",
            tone: "neutral",
            active: query.status === "DISABLED",
          },
        ]}
        banner={<FormBanner tone="success">{notice}</FormBanner>}
        toolbar={{
          search: {
            value: query.search ?? "",
            onChange: (search) => list.filter({ search }),
            label: "Search fee plans",
            placeholder: "Search by code or name",
          },
          filters: (
            <>
              <label>
                <span className="sr-only">Status</span>
                <select
                  value={query.status ?? ""}
                  onChange={(event) => list.filter({ status: event.target.value || undefined })}
                  className={toolbarSelectClass}
                >
                  <option value="">Any status</option>
                  <option value="ACTIVE">Active</option>
                  <option value="DISABLED">Disabled</option>
                </select>
              </label>
              <label>
                <span className="sr-only">Currency</span>
                <select
                  value={query.currency ?? ""}
                  onChange={(event) => list.filter({ currency: event.target.value || undefined })}
                  className={toolbarSelectClass}
                >
                  <option value="">Any currency</option>
                  <option value="KES">KES</option>
                  <option value="UGX">UGX</option>
                </select>
              </label>
            </>
          ),
          actions: canManage && (
            <Button
              variant="accent"
              size="lg"
              className="h-11 px-4"
              onClick={() => setCreating(true)}
            >
              <Plus aria-hidden="true" />
              New fee plan
            </Button>
          ),
        }}
        table={
          <DataTable
            framed={false}
            look="modern"
            label="Fee plans"
            columns={serverSortable(columns, Object.keys(FEE_PLAN_SORT_FIELDS))}
            sort={query.sort}
            onSortChange={(sort) => list.filter({ sort })}
            rows={page.items}
            getRowId={(row) => row.id}
            loading={list.loading}
            error={list.error || undefined}
            filtered={Boolean(query.status || query.currency || query.search)}
            onRetry={list.refresh}
            onRowOpen={(row) => router.push(feePlanHref(row.id))}
            openButton={false}
            rowActions={(row) => (
              <RowActions
                label={row.name}
                actions={[
                  {
                    label: "Open plan",
                    icon: ExternalLink,
                    onSelect: () => router.push(feePlanHref(row.id)),
                  },
                  {
                    label: row.status === "ACTIVE" ? "Disable plan" : "Re-enable plan",
                    icon: row.status === "ACTIVE" ? Ban : PlayCircle,
                    destructive: row.status === "ACTIVE",
                    disabled: !canManage,
                    onSelect: () =>
                      setChange({ plan: row, to: row.status === "ACTIVE" ? "DISABLED" : "ACTIVE" }),
                  },
                ]}
              />
            )}
          />
        }
        pagination={
          <Pagination
            layout="centered"
            page={page.page}
            pageSize={page.pageSize as PageSize}
            totalItems={page.totalItems}
            onPageChange={(next) => list.filter({ page: next }, false)}
            onPageSizeChange={(pageSize) => list.filter({ pageSize })}
            hint="Open a plan to preview fees and see who uses it"
          />
        }
      />
      <ActionDialog
        open={creating}
        onClose={() => setCreating(false)}
        title="New fee plan"
        description="A plan can't be changed once created: to change pricing, create a new plan and move merchants to it with dated windows. Fees are calculated by the collection service from these bands."
        size="large"
      >
        {creating && <FeePlanForm onDone={done} onClose={() => setCreating(false)} />}
      </ActionDialog>
      <PlanStatusDialog
        change={change}
        versionOf={(id) => page.items.find((row) => row.id === id)?.updatedAt}
        onClose={() => setChange(null)}
        onDone={done}
        onStale={() => void list.refresh()}
      />
    </>
  );
}

function PlanStatusDialog({
  change,
  versionOf,
  onClose,
  onDone,
  onStale,
}: {
  change: StatusChange;
  /** The plan's version as now shown; after a refused stale edit the page holds the fresh one. */
  versionOf: (id: number) => string | undefined;
  onClose: () => void;
  onDone: (message: string) => void;
  onStale: () => void;
}) {
  return (
    <ConfirmActionDialog
      open={change !== null}
      onClose={onClose}
      onStale={onStale}
      title={
        change ? `${change.to === "DISABLED" ? "Disable" : "Re-enable"} ${change.plan.name}?` : ""
      }
      effect={
        change?.to === "DISABLED"
          ? change.plan.currentUsage
            ? `${change.plan.currentUsage} merchant service${change.plan.currentUsage === 1 ? " uses" : "s use"} this plan now, so it can't be disabled until their windows end.`
            : "It can't be assigned to merchant services until it is re-enabled."
          : "It can be assigned to merchant services again."
      }
      confirmLabel={change?.to === "DISABLED" ? "Disable plan" : "Re-enable plan"}
      successMessage={change?.to === "DISABLED" ? "Plan disabled" : "Plan re-enabled"}
      tone={change?.to === "DISABLED" ? "danger" : "default"}
      reason={{
        label: "Reason",
        placeholder:
          change?.to === "DISABLED" ? "e.g. Replaced by COL-STD-2027" : "e.g. Offered again",
      }}
      onConfirm={({ reason, idempotencyKey }) =>
        change
          ? setFeePlanStatusAction({
              id: change.plan.id,
              status: change.to,
              reason,
              updatedAt: versionOf(change.plan.id) ?? change.plan.updatedAt,
              idempotencyKey,
            })
          : Promise.resolve({ success: false, message: "Nothing to change" })
      }
      onDone={onDone}
    />
  );
}

const EMPTY_BAND: BandInput = {
  minAmount: "1",
  maxAmount: "",
  fixedFee: "0",
  percentBps: "0",
  minFee: "0",
  maxFee: "",
};
const BAND_FIELDS: readonly [keyof BandInput, string, string][] = [
  ["minAmount", "From", "1"],
  ["maxAmount", "To (blank = no limit)", ""],
  ["fixedFee", "Fixed fee", "0"],
  ["percentBps", "Percent (basis points)", "150 = 1.50%"],
  ["minFee", "Minimum fee", "0"],
  ["maxFee", "Maximum fee (blank = none)", ""],
];

/** Mounted per open, so the bands and the submission key start fresh. */
function FeePlanForm({
  onDone,
  onClose,
}: {
  onDone: (message: string) => void;
  onClose: () => void;
}) {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [currency, setCurrency] = useState("KES");
  const [bands, setBands] = useState<BandInput[]>([{ ...EMPTY_BAND }]);
  const submission = useSubmissionKey();
  const submit = useActionSubmit(onDone);
  const errors = submit.fieldErrors;
  const setBand = (index: number, field: keyof BandInput, value: string) =>
    setBands((current) =>
      current.map((band, at) => (at === index ? { ...band, [field]: value } : band))
    );
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (submit.busy) return;
        const body = { code: code.trim().toUpperCase(), name, currency, bands };
        void submit.run(
          createFeePlanAction({ ...body, idempotencyKey: submission.keyFor(body) }),
          `${name} created`
        );
      }}
    >
      {submit.error && (
        <p role="alert" className="text-[13.5px] text-psp-danger">
          {submit.error}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="flex flex-col gap-1.5 text-sm font-semibold text-psp-ink-soft">
          Code
          <input
            value={code}
            onChange={(event) => setCode(event.target.value.toUpperCase())}
            placeholder="e.g. COL-PROMO-KES"
            className={cn(fieldClass, "font-mono")}
          />
          {errors.code && (
            <span className="text-[12.5px] font-normal text-psp-danger">{errors.code}</span>
          )}
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold text-psp-ink-soft">
          Name
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Promotional (KES)"
            className={fieldClass}
          />
          {errors.name && (
            <span className="text-[12.5px] font-normal text-psp-danger">{errors.name}</span>
          )}
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold text-psp-ink-soft">
          Currency
          <select
            value={currency}
            onChange={(event) => setCurrency(event.target.value)}
            className={fieldClass}
          >
            <option value="KES">KES</option>
            <option value="UGX">UGX</option>
          </select>
        </label>
      </div>
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-sm font-semibold text-psp-ink-soft">
          Bands{" "}
          <span className="font-normal text-psp-body">
            · whole {currency}, no overlapping ranges
          </span>
        </legend>
        {bands.map((band, index) => (
          <div key={index} className="rounded-xl border border-psp-line p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[13px] font-semibold">Band {index + 1}</span>
              {bands.length > 1 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setBands((current) => current.filter((_, at) => at !== index))}
                >
                  <Trash2 aria-hidden="true" />
                  Remove
                </Button>
              )}
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              {BAND_FIELDS.map(([field, label, placeholder]) => {
                const error = errors[`bands.${index}.${field}`];
                return (
                  <label
                    key={field}
                    className="flex flex-col gap-1 text-[12.5px] font-semibold text-psp-ink-soft"
                  >
                    {label}
                    <input
                      value={band[field]}
                      inputMode="numeric"
                      placeholder={placeholder}
                      onChange={(event) => setBand(index, field, event.target.value)}
                      aria-invalid={error ? true : undefined}
                      className={cn(fieldClass, "font-mono tabular-nums")}
                    />
                    {error && <span className="font-normal text-psp-danger">{error}</span>}
                  </label>
                );
              })}
            </div>
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          className="self-start"
          onClick={() => setBands((current) => [...current, { ...EMPTY_BAND, minAmount: "" }])}
        >
          <Plus aria-hidden="true" />
          Add band
        </Button>
      </fieldset>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose} disabled={submit.busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={submit.busy}>
          {submit.busy ? "Creating…" : "Create plan"}
        </Button>
      </div>
    </form>
  );
}

/** One plan (COL-07): its bands, a fee preview from the service, and which services use it. */
export function FeePlanDetailView({
  plan,
  canManage,
  canOpenMerchant,
}: {
  plan: FeePlanDetail;
  canManage: boolean;
  canOpenMerchant: boolean;
}) {
  const router = useRouter();
  const [change, setChange] = useState<StatusChange>(null);
  const [notice, setNotice] = useState("");
  const [amount, setAmount] = useState("");
  const [preview, setPreview] = useState<FeePreview | null>(null);
  const [previewError, setPreviewError] = useState("");
  const [asking, setAsking] = useState(false);
  async function askFee(event: React.FormEvent) {
    event.preventDefault();
    setAsking(true);
    setPreview(null);
    setPreviewError("");
    const reply = await previewFeeAction(plan.id, amount).catch(() => null);
    if (reply?.success && reply.data) setPreview(reply.data);
    else setPreviewError(reply?.message ?? "Could not get a preview. Try again.");
    setAsking(false);
  }
  return (
    <div className="flex flex-col gap-6">
      <FormBanner tone="success">{notice}</FormBanner>
      <section
        aria-label="Plan"
        className="flex flex-wrap items-start justify-between gap-4 rounded-[16px] border border-psp-line bg-white p-5"
        style={{
          borderLeft: "4px solid var(--psp-workspace-collections)",
          backgroundImage:
            "linear-gradient(135deg, color-mix(in srgb, var(--psp-workspace-collections) 14%, white), white 70%)",
        }}
      >
        <div className="flex min-w-0 flex-col gap-1">
          <p className="font-mono text-[13px] text-psp-body">{plan.code}</p>
          <p className="font-heading text-[24px] font-bold text-psp-ink">{plan.name}</p>
          <p className="text-[13.5px] text-psp-body">
            {plan.currency} · {plan.currentUsage} merchant service
            {plan.currentUsage === 1 ? "" : "s"} on it now · created {formatDate(plan.createdAt)}
          </p>
        </div>
        <span className="flex flex-wrap items-center gap-3">
          <Status looks={ENABLED_LOOKS} value={plan.status} description={plan.statusDescription} />
          {canManage && (
            <Button
              variant="outline"
              onClick={() =>
                setChange({ plan, to: plan.status === "ACTIVE" ? "DISABLED" : "ACTIVE" })
              }
            >
              {plan.status === "ACTIVE" ? "Disable plan" : "Re-enable plan"}
            </Button>
          )}
        </span>
      </section>

      <Card title="Bands" note="Fixed once created">
        <div className="overflow-x-auto rounded-[14px] border border-psp-line bg-white">
          <table className="w-full text-[14px]">
            <thead className="bg-psp-brand-soft text-left text-[13px] text-psp-ink-soft">
              <tr>
                {["Amount", "Fixed fee", "Percent", "Minimum fee", "Maximum fee"].map((head) => (
                  <th key={head} className="px-4 py-2.5 font-semibold">
                    {head}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {plan.bands.map((band) => (
                <tr key={band.minAmount} className="border-t border-psp-divider">
                  <td className="px-4 py-2.5 whitespace-nowrap">{rangeOf(band, plan.currency)}</td>
                  <td className="px-4 py-2.5">
                    <Money amount={band.fixedFee} currency={plan.currency} />
                  </td>
                  <td className="px-4 py-2.5 tabular-nums">{formatBps(band.percentBps)}</td>
                  <td className="px-4 py-2.5">
                    <Money amount={band.minFee} currency={plan.currency} />
                  </td>
                  <td className="px-4 py-2.5">
                    {band.maxFee ? <Money amount={band.maxFee} currency={plan.currency} /> : "None"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Fee preview" note="Calculated by the collection service">
        <form
          onSubmit={askFee}
          className="flex flex-wrap items-end gap-3 rounded-[14px] border border-psp-line bg-white p-[18px]"
        >
          <label className="flex flex-col gap-1.5 text-sm font-semibold text-psp-ink-soft">
            Amount ({plan.currency})
            <input
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              inputMode="numeric"
              placeholder="e.g. 2,500"
              className={cn(fieldClass, "font-mono tabular-nums")}
            />
          </label>
          <Button type="submit" disabled={asking || !amount.trim()}>
            {asking ? "Asking…" : "Preview fee"}
          </Button>
          {preview && (
            <p role="status" className="text-sm">
              Fee on <Money amount={preview.amount} currency={preview.currency} />:{" "}
              <strong>
                <Money amount={preview.fee} currency={preview.currency} />
              </strong>{" "}
              <span className="text-psp-body">
                (band {formatMoney(preview.band.minAmount, preview.currency)} –{" "}
                {preview.band.maxAmount
                  ? formatMoney(preview.band.maxAmount, preview.currency)
                  : "and above"}
                )
              </span>
            </p>
          )}
          {previewError && (
            <p role="alert" className="text-sm text-psp-danger">
              {previewError}
            </p>
          )}
        </form>
      </Card>

      <Card title="Who uses it">
        <DataTable
          label="Merchant services on this plan"
          columns={[
            {
              id: "merchant",
              header: "Merchant · service",
              cell: (row) => (
                <span className="flex flex-col">
                  <MerchantName
                    id={row.merchantId}
                    name={row.merchantName}
                    canOpen={canOpenMerchant}
                  />
                  <span className="text-[12.5px] text-psp-body">{row.serviceCode}</span>
                </span>
              ),
            },
            { id: "from", header: "From", cell: (row) => formatDateTime(row.effectiveFrom) },
            {
              id: "to",
              header: "Until",
              cell: (row) => (row.effectiveTo ? formatDateTime(row.effectiveTo) : "Open-ended"),
            },
            {
              id: "current",
              header: "Now",
              cell: (row) =>
                row.current ? (
                  <span className="font-semibold text-psp-success">On this plan</span>
                ) : (
                  "Not now"
                ),
            },
          ]}
          rows={plan.usage}
          getRowId={(row) => `${row.merchantId}-${row.serviceCode}-${row.effectiveFrom}`}
        />
      </Card>

      <PlanStatusDialog
        change={change}
        versionOf={(id) => (id === plan.id ? plan.updatedAt : undefined)}
        onClose={() => setChange(null)}
        onStale={router.refresh}
        onDone={(message) => {
          setChange(null);
          setNotice(message);
          router.refresh();
        }}
      />
    </div>
  );
}
