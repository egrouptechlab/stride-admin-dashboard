import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface HeadlineFact {
  label: string;
  /** One value; "—" when there is none. */
  value: ReactNode;
  /** Set references and codes in monospace. */
  mono?: boolean;
}

/**
 * The top of a record's page, like the overview's figure cards: what the record is and its
 * reference, the amount large with its status beside it, the service's message when there is
 * one, then a row of facts, one value each. Actions sit top right.
 */
export function RecordHeadline({
  kind,
  reference,
  amount,
  currency,
  status,
  message,
  facts,
  actions,
}: {
  /** What the record is: "Payout", "Payment request". */
  kind: string;
  reference: string;
  amount: ReactNode;
  currency?: string | null;
  status: ReactNode;
  /** The service's own words on the outcome. */
  message?: string | null;
  facts: readonly HeadlineFact[];
  actions?: ReactNode;
}) {
  return (
    <section
      aria-label={`${kind} ${reference}`}
      className="flex flex-col gap-5 rounded-xl surface-paper px-6 py-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-note font-medium text-psp-muted">{kind}</span>
          <span className="truncate font-mono text-body font-semibold text-psp-ink">
            {reference}
          </span>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="figures text-display font-bold leading-none text-psp-ink">
            {currency && (
              <span className="mr-2 text-heading font-semibold text-psp-muted">{currency}</span>
            )}
            {amount}
          </span>
          {status}
        </div>
        {message && <p className="max-w-3xl text-body text-psp-body">{message}</p>}
      </div>
      {facts.length > 0 && (
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-t border-psp-divider pt-4 md:grid-cols-3 xl:grid-cols-6">
          {facts.map((fact) => (
            <div key={fact.label} className="flex min-w-0 flex-col gap-1">
              <dt className="text-caption font-medium text-psp-muted">{fact.label}</dt>
              <dd
                className={cn(
                  "min-w-0 truncate text-body text-psp-ink",
                  fact.mono && "font-mono text-note font-semibold"
                )}
              >
                {fact.value ?? "—"}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
