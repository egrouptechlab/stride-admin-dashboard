import { Brain, Handshake, Scale, Users } from "lucide-react";
import { MetricCard } from "@/components/ui/metric-card";
import { StatusBadge } from "@/components/ui/status-badge";
import type { VawgSummary } from "../model";

/** The VAWG page's headline cards, in the pillar's colours; mediation shows to those who may see it. */
export function VawgSummaryCards({
  summary,
  color,
  tint,
}: {
  summary: VawgSummary;
  color: string;
  tint: string;
}) {
  return (
    <div className="grid gap-[18px] sm:grid-cols-2 xl:grid-cols-4">
      <MetricCard
        inline
        label="Survivors supported"
        value={summary.survivors.toLocaleString()}
        icon={<Users />}
        tint={tint}
        ink={color}
        detail={<StatusBadge tone="neutral">enrolled in VAWG</StatusBadge>}
      />
      {summary.openMediations !== null && (
        <MetricCard
          inline
          label="Open mediations"
          value={summary.openMediations.toLocaleString()}
          icon={<Handshake />}
          tint={tint}
          ink={color}
          detail={
            <StatusBadge tone="success">
              {(summary.mediationsResolvedThisQuarter ?? 0).toLocaleString()} resolved this quarter
            </StatusBadge>
          }
        />
      )}
      <MetricCard
        inline
        label="Open legal cases"
        value={summary.openCases.toLocaleString()}
        icon={<Scale />}
        tint={tint}
        ink={color}
        detail={
          <StatusBadge tone="info">{summary.concluded.toLocaleString()} concluded</StatusBadge>
        }
      />
      <MetricCard
        inline
        label="Counselling sessions"
        value={summary.sessions.toLocaleString()}
        icon={<Brain />}
        tint={tint}
        ink={color}
        detail={
          <StatusBadge tone="success">
            {summary.sessionsThisQuarter.toLocaleString()} this quarter
          </StatusBadge>
        }
      />
    </div>
  );
}
