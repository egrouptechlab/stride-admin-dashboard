"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FieldError, fieldId, fieldProps } from "@/components/ui/field-error";
import { FormBanner } from "@/components/ui/form-banner";
import { Money } from "@/components/ui/money";
import { MoneyInput } from "@/components/ui/money-input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { StatusBadge } from "@/components/ui/status-badge";
import { useSubmissionKey } from "@/components/ui/use-submission-key";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { loadAdjustmentAccountsAction, prepareAdjustmentAction } from "../adjustment-actions";
import {
  MAX_LINES,
  adjustmentBody,
  adjustmentHref,
  adjustmentProblems,
  entryTotals,
  type AdjustmentAccount,
  type AdjustmentDraft,
  type DraftLine,
} from "../adjustments";
import { ACCOUNT_TYPE_LABELS } from "../service/model";

type Line = DraftLine & { key: number };

const labelClass = "text-body font-semibold text-psp-ink-soft";

/**
 * FIN-06: the balanced-entry editor. One currency, active accounts only, each line a debit or a
 * credit, running totals and the difference as you type (exact, on whole-unit strings). Saving
 * sends it for approval by another person in Finance; nothing is posted until then. One
 * idempotency key per submission, so a double click saves once.
 */
export function AdjustmentEditor({
  currencies,
  corrects,
}: {
  /** The currencies the ledger has accounts in. */
  currencies: string[];
  /** A reference to start from, e.g. `ledger_entry:70412` from an entry. */
  corrects?: string;
}) {
  const router = useRouter();
  const nextKey = useRef(2);
  const [currency, setCurrency] = useState(currencies[0] ?? "KES");
  const [description, setDescription] = useState("");
  const [reference, setReference] = useState(corrects ?? "");
  const [lines, setLines] = useState<Line[]>([
    { key: 0, accountId: null, debit: "", credit: "" },
    { key: 1, accountId: null, debit: "", credit: "" },
  ]);
  const [accounts, setAccounts] = useState<{ currency: string; items: AdjustmentAccount[] } | null>(
    null
  );
  const [accountsError, setAccountsError] = useState("");
  const [shown, setShown] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submission = useSubmissionKey();

  // The picker offers the currency's active accounts; changing currency starts the lines over.
  useEffect(() => {
    let active = true;
    loadAdjustmentAccountsAction({ currency })
      .then((result) => {
        if (!active) return;
        if (result.success && result.data) {
          setAccounts({ currency, items: result.data });
          setAccountsError("");
        } else setAccountsError(result.message);
      })
      .catch(() => active && setAccountsError("Could not load ledger accounts. Try again."));
    return () => {
      active = false;
    };
  }, [currency]);
  const options = accounts?.currency === currency ? accounts.items : [];
  const byId = new Map(options.map((account) => [account.id, account]));

  const draft: AdjustmentDraft = {
    currency,
    description,
    source_reference: reference,
    lines: lines.map(({ accountId, debit, credit }) => ({ accountId, debit, credit })),
  };
  const totals = entryTotals(draft.lines);
  const gap = BigInt(totals.difference);

  const update = (key: number, change: Partial<DraftLine>) =>
    setLines((current) =>
      current.map((line) => (line.key === key ? { ...line, ...change } : line))
    );
  /** Shown problems clear as the field they're on changes; the rest wait for the next save. */
  const clear = (...fields: string[]) =>
    setShown((current) => {
      const next = { ...current };
      for (const field of fields) delete next[field];
      return next;
    });

  async function save() {
    const problems = adjustmentProblems(draft);
    setShown(problems);
    setError("");
    const body = adjustmentBody(draft);
    if (!body) {
      setError("Check the highlighted fields.");
      return;
    }
    setBusy(true);
    try {
      const result = await prepareAdjustmentAction({
        draft,
        idempotencyKey: submission.keyFor(body),
      });
      if (result.success && result.adjustmentId) {
        toast.success(result.message);
        router.push(adjustmentHref(result.adjustmentId));
        return;
      }
      setShown(result.fieldErrors ?? {});
      setError(result.message);
    } catch {
      setError("Could not save the adjustment. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) void save();
      }}
    >
      <FormBanner tone="error">{error}</FormBanner>

      <section className="grid gap-4 rounded-xl border border-psp-line surface-card px-5 py-5 md:grid-cols-[160px_1fr]">
        <div className="flex flex-col gap-1 md:col-span-2">
          <h2 className="text-title font-semibold text-psp-ink">Adjustment details</h2>
          <p className="text-note text-psp-muted">
            Explain what this entry corrects before adding its debit and credit lines.
          </p>
        </div>
        <div>
          <label htmlFor={fieldId("currency")} className={labelClass}>
            Currency <span className="text-psp-danger">*</span>
          </label>
          <SearchableSelect
            label="Currency"
            value={currency}
            required
            onChange={(next) => {
              setCurrency(next ?? currency);
              setLines((current) => current.map((line) => ({ ...line, accountId: null })));
              clear("currency");
            }}
            options={currencies.map((code) => ({ value: code, label: code }))}
            emptyLabel="Choose a currency"
            inputClassName={cn(fieldProps(shown, "currency").className, "mt-0")}
          />
          <FieldError errors={shown} name="currency" />
        </div>
        <div>
          <label htmlFor={fieldId("source_reference")} className={labelClass}>
            Corrects <span className="text-psp-danger">*</span>
          </label>
          <input
            {...fieldProps(shown, "source_reference")}
            value={reference}
            maxLength={80}
            placeholder="e.g. received_payment:8812, ledger_entry:70412 or a bank reference"
            onChange={(event) => {
              setReference(event.target.value);
              clear("source_reference");
            }}
            className={cn(fieldProps(shown, "source_reference").className, "mt-1.5 font-mono")}
          />
          <FieldError errors={shown} name="source_reference" />
        </div>
        <div className="md:col-span-2">
          <label htmlFor={fieldId("description")} className={labelClass}>
            Description <span className="text-psp-danger">*</span>
          </label>
          <textarea
            {...fieldProps(shown, "description")}
            rows={2}
            maxLength={255}
            value={description}
            placeholder="What went wrong and what this puts right"
            onChange={(event) => {
              setDescription(event.target.value);
              clear("description");
            }}
            className={cn(fieldProps(shown, "description").className, "mt-1.5 resize-y")}
          />
          <FieldError errors={shown} name="description" />
        </div>
      </section>

      <section
        aria-label="Journal lines"
        className="flex flex-col gap-3 rounded-xl border border-psp-line surface-card px-5 py-5"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-title font-semibold text-psp-ink">Journal lines</h2>
          <p className="text-note text-psp-muted">
            Each line is a debit or a credit. Active {currency} accounts only; each once.
          </p>
        </div>
        {accountsError && <FormBanner tone="error">{accountsError}</FormBanner>}
        <ol className="flex flex-col gap-3">
          {lines.map((line, index) => {
            const at = `lines.${index}`;
            const account = line.accountId ? byId.get(line.accountId) : undefined;
            return (
              <li
                key={line.key}
                className="grid gap-3 rounded-xl border border-psp-divider p-3 md:grid-cols-[minmax(0,1fr)_170px_170px_auto] md:items-start"
              >
                <div>
                  <span className={labelClass}>Account {index + 1}</span>
                  <SearchableSelect
                    label={`Account on line ${index + 1}`}
                    options={options.map((item) => ({
                      value: item.id,
                      label: item.name,
                      group: ACCOUNT_TYPE_LABELS[item.accountType] ?? item.accountType,
                    }))}
                    value={line.accountId}
                    onChange={(value) => {
                      update(line.key, { accountId: value ? Number(value) : null });
                      clear(`${at}.account_id`);
                    }}
                    emptyLabel={accounts ? "Choose an account" : "Loading accounts…"}
                    disabled={!accounts}
                    className="mt-1.5"
                  />
                  {account?.balance != null && (
                    <p className="mt-1 text-note text-psp-body">
                      Balance now <Money amount={account.balance} currency={currency} problem />
                    </p>
                  )}
                  <FieldError errors={shown} name={`${at}.account_id`} />
                </div>
                <MoneyInput
                  label="Debit"
                  name={`${at}.debit`}
                  currency={currency}
                  value={line.debit}
                  errors={shown}
                  onChange={(value) => {
                    update(line.key, { debit: value, ...(value ? { credit: "" } : {}) });
                    clear(`${at}.debit`, `${at}.credit`, "lines");
                  }}
                />
                <MoneyInput
                  label="Credit"
                  name={`${at}.credit`}
                  currency={currency}
                  value={line.credit}
                  errors={shown}
                  onChange={(value) => {
                    update(line.key, { credit: value, ...(value ? { debit: "" } : {}) });
                    clear(`${at}.debit`, `${at}.credit`, "lines");
                  }}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="md:mt-7"
                  disabled={lines.length <= 2}
                  aria-label={`Remove line ${index + 1}`}
                  onClick={() => {
                    setLines((current) => current.filter((item) => item.key !== line.key));
                    setShown({});
                  }}
                >
                  <Trash2 aria-hidden />
                </Button>
              </li>
            );
          })}
        </ol>
        <div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={lines.length >= MAX_LINES}
            onClick={() =>
              setLines((current) => [
                ...current,
                { key: nextKey.current++, accountId: null, debit: "", credit: "" },
              ])
            }
          >
            <Plus aria-hidden />
            Add line
          </Button>
        </div>

        <dl
          aria-live="polite"
          aria-atomic="true"
          className="mt-1 grid grid-cols-3 gap-3 rounded-xl border border-psp-line bg-psp-header px-4 py-3 text-body"
        >
          <div className="col-span-3 flex items-center justify-between gap-3 border-b border-psp-line pb-3">
            <dt className="text-note font-semibold text-psp-ink">Balance check</dt>
            <dd>
              <StatusBadge tone={totals.balanced ? "success" : "warning"}>
                {totals.balanced ? "Balanced" : "Difference remains"}
              </StatusBadge>
            </dd>
          </div>
          <div>
            <dt className="text-note text-psp-muted">Debits</dt>
            <dd className="font-semibold">
              <Money amount={totals.debit} currency={currency} />
            </dd>
          </div>
          <div>
            <dt className="text-note text-psp-muted">Credits</dt>
            <dd className="font-semibold">
              <Money amount={totals.credit} currency={currency} />
            </dd>
          </div>
          <div>
            <dt className="text-note text-psp-muted">Difference</dt>
            <dd
              className={cn(
                "font-semibold",
                totals.balanced ? "text-psp-success" : gap !== BigInt(0) && "text-psp-danger"
              )}
            >
              {totals.balanced ? (
                <Money amount="0" currency={currency} />
              ) : gap === BigInt(0) ? (
                "—"
              ) : (
                `${gap > BigInt(0) ? "Debits" : "Credits"} over by ${formatMoney(gap > BigInt(0) ? gap : -gap, currency)}`
              )}
            </dd>
          </div>
        </dl>
        <FieldError errors={shown} name="lines" />
      </section>

      <div className="flex flex-wrap items-center justify-end gap-2.5">
        <p className="mr-auto text-note text-psp-muted">
          Nothing is posted until another person in Finance approves it.
        </p>
        <Button type="button" variant="outline" onClick={() => router.back()} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Send for approval"}
        </Button>
      </div>
    </form>
  );
}
