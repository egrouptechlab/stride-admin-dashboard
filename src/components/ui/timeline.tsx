import { ArrowRight } from "lucide-react";
import { statusLook, type StatusLooks } from "@/lib/status";
import { formatDateTime } from "@/lib/time";
import { JsonViewer } from "./json-viewer";
import { StatusBadge } from "./status-badge";

/** One status change of an attempt (`push_attempt_event`, `payout_attempt_event`, …). */
export interface TimelineEvent {
  id: string;
  /** ISO-8601 UTC. */
  at: string;
  fromStatus: string | null;
  toStatus: string;
  /** `API`, `CALLBACK`, `POLLER`, `STATUS_QUERY`, `OPS` or `SYSTEM`. */
  source: string;
  /** The provider's result code and message, verbatim. */
  resultCode?: string | null;
  resultMessage?: string | null;
  /** The raw provider payload, opened read-only. */
  payload?: unknown;
}

/** One attempt (a push, a payout submission, a webhook delivery) and its events. */
export interface TimelineAttempt {
  id: string;
  /** e.g. "Attempt 2 · M-Pesa B2C". */
  title: string;
  status: string;
  events: TimelineEvent[];
}

/**
 * A transaction's attempts and their events as one ordered timeline, oldest first (spec X-07):
 * from → to status, the source, the provider's code and message as received, the time in EAT,
 * and the raw payload on demand.
 */
export function Timeline({
  attempts,
  looks,
}: {
  attempts: TimelineAttempt[];
  /** The status vocabulary's looks, from the feature's model. */
  looks: StatusLooks;
}) {
  if (!attempts.length) return <p className="text-sm text-psp-muted">No attempts yet.</p>;
  return (
    <ol className="flex flex-col gap-5">
      {attempts.map((attempt) => {
        const status = statusLook(looks, attempt.status);
        const events = [...attempt.events].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
        return (
          <li key={attempt.id} className="rounded-xl border border-psp-line bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-psp-divider px-4 py-3">
              <h3 className="text-sm font-semibold text-psp-ink">{attempt.title}</h3>
              <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
            </div>
            <ol className="relative flex flex-col gap-4 px-4 py-4">
              {events.map((event) => {
                const from = event.fromStatus ? statusLook(looks, event.fromStatus) : null;
                const to = statusLook(looks, event.toStatus);
                return (
                  <li key={event.id} className="relative flex gap-3 pl-5">
                    <span
                      aria-hidden="true"
                      className="absolute top-1.5 left-0 size-2.5 rounded-full border-2 border-psp-brand bg-white"
                    />
                    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        {from && (
                          <>
                            <StatusBadge tone={from.tone}>{from.label}</StatusBadge>
                            <ArrowRight size={14} aria-label="to" className="text-psp-faint" />
                          </>
                        )}
                        <StatusBadge tone={to.tone}>{to.label}</StatusBadge>
                        <span className="rounded-md bg-psp-neutral-soft px-2 py-0.5 font-mono text-[11.5px] font-semibold text-psp-body">
                          {event.source}
                        </span>
                        <time dateTime={event.at} className="text-[12.5px] text-psp-muted">
                          {formatDateTime(event.at)}
                        </time>
                      </div>
                      {(event.resultCode || event.resultMessage) && (
                        <p className="font-mono text-[12.5px] break-words text-psp-ink-soft">
                          {event.resultCode && (
                            <span className="font-semibold">{event.resultCode}</span>
                          )}
                          {event.resultCode && event.resultMessage && " · "}
                          {event.resultMessage}
                        </p>
                      )}
                      {event.payload !== undefined && event.payload !== null && (
                        <div>
                          <JsonViewer value={event.payload} title={`Payload · ${attempt.title}`} />
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </li>
        );
      })}
    </ol>
  );
}
