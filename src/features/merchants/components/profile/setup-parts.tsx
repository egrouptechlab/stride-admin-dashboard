import { type ReactNode } from "react";

export type Done = (message: string) => void;

export const formValues = (form: HTMLFormElement) =>
  Object.fromEntries(new FormData(form)) as Record<string, string>;

/** A card on a setup tab: a heading row with its actions, then the content. */
export function SetupCard({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-psp-line surface-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3 className="text-title font-semibold text-psp-ink">{title}</h3>
          {description && <p className="text-note text-psp-muted">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

/** One label/value line in a settings summary. */
export function SettingRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-note font-medium text-psp-muted">{label}</dt>
      <dd className="text-body text-psp-ink">{children}</dd>
    </div>
  );
}
