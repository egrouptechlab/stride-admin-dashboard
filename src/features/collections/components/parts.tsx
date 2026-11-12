import type { ReactNode } from "react";
import Link from "next/link";
import { StatusBadge } from "@/components/ui/status-badge";
import { statusLook, type StatusLooks } from "@/lib/status";
import { formatDateTime } from "@/lib/time";
import { titleCase } from "@/lib/format";
import { WEBHOOK_LOOKS, type WebhookSummary } from "../model";

/** A status value as its badge, with the reason underneath when there is one. */
export function Status({
  looks,
  value,
  description,
}: {
  looks: StatusLooks;
  value: string;
  description?: string | null;
}) {
  const look = statusLook(looks, value);
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <StatusBadge tone={look.tone}>{look.label}</StatusBadge>
      {description && (
        <span className="text-[12.5px] font-normal text-psp-body">{description}</span>
      )}
    </span>
  );
}

/** A titled white card on a detail page. */
export function Card({
  title,
  note,
  children,
}: {
  title: string;
  note?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-heading text-lg font-bold text-psp-ink">{title}</h2>
        {note && <span className="text-[13px] text-psp-muted">{note}</span>}
      </div>
      {children}
    </section>
  );
}

/** A linked record with its status beside it (design system → Cross-links). */
export function RecordLink({
  href,
  label,
  looks,
  status,
}: {
  href: string;
  label: ReactNode;
  looks: StatusLooks;
  status: string;
}) {
  const look = statusLook(looks, status);
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Link href={href} className="font-semibold text-primary underline-offset-2 hover:underline">
        {label}
      </Link>
      <StatusBadge tone={look.tone}>{look.label}</StatusBadge>
    </span>
  );
}

/** The merchant webhooks about a record (COL-05 lists them all; resends come with it). */
export function WebhookList({ webhooks }: { webhooks: WebhookSummary[] }) {
  if (!webhooks.length)
    return (
      <p className="rounded-[14px] border border-psp-line bg-white p-[18px] text-sm text-psp-muted">
        No webhooks for this record. The merchant may not have a webhook URL set.
      </p>
    );
  return (
    <ul className="divide-y divide-psp-divider rounded-[14px] border border-psp-line bg-white">
      {webhooks.map((hook) => (
        <li
          key={hook.id}
          className="flex flex-wrap items-center justify-between gap-3 px-[18px] py-3"
        >
          <div className="flex min-w-0 flex-col gap-0.5">
            <Link
              href={`/collections/webhooks/${hook.id}`}
              className="text-[14.5px] font-semibold text-primary underline-offset-2 hover:underline"
            >
              {titleCase(hook.eventType)}
            </Link>
            <span className="text-[12.5px] text-psp-body">
              Created {formatDateTime(hook.createdAt)} · {hook.attemptCount}{" "}
              {hook.attemptCount === 1 ? "attempt" : "attempts"}
              {hook.nextAttemptAt && ` · next try ${formatDateTime(hook.nextAttemptAt)}`}
            </span>
          </div>
          <Status looks={WEBHOOK_LOOKS} value={hook.status} description={hook.statusDescription} />
        </li>
      ))}
    </ul>
  );
}

export const requestHref = (publicId: string) =>
  `/collections/requests/${encodeURIComponent(publicId)}`;
export const paymentHref = (publicId: string) =>
  `/collections/payments/${encodeURIComponent(publicId)}`;
export const merchantHref = (id: number) => `/onboarding/merchants/${id}`;

/** The merchant's name, linking to its profile only for users who can open it. */
export function MerchantName({
  id,
  name,
  canOpen,
}: {
  id: number | null;
  name: string | null;
  canOpen: boolean;
}) {
  if (id === null || !name) return <>Not allocated</>;
  return canOpen ? (
    <Link href={merchantHref(id)} className="text-primary underline-offset-2 hover:underline">
      {name}
    </Link>
  ) : (
    <>{name}</>
  );
}
