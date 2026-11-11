import { Clock } from "lucide-react";
import { slaState } from "@/lib/time";
import { StatusBadge } from "./status-badge";

/** Time left before a case's SLA deadline, or how long it is overdue (spec COL-04). */
export function SlaBadge({
  createdAt,
  slaSeconds,
  now,
}: {
  createdAt: string;
  slaSeconds: number;
  /** Injectable for a stable render; defaults to the current time. */
  now?: Date;
}) {
  const state = slaState(createdAt, slaSeconds, now);
  return (
    <StatusBadge tone={state.tone}>
      <Clock size={12} aria-hidden="true" />
      {state.label}
    </StatusBadge>
  );
}
