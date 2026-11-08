"use client";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RecordDrawer } from "@/components/ui/record-drawer";
import { FieldGrid, SectionTitle } from "@/components/ui/record-parts";
import { StatusBadge } from "@/components/ui/status-badge";
import { pillarLookBySlug } from "@/components/portal/pillars";
import type { StageView } from "../api";
import type { PipelinePillar } from "./types";

/** A free-text detail as a card; "Not recorded" when the stage leaves it blank. */
function Detail({ title, text }: { title: string; text: string | null | undefined }) {
  return (
    <section className="flex flex-col gap-2">
      <SectionTitle>{title}</SectionTitle>
      <p
        className={`whitespace-pre-line rounded-[14px] border border-creaw-line bg-white px-4 py-3 text-[14.5px] leading-relaxed ${text ? "text-creaw-ink" : "text-creaw-faint"}`}
      >
        {text || "Not recorded"}
      </p>
    </section>
  );
}

/** One stage of a pillar's pathway, with everything the backend keeps about it. */
export function StageDrawer({
  stage,
  position,
  total,
  pillar,
  pillars,
  onClose,
  onRename,
}: {
  stage: StageView | null;
  /** The stage's place in the pathway, from 1. */
  position: number;
  total: number;
  pillar: PipelinePillar | undefined;
  pillars: PipelinePillar[];
  onClose: () => void;
  onRename: () => void;
}) {
  if (!stage) return null;
  const look = pillar ? pillarLookBySlug(pillar.code) : undefined;
  const leadsTo = stage.leads_to_pillar_id
    ? (pillars.find((row) => row.id === stage.leads_to_pillar_id)?.name ?? "Another pillar")
    : null;
  const role =
    position === 1 ? "Entry stage" : position === total ? "Exit stage" : `Stage ${position}`;
  return (
    <RecordDrawer
      open
      size="wide"
      onClose={onClose}
      initials={String(position)}
      accent={look?.color}
      tint={look?.tint}
      kind={`${pillar?.name ?? "Pipeline"} · stage ${position} of ${total}`}
      title={stage.name}
      subtitle={stage.code ?? undefined}
      status={
        <span className="flex flex-wrap gap-2">
          <StatusBadge tone="info">{role}</StatusBadge>
          <StatusBadge tone={stage.is_optional ? "warning" : "success"}>
            {stage.is_optional ? "Optional" : "Required"}
          </StatusBadge>
        </span>
      }
      actions={
        <Button variant="outline" size="sm" onClick={onRename}>
          <Pencil />
          Rename
        </Button>
      }
      tabs={[
        {
          id: "overview",
          label: "Overview",
          content: (
            <div className="grid gap-[22px] lg:grid-cols-2">
              <div className="flex flex-col gap-[22px]">
                <section className="flex flex-col gap-2.5">
                  <SectionTitle>At a glance</SectionTitle>
                  <FieldGrid
                    fields={[
                      ["Step", `${position} of ${total}`],
                      ["Code", stage.code ?? "—"],
                      ["Recorded in", stage.system_tool ?? "—"],
                      ["Typical duration", stage.typical_duration ?? "—"],
                      ["Leads to", leadsTo ?? "Stays in this pillar"],
                      ["Participants", stage.is_optional ? "May skip it" : "Must complete it"],
                    ]}
                  />
                </section>
                <Detail title="Description" text={stage.description} />
                <Detail title="What starts it" text={stage.trigger_description} />
              </div>
              <div className="flex flex-col gap-[22px]">
                <Detail title="Key activities" text={stage.key_activities} />
                <Detail title="Documents needed" text={stage.documents_needed} />
                <Detail title="Done when" text={stage.completion_criteria} />
              </div>
            </div>
          ),
        },
      ]}
    />
  );
}
