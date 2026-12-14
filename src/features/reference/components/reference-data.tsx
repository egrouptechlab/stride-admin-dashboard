"use client";
import { useState } from "react";
import { CircleAlert, CircleCheck, Coins, Globe2, Send } from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { RegisterLayout } from "@/components/data-table/register-layout";
import { ActionDialog } from "@/components/ui/action-dialog";
import { Button } from "@/components/ui/button";
import { fieldProps } from "@/components/ui/field-error";
import { FormBanner } from "@/components/ui/form-banner";
import { FormField } from "@/components/ui/form-field";
import { StatusBadge } from "@/components/ui/status-badge";
import { deliverReferenceAction } from "../actions";
import {
  DELIVERY_TARGETS,
  TARGET_NAMES,
  needsRetry,
  outcomeLook,
  outcomesByTarget,
  type DeliveryResult,
  type DeliveryTarget,
  type ReferenceKind,
} from "../model";

interface Country {
  code: string;
  name: string;
}

/** A service's outcome for the last delivery, or that nothing was sent this visit. */
function Outcome({ result, target }: { result?: DeliveryResult; target: DeliveryTarget }) {
  const outcome = result ? outcomesByTarget(result)[target] : null;
  if (!result) return <span className="text-note text-psp-faint">Not sent this visit</span>;
  if (!outcome)
    return <span className="text-note text-psp-faint">Not sent to {TARGET_NAMES[target]}</span>;
  const look = outcomeLook(outcome);
  return <StatusBadge tone={look.tone}>{look.label}</StatusBadge>;
}

/**
 * Administration → Reference data. identity owns countries and currencies; each delivery pushes
 * identity's full copy to Collection, Payout and Finance and reports what each service answered.
 * Delivering a country delivers its currency first. Outcomes are this visit's only: identity
 * keeps no delivery history beyond its audit log, so the screen never claims an older state.
 */
export function ReferenceData({
  countries,
  countriesError,
}: {
  countries: Country[];
  /** Why the country list couldn't load; currency delivery still works. */
  countriesError: string | null;
}) {
  const [results, setResults] = useState<Record<string, DeliveryResult>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const [lastCurrency, setLastCurrency] = useState<string | null>(null);

  async function deliver(kind: ReferenceKind, code: string): Promise<string | null> {
    setBusy(`${kind}:${code}`);
    setNotice("");
    setError("");
    try {
      const reply = await deliverReferenceAction({
        kind,
        code,
        idempotencyKey: crypto.randomUUID(),
      });
      if (!reply.success || !reply.result) {
        const message = reply.fieldErrors?.code ?? reply.message;
        setError(message);
        return message;
      }
      const result = reply.result;
      setResults((current) => ({ ...current, [`${kind}:${result.code}`]: result }));
      if (kind === "currencies") setLastCurrency(result.code);
      if (needsRetry(result))
        setError(`${result.code} didn't reach every service. Check the outcomes and try again.`);
      else setNotice(`${result.code} delivered to every connected service`);
      return null;
    } catch {
      const message = "Couldn't reach the portal. Check your connection and try again.";
      setError(message);
      return message;
    } finally {
      setBusy(null);
    }
  }

  const delivered = Object.values(results).filter((result) => !needsRetry(result)).length;
  const attention = Object.values(results).filter(needsRetry).length;
  const term = search.trim().toLowerCase();
  const shown = countries.filter(
    (country) =>
      !term || country.name.toLowerCase().includes(term) || country.code.toLowerCase() === term
  );

  const columns: DataColumn<Country>[] = [
    {
      id: "country",
      header: "Country",
      pinned: true,
      cell: (country) => (
        <span className="flex flex-col">
          <span className="font-semibold text-psp-ink">{country.name}</span>
          <span className="font-mono text-note text-psp-muted">{country.code}</span>
        </span>
      ),
    },
    ...DELIVERY_TARGETS.map((target): DataColumn<Country> => ({
      id: target,
      header: TARGET_NAMES[target],
      cell: (country) => <Outcome result={results[`countries:${country.code}`]} target={target} />,
    })),
    {
      id: "deliver",
      header: <span className="sr-only">Deliver</span>,
      className: "text-right",
      cell: (country) => {
        const result = results[`countries:${country.code}`];
        const working = busy === `countries:${country.code}`;
        return (
          <Button
            variant="outline"
            size="sm"
            disabled={busy !== null}
            aria-label={`${result ? "Deliver again" : "Deliver"} ${country.name}`}
            onClick={() => void deliver("countries", country.code)}
          >
            <Send aria-hidden="true" />
            {working ? "Delivering…" : result ? "Deliver again" : "Deliver"}
          </Button>
        );
      },
    },
  ];

  return (
    <>
      <RegisterLayout
        stats={[
          { icon: Globe2, value: countries.length, label: "Countries in identity" },
          { icon: CircleCheck, value: delivered, label: "Delivered this visit", tone: "success" },
          {
            icon: CircleAlert,
            value: attention,
            label: "Need another try",
            tone: attention ? "danger" : undefined,
          },
        ]}
        banner={
          <>
            <p className="text-note text-psp-muted">
              Delivering a country sends its currency first, to Collection, Payout and Finance, then
              the country to Collection and Payout. Each service keeps its own availability settings
              under Configuration.
            </p>
            {countriesError && (
              <FormBanner tone="error">
                The country list couldn&apos;t be loaded: {countriesError}
              </FormBanner>
            )}
            <FormBanner tone="success">{notice}</FormBanner>
            {error && <FormBanner tone="error">{error}</FormBanner>}
          </>
        }
        toolbar={{
          search: {
            value: search,
            onChange: setSearch,
            label: "Search countries",
            placeholder: "Country name or code",
          },
          actions: (
            <Button
              size="lg"
              variant="outline"
              className="h-11 px-4"
              disabled={busy !== null}
              onClick={() => setCurrencyOpen(true)}
            >
              <Coins aria-hidden="true" />
              Deliver a currency
            </Button>
          ),
        }}
        table={
          <DataTable
            label="Countries"
            columns={columns}
            rows={shown}
            getRowId={(country) => country.code}
            filtered={Boolean(term)}
            framed={false}
            openButton={false}
          />
        }
      />
      <CurrencyDialog
        open={currencyOpen}
        busy={busy !== null}
        result={lastCurrency ? (results[`currencies:${lastCurrency}`] ?? null) : null}
        onClose={() => setCurrencyOpen(false)}
        onDeliver={(code) => deliver("currencies", code)}
      />
    </>
  );
}

function CurrencyDialog({
  open,
  busy,
  result,
  onClose,
  onDeliver,
}: {
  open: boolean;
  busy: boolean;
  result: DeliveryResult | null;
  onClose: () => void;
  onDeliver: (code: string) => Promise<string | null>;
}) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  return (
    <ActionDialog
      open={open}
      busy={busy}
      onClose={onClose}
      icon={Coins}
      title="Deliver a currency"
      description="Sends identity's copy of one currency to Collection, Payout and Finance. Use it when a service needs a currency before any of its countries."
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={async (event) => {
          event.preventDefault();
          const code = String(new FormData(event.currentTarget).get("code") ?? "")
            .trim()
            .toUpperCase();
          if (!/^[A-Z]{3}$/.test(code))
            return setErrors({ code: "Use the three-letter ISO code, e.g. KES" });
          setErrors({});
          const problem = await onDeliver(code);
          if (problem) setErrors({ code: problem });
        }}
      >
        <FormField
          label="Currency code"
          name="code"
          errors={errors}
          required
          hint="ISO 4217, e.g. KES"
        >
          <input
            {...fieldProps(errors, "code", true)}
            maxLength={3}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            className={`${fieldProps(errors, "code", true).className} w-32 font-mono uppercase`}
          />
        </FormField>
        {result && (
          <dl className="grid grid-cols-3 gap-3 rounded-xl border border-psp-line px-4 py-3">
            {DELIVERY_TARGETS.map((target) => (
              <div key={target} className="flex flex-col gap-1">
                <dt className="text-note font-medium text-psp-muted">
                  {TARGET_NAMES[target]} · {result.code}
                </dt>
                <dd>
                  <Outcome result={result} target={target} />
                </dd>
              </div>
            ))}
          </dl>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Close
          </Button>
          <Button type="submit" disabled={busy}>
            <Send aria-hidden="true" />
            {busy ? "Delivering…" : "Deliver"}
          </Button>
        </div>
      </form>
    </ActionDialog>
  );
}
