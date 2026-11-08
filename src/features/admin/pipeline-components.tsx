"use client";
import { isPillarShown, pillarLookBySlug } from "@/components/portal/pillars";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  CircleDashed,
  GitBranch,
  History,
  Layers3,
  ListChecks,
  Plus,
  Smartphone,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { FormBanner } from "@/components/ui/form-banner";
import { ListStats } from "@/components/data-table/list-stats";
import { SegmentedFilter } from "@/components/ui/segmented-filter";
import { StatusBadge } from "@/components/ui/status-badge";
import { PathwayStrip } from "./pipelines/pathway-strip";
import { StageConfirmDialog, StageFormDialog } from "./pipelines/stage-dialogs";
import { StageDrawer } from "./pipelines/stage-drawer";
import { StageList } from "./pipelines/stage-list";
import {
  pillarColor,
  type PipelinePillar,
  type PipelineRecord,
  type StageModal,
} from "./pipelines/types";

export type { PipelineRecord };

/** A pillar's live pipeline: its active one, newest first; older versions are superseded. */
function currentPipeline(pipelines: PipelineRecord[], pillarId: number | undefined) {
  return pipelines
    .filter((row) => row.pillar_id === pillarId && !row.is_deleted)
    .sort(
      (a, b) =>
        Number(b.status === "ACTIVE") - Number(a.status === "ACTIVE") || b.version - a.version
    )[0];
}

/** Stages recorded in the Android field app; the backend keeps a field pipeline's stages. */
const isFieldPipeline = (pipeline: PipelineRecord) =>
  pipeline.version >= 2 ||
  pipeline.stages.some((stage) => /field app/i.test(stage.system_tool ?? ""));

/**
 * Pipeline & stage configuration: a pillar picker, then that pillar's pathway as a strip
 * and as a table of stages, each opening a detail panel. Every change goes through a
 * confirming dialog and refreshes the route.
 */
export function PipelineContent({
  pillars,
  pipelines,
  canViewAudit = false,
}: {
  pillars: PipelinePillar[];
  pipelines: PipelineRecord[];
  canViewAudit?: boolean;
}) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState(pillars[0]?.id ?? 0);
  const [modal, setModal] = useState<StageModal | null>(null);
  const [openStageId, setOpenStageId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState("");
  const selected = pillars.find((row) => row.id === selectedId) ?? pillars[0];
  const pipeline = currentPipeline(pipelines, selected?.id);
  const stages = pipeline?.stages ?? [];
  const look = selected ? pillarLookBySlug(selected.code) : undefined;
  const accent = selected ? pillarColor(selected.code) : "#B4552E";
  const tint = look?.tint ?? "#FBEDE5";
  const field = pipeline ? isFieldPipeline(pipeline) : false;
  const earlier = pipelines.filter(
    (row) => row.pillar_id === selected?.id && row.id !== pipeline?.id && !row.is_deleted
  ).length;
  const optional = stages.filter((stage) => stage.is_optional).length;
  const openStage = stages.find((stage) => stage.id === openStageId) ?? null;
  // Leadership has a pillar but no pathway yet; offer to create it when it's shown.
  const leadershipWaiting =
    selected?.code.toLowerCase() === "leadership" && !pipeline && isPillarShown("leadership");

  const close = () => setModal(null);
  const done = (message: string) => {
    setModal(null);
    setFeedback(message);
    router.refresh();
  };
  const stats = [
    { icon: Layers3, value: stages.length, label: "Stages" },
    { icon: ListChecks, value: stages.length - optional, label: "Required" },
    { icon: CircleDashed, value: optional, label: "Optional" },
    {
      icon: GitBranch,
      value: pipeline ? `v${pipeline.version}` : "—",
      label: earlier ? `Version · ${earlier} earlier` : "Version",
    },
  ];

  return (
    <div className="space-y-5">
      <SegmentedFilter
        label="Pillar"
        value={String(selected?.id ?? "")}
        onChange={(value) => {
          setSelectedId(Number(value));
          setOpenStageId(null);
          setFeedback("");
        }}
        options={pillars.map((pillar) => ({
          value: String(pillar.id),
          label: pillarLookBySlug(pillar.code)?.name ?? pillar.name,
          dot: pillarColor(pillar.code),
          count: currentPipeline(pipelines, pillar.id)?.stages.length ?? 0,
        }))}
      />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="font-heading text-[26px] font-bold leading-tight">
              {pipeline?.name ?? `${selected?.name ?? "Pillar"} pathway`}
            </h2>
            {pipeline && (
              <StatusBadge dot tone={pipeline.status === "ACTIVE" ? "success" : "neutral"}>
                {pipeline.status === "ACTIVE" ? "Active" : pipeline.status.toLowerCase()}
              </StatusBadge>
            )}
            {field && (
              <StatusBadge tone="info">
                <Smartphone aria-hidden="true" className="size-3.5" />
                Field app
              </StatusBadge>
            )}
          </div>
          <p className="text-[14.5px] text-creaw-body">
            {pipeline
              ? `Version ${pipeline.version} · ${stages.length} stages. The steps a ${selected?.name ?? "pillar"} participant moves through, in order.`
              : `${selected?.name ?? "This pillar"} has no pathway yet, so participants can't be staged in it.`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canViewAudit && (
            <Link
              href="/audit?module=stage_definition"
              className={buttonVariants({ variant: "outline" })}
            >
              <History />
              Stage history
            </Link>
          )}
          {pipeline && (
            <Button onClick={() => setModal({ kind: "add" })}>
              <Plus />
              Add stage
            </Button>
          )}
        </div>
      </div>
      <FormBanner tone="success">{feedback}</FormBanner>
      {pipeline ? (
        <>
          <ListStats items={stats} />
          {field && (
            <p className="flex items-start gap-3 rounded-xl border border-[#C9D8EE] bg-[#F1F5FB] px-4 py-3 text-[13.5px] leading-relaxed text-[#2F4E7A]">
              <Smartphone aria-hidden="true" size={18} className="mt-0.5 shrink-0" />
              Field staff record these stages in the Android app. You can add, rename and reorder
              stages, and the app picks up the changes on its next sync. Stages can&apos;t be
              removed from a field pathway, because past records point at them.
            </p>
          )}
          <PathwayStrip
            stages={stages}
            accent={accent}
            tint={tint}
            onOpen={(stage) => setOpenStageId(stage.id)}
          />
          <section className="overflow-hidden rounded-2xl border border-creaw-line bg-white">
            <StageList
              stages={stages}
              accent={accent}
              canRemove={!field}
              removeNote="Kept in field pathways"
              onOpen={(stage) => setOpenStageId(stage.id)}
              onMove={(stage, direction) => setModal({ kind: "move", stage, direction })}
              onRename={(stage) => setModal({ kind: "rename", stage })}
              onRemove={(stage) => setModal({ kind: "remove", stage })}
            />
            <p className="border-t border-creaw-divider px-5 py-3.5 text-[12.5px] text-creaw-faint">
              Reordering renumbers the steps. Records already at a stage keep it, along with their
              history.
            </p>
          </section>
        </>
      ) : (
        <section className="flex flex-col items-start gap-3 rounded-2xl border border-dashed border-creaw-line-strong bg-white p-8">
          <span
            aria-hidden="true"
            className="flex size-11 items-center justify-center rounded-full"
            style={{ backgroundColor: tint, color: accent }}
          >
            <GitBranch size={20} />
          </span>
          <h3 className="font-heading text-xl font-bold">
            Create {selected?.name ?? "this pillar"}&apos;s pathway
          </h3>
          <p className="max-w-lg text-sm text-creaw-body">
            Name the pathway and its first and last stages. You can add the stages in between
            afterwards.
            {leadershipWaiting && " Leadership is waiting on this before staff can stage anyone."}
          </p>
          <Button onClick={() => setModal({ kind: "create" })}>
            <Plus />
            Create pipeline
          </Button>
        </section>
      )}
      <StageDrawer
        stage={modal === null ? openStage : null}
        position={openStage ? stages.indexOf(openStage) + 1 : 0}
        total={stages.length}
        pillar={selected}
        pillars={pillars}
        onClose={() => setOpenStageId(null)}
        onRename={() => openStage && setModal({ kind: "rename", stage: openStage })}
      />
      <StageFormDialog
        modal={modal}
        pillar={selected}
        pipeline={pipeline}
        stages={stages}
        onClose={close}
        onDone={done}
      />
      <StageConfirmDialog modal={modal} pillarName={selected?.name} onClose={close} onDone={done} />
    </div>
  );
}
