"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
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
import { StatusBadge } from "@/components/ui/status-badge";
import { useActionSubmit } from "@/components/ui/use-action-submit";
import { useSubmissionKey } from "@/components/ui/use-submission-key";
import { formatDate } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { formatDateTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { formatBps, type BandInput } from "@/features/collections/fee-plans";
import {
  createPayoutFeePlanAction,
  loadPayoutFeePlansPageAction,
  previewPayoutFeePlanAction,
  setPayoutFeePlanStatusAction,
} from "../fee-plan-actions";
import {
  DESTINATION_TYPE_LABELS,
  PAYOUT_FEE_PLAN_SORT_FIELDS,
  type PayoutFeePlan,
  type PayoutFeePlanDetail,
  type PayoutFeePlanListQuery,
  type PayoutFeePlanPage,
  type PayoutFeePlanUsage,
  type PayoutFeePreview,
  type PayoutFeeRoundingMode,
  labelOf,
} from "../model";

const ROUNDING_LABELS: Record<PayoutFeeRoundingMode, string> = {
  HALF_UP: "Half up",
  UP: "Up",
  DOWN: "Down",
};

const STATUS_TONES: Record<string, "success" | "neutral"> = {
  ACTIVE: "success",
  DISABLED: "neutral",
};

export const payoutFeePlanHref = (id: number) => `/payouts/fee-plans/${id}`;

function rangeOf(band: PayoutFeePlan["bands"][number], currency: string) {
  return `${formatMoney(band.minAmount, currency)} – ${band.maxAmount ? formatMoney(band.maxAmount, currency) : "and above"}`;
}

function bandSummary(band: PayoutFeePlan["bands"][number], currency: string) {
  const parts = [];
  if (band.fixedFee !== "0") parts.push(formatMoney(band.fixedFee, currency));
  if (band.percentBps) parts.push(formatBps(band.percentBps));
  const caps =
    band.minFee !== "0" || band.maxFee
      ? ` · fee ${formatMoney(band.minFee, currency)}–${band.maxFee ? formatMoney(band.maxFee, currency) : "no max"}`
      : "";
  return `${parts.join(" + ") || "Free"}${caps}`;
}

function FeePlanStatus({ value }: { value: string }) {
  return (
    <StatusBadge tone={STATUS_TONES[value] ?? "neutral"} dot>
      {value === "ACTIVE" ? "Active" : value === "DISABLED" ? "Disabled" : value}
    </StatusBadge>
  );
}

type StatusChange = { plan: PayoutFeePlan; to: "ACTIVE" | "DISABLED" } | null;

export function PayoutFeePlanRegister({
  initial,
  initialQuery,
  currencies,
}: {
  initial: PayoutFeePlanPage;
  initialQuery: PayoutFeePlanListQuery;
  currencies: string[];
}) {
  const router = useRouter();
  const list = usePagedList(initial, initialQuery, loadPayoutFeePlansPageAction);
  const { query } = list;
  const page = list.data as PayoutFeePlanPage;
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
  const columns: DataColumn<PayoutFeePlan>[] = [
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
    { id: "rounding", header: "Rounding", cell: (row) => ROUNDING_LABELS[row.roundingMode] },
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
      header: "Assignments",
      className: "text-right",
      cell: (row) => (
        <span className="flex flex-col text-right tabular-nums">
          <span>{row.currentUsage} current</span>
          <span className="text-[12px] text-psp-body">{row.scheduledUsage} scheduled</span>
        </span>
      ),
    },
    { id: "status", header: "Status", cell: (row) => <FeePlanStatus value={row.status} /> },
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
            label: "Search payout fee plans",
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
                  {currencies.map((currency) => (
                    <option key={currency} value={currency}>
                      {currency}
                    </option>
                  ))}
                </select>
              </label>
            </>
          ),
          actions: (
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
            label="Payout fee plans"
            columns={serverSortable(columns, Object.keys(PAYOUT_FEE_PLAN_SORT_FIELDS))}
            sort={query.sort}
            onSortChange={(sort) => list.filter({ sort })}
            rows={page.items}
            getRowId={(row) => row.id}
            loading={list.loading}
            error={list.error || undefined}
            filtered={Boolean(query.status || query.currency || query.search)}
            onRetry={list.refresh}
            onRowOpen={(row) => router.push(payoutFeePlanHref(row.id))}
            openButton={false}
            rowActions={(row) => (
              <RowActions
                label={row.name}
                actions={[
                  {
                    label: "Open plan",
                    icon: ExternalLink,
                    onSelect: () => router.push(payoutFeePlanHref(row.id)),
                  },
                  {
                    label: row.status === "ACTIVE" ? "Disable plan" : "Re-enable plan",
                    icon: row.status === "ACTIVE" ? Ban : PlayCircle,
                    destructive: row.status === "ACTIVE",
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
            hint="Open a plan to preview a fee and see merchant assignments"
          />
        }
      />
      <ActionDialog
        open={creating}
        onClose={() => setCreating(false)}
        title="New payout fee plan"
        description="A plan and its bands can't be changed once created. Create a new plan to change pricing; assign it from the merchant profile. The payout service calculates fees."
        size="large"
      >
        {creating && (
          <PayoutFeePlanForm
            currencies={currencies}
            onDone={done}
            onClose={() => setCreating(false)}
          />
        )}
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
  versionOf: (id: number) => string | undefined;
  onClose: () => void;
  onDone: (message: string) => void;
  onStale: () => void;
}) {
  const blocking = (change?.plan.currentUsage ?? 0) + (change?.plan.scheduledUsage ?? 0);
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
          ? blocking
            ? `${blocking} current or scheduled assignment${blocking === 1 ? " uses" : "s use"} this plan. The service will refuse to disable it until all assignment windows end.`
            : "It can't be assigned to merchants until it is re-enabled."
          : "It can be assigned to merchants again."
      }
      confirmLabel={change?.to === "DISABLED" ? "Disable plan" : "Re-enable plan"}
      successMessage={change?.to === "DISABLED" ? "Plan disabled" : "Plan re-enabled"}
      tone={change?.to === "DISABLED" ? "danger" : "default"}
      reason={{
        label: "Reason",
        placeholder:
          change?.to === "DISABLED" ? "e.g. Replaced by a new plan" : "e.g. Offered again",
      }}
      onConfirm={({ reason, idempotencyKey }) =>
        change
          ? setPayoutFeePlanStatusAction({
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

function PayoutFeePlanForm({
  currencies,
  onDone,
  onClose,
}: {
  currencies: string[];
  onDone: (message: string) => void;
  onClose: () => void;
}) {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [currency, setCurrency] = useState(currencies[0] ?? "");
  const [roundingMode, setRoundingMode] = useState<PayoutFeeRoundingMode>("HALF_UP");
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
        const body = { code: code.trim().toUpperCase(), name, currency, roundingMode, bands };
        void submit.run(
          createPayoutFeePlanAction({ ...body, idempotencyKey: submission.keyFor(body) }),
          `${name} created`
        );
      }}
    >
      {submit.error && (
        <p role="alert" className="text-[13.5px] text-psp-danger">
          {submit.error}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="flex flex-col gap-1.5 text-sm font-semibold text-psp-ink-soft">
          Code
          <input
            value={code}
            onChange={(event) => setCode(event.target.value.toUpperCase())}
            placeholder="e.g. PAY-PROMO-KES"
            className={cn(fieldClass, "font-mono")}
          />
          {errors.code && <FieldError>{errors.code}</FieldError>}
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold text-psp-ink-soft">
          Name
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Promotional (KES)"
            className={fieldClass}
          />
          {errors.name && <FieldError>{errors.name}</FieldError>}
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold text-psp-ink-soft">
          Currency
          <select
            value={currency}
            onChange={(event) => setCurrency(event.target.value)}
            className={fieldClass}
            required
          >
            {currencies.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold text-psp-ink-soft">
          Rounding mode
          <select
            value={roundingMode}
            onChange={(event) => {
              const value = event.target.value;
              if (value === "HALF_UP" || value === "UP" || value === "DOWN") setRoundingMode(value);
            }}
            className={fieldClass}
          >
            <option value="HALF_UP">Half up</option>
            <option value="UP">Up</option>
            <option value="DOWN">Down</option>
          </select>
          {errors.roundingMode && <FieldError>{errors.roundingMode}</FieldError>}
        </label>
      </div>
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-sm font-semibold text-psp-ink-soft">
          Bands <span className="font-normal text-psp-body">· whole {currency}</span>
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
                    {error && <FieldError>{error}</FieldError>}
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
        <Button type="submit" disabled={submit.busy || !currency}>
          {submit.busy ? "Creating…" : "Create plan"}
        </Button>
      </div>
    </form>
  );
}

function FieldError({ children }: { children: string }) {
  return <span className="text-[12.5px] font-normal text-psp-danger">{children}</span>;
}

export function PayoutFeePlanDetailView({
  plan,
  canOpenMerchant,
}: {
  plan: PayoutFeePlanDetail;
  canOpenMerchant: boolean;
}) {
  const router = useRouter();
  const [change, setChange] = useState<StatusChange>(null);
  const [notice, setNotice] = useState("");
  const [amount, setAmount] = useState("");
  const [preview, setPreview] = useState<PayoutFeePreview | null>(null);
  const [previewError, setPreviewError] = useState("");
  const [asking, setAsking] = useState(false);

  async function askFee(event: FormEvent) {
    event.preventDefault();
    setAsking(true);
    setPreview(null);
    setPreviewError("");
    const reply = await previewPayoutFeePlanAction(plan.id, amount).catch(() => null);
    if (reply?.success && reply.data) setPreview(reply.data);
    else setPreviewError(reply?.message ?? "Could not get a preview. Try again.");
    setAsking(false);
  }

  const columns: DataColumn<PayoutFeePlanUsage>[] = [
    {
      id: "merchant",
      header: "Merchant",
      cell: (use) =>
        canOpenMerchant ? (
          <Link
            className="font-semibold text-psp-link underline-offset-2 hover:underline"
            href={`/onboarding/merchants/${use.merchantId}`}
          >
            {use.merchantName}
          </Link>
        ) : (
          use.merchantName
        ),
    },
    {
      id: "destination",
      header: "Destination",
      cell: (use) =>
        use.destinationType
          ? labelOf(DESTINATION_TYPE_LABELS, use.destinationType)
          : "All destinations",
    },
    {
      id: "window",
      header: "Effective window (EAT)",
      cell: (use) => (
        <span className="flex flex-col">
          <span>{formatDateTime(use.effectiveFrom)}</span>
          <span className="text-[12.5px] text-psp-body">
            through {use.effectiveTo ? formatDateTime(use.effectiveTo) : "No end date"}
          </span>
        </span>
      ),
    },
    {
      id: "state",
      header: "Window state",
      cell: (use) => (
        <StatusBadge tone={use.current ? "success" : use.scheduled ? "warning" : "neutral"} dot>
          {use.current ? "Current" : use.scheduled ? "Scheduled" : "Ended"}
        </StatusBadge>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <FormBanner tone="success">{notice}</FormBanner>
      <section
        aria-label="Plan"
        className="flex flex-wrap items-start justify-between gap-4 rounded-[16px] border border-psp-line bg-white p-5"
        style={{
          borderLeft: "4px solid var(--psp-workspace-payouts)",
          backgroundImage:
            "linear-gradient(135deg, color-mix(in srgb, var(--psp-workspace-payouts) 14%, white), white 70%)",
        }}
      >
        <div className="flex min-w-0 flex-col gap-1">
          <p className="font-mono text-[13px] text-psp-body">{plan.code}</p>
          <p className="font-heading text-[24px] font-bold text-psp-ink">{plan.name}</p>
          <p className="text-[13.5px] text-psp-body">
            {plan.currency} · {ROUNDING_LABELS[plan.roundingMode]} rounding · {plan.currentUsage}{" "}
            current, {plan.scheduledUsage} scheduled · created {formatDate(plan.createdAt)}
          </p>
        </div>
        <span className="flex flex-wrap items-center gap-3">
          <FeePlanStatus value={plan.status} />
          <Button
            variant="outline"
            onClick={() =>
              setChange({ plan, to: plan.status === "ACTIVE" ? "DISABLED" : "ACTIVE" })
            }
          >
            {plan.status === "ACTIVE" ? "Disable plan" : "Re-enable plan"}
          </Button>
        </span>
      </section>

      <section className="flex flex-col gap-3">
        <div>
          <h2 className="font-heading text-lg font-bold text-psp-ink">Bands</h2>
          <p className="text-[13px] text-psp-body">
            Fixed once created · calculated by the payout service
          </p>
        </div>
        <div className="overflow-x-auto rounded-[14px] border border-psp-line bg-white">
          <table className="w-full text-[14px]">
            <thead className="bg-psp-header text-left text-[13px] text-psp-ink-soft">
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
      </section>

      <section className="flex flex-col gap-3">
        <div>
          <h2 className="font-heading text-lg font-bold text-psp-ink">Fee preview</h2>
          <p className="text-[13px] text-psp-body">
            Calculated by the payout service using {ROUNDING_LABELS[plan.roundingMode]} rounding.
          </p>
        </div>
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
            <div role="status" className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
              <span>
                Payout amount: <Money amount={preview.amount} currency={preview.currency} />
              </span>
              <span>
                Fee:{" "}
                <strong>
                  <Money amount={preview.fee} currency={preview.currency} />
                </strong>
              </span>
              <span>
                Total debit:{" "}
                <strong>
                  <Money amount={preview.totalDebit} currency={preview.currency} />
                </strong>
              </span>
              <span className="text-psp-body">
                Band {formatMoney(preview.band.minAmount, preview.currency)} –{" "}
                {preview.band.maxAmount
                  ? formatMoney(preview.band.maxAmount, preview.currency)
                  : "and above"}
              </span>
            </div>
          )}
          {previewError && (
            <p role="alert" className="text-sm text-psp-danger">
              {previewError}
            </p>
          )}
        </form>
        <p className="text-[12.5px] text-psp-body">
          The fee is charged to the merchant on top of the payout amount.
        </p>
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="font-heading text-lg font-bold text-psp-ink">Merchant assignments</h2>
            <p className="text-[13px] text-psp-body">
              Exact destination assignments take precedence over all-destination assignments.
            </p>
          </div>
          {canOpenMerchant && (
            <p className="text-[12.5px] text-psp-body">
              Assignments are managed on each merchant&apos;s Payout profile.
            </p>
          )}
        </div>
        <DataTable
          framed
          look="modern"
          label="Merchant assignments"
          columns={columns}
          rows={plan.usage}
          getRowId={(use) =>
            `${use.merchantId}-${use.destinationType ?? "all"}-${use.effectiveFrom}`
          }
        />
      </section>

      <ConfirmActionDialog
        open={change !== null}
        onClose={() => setChange(null)}
        title={change ? `${change.to === "DISABLED" ? "Disable" : "Re-enable"} ${plan.name}?` : ""}
        effect={
          change?.to === "DISABLED"
            ? plan.currentUsage + plan.scheduledUsage > 0
              ? `${plan.currentUsage + plan.scheduledUsage} current or scheduled assignment${plan.currentUsage + plan.scheduledUsage === 1 ? " uses" : "s use"} this plan. The service will refuse to disable it until all windows end.`
              : "It can't be assigned to merchants until it is re-enabled."
            : "It can be assigned to merchants again."
        }
        confirmLabel={change?.to === "DISABLED" ? "Disable plan" : "Re-enable plan"}
        successMessage={change?.to === "DISABLED" ? "Plan disabled" : "Plan re-enabled"}
        tone={change?.to === "DISABLED" ? "danger" : "default"}
        reason={{
          label: "Reason",
          placeholder:
            change?.to === "DISABLED" ? "e.g. Replaced by a new plan" : "e.g. Offered again",
        }}
        onConfirm={({ reason, idempotencyKey }) =>
          change
            ? setPayoutFeePlanStatusAction({
                id: plan.id,
                status: change.to,
                reason,
                updatedAt: plan.updatedAt,
                idempotencyKey,
              })
            : Promise.resolve({ success: false, message: "Nothing to change" })
        }
        onDone={(message) => {
          setChange(null);
          setNotice(message);
          router.refresh();
        }}
        onStale={() => router.refresh()}
      />
    </div>
  );
}
