"use client";
import { ArrowDown, ArrowUp, Eye, Pencil, Trash2 } from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { RowActions } from "@/components/data-table/row-actions";
import { Button } from "@/components/ui/button";
import type { StageView } from "../api";

const tag = "whitespace-nowrap rounded-md px-2 py-0.5 text-[12px] font-semibold";

/**
 * The pathway's stages in step order, in the users table's design: the step, the stage's
 * name and code, its tags, where it's recorded and how long it takes, arrows to reorder it,
 * and a menu to view, rename or remove it.
 */
export function StageList({
  stages,
  accent,
  canRemove,
  removeNote,
  onOpen,
  onMove,
  onRename,
  onRemove,
}: {
  stages: StageView[];
  /** The pillar's colour, for the step numbers. */
  accent: string;
  /** False on field pipelines, whose stages the backend never removes. */
  canRemove: boolean;
  /** Why Remove is off, for its tooltip. */
  removeNote?: string;
  onOpen: (stage: StageView) => void;
  onMove: (stage: StageView, direction: "up" | "down") => void;
  onRename: (stage: StageView) => void;
  onRemove: (stage: StageView) => void;
}) {
  const last = stages.length - 1;
  const position = (stage: StageView) => stages.indexOf(stage);
  const columns: DataColumn<StageView>[] = [
    {
      id: "step",
      header: "Step",
      cell: (stage) => (
        <span
          className="flex size-[30px] items-center justify-center rounded-lg text-[13px] font-bold"
          style={{ backgroundColor: `${accent}1A`, color: accent }}
        >
          {position(stage) + 1}
        </span>
      ),
    },
    {
      id: "stage",
      header: "Stage",
      cell: (stage) => (
        <div className="flex min-w-0 flex-col">
          <button
            type="button"
            onClick={() => onOpen(stage)}
            aria-label={`Open ${stage.name}`}
            className="w-fit whitespace-nowrap text-left font-semibold text-creaw-ink underline decoration-creaw-line-strong underline-offset-[3px] hover:text-primary hover:decoration-primary focus-visible:outline-2 focus-visible:outline-primary"
          >
            {stage.name}
          </button>
          {stage.code && (
            <span className="font-mono text-[12px] text-creaw-faint">{stage.code}</span>
          )}
        </div>
      ),
    },
    {
      id: "type",
      header: "Type",
      cell: (stage) => {
        const index = position(stage);
        return (
          <div className="flex flex-wrap gap-1.5">
            {index === 0 && (
              <span className={`${tag} bg-[#E7EEF8] text-[#2F5E9A]`}>Entry stage</span>
            )}
            {index === last && index !== 0 && (
              <span className={`${tag} bg-[#E7EEF8] text-[#2F5E9A]`}>Exit stage</span>
            )}
            <span
              className={`${tag} ${stage.is_optional ? "bg-[#FDEFD9] text-[#9A5A0E]" : "bg-[#E3F3EA] text-[#1F7A4D]"}`}
            >
              {stage.is_optional ? "Optional" : "Required"}
            </span>
          </div>
        );
      },
    },
    {
      id: "tool",
      header: "Recorded in",
      cell: (stage) => (
        <span className="whitespace-nowrap text-[13.5px] text-creaw-ink-soft">
          {stage.system_tool ?? "—"}
        </span>
      ),
    },
    {
      id: "duration",
      header: "Typical duration",
      cell: (stage) => (
        <span className="whitespace-nowrap text-[13.5px] text-creaw-ink-soft">
          {stage.typical_duration ?? "—"}
        </span>
      ),
    },
    {
      id: "order",
      header: "Order",
      cell: (stage) => {
        const index = position(stage);
        return (
          <div className="flex gap-1">
            <Button
              size="icon-sm"
              variant="outline"
              aria-label={`Move ${stage.name} up`}
              disabled={index === 0}
              onClick={() => onMove(stage, "up")}
            >
              <ArrowUp />
            </Button>
            <Button
              size="icon-sm"
              variant="outline"
              aria-label={`Move ${stage.name} down`}
              disabled={index === last}
              onClick={() => onMove(stage, "down")}
            >
              <ArrowDown />
            </Button>
          </div>
        );
      },
    },
  ];
  return (
    <DataTable
      framed={false}
      look="modern"
      label="Stages"
      columns={columns}
      rows={stages}
      getRowId={(stage) => stage.id}
      rowActions={(stage) => (
        <RowActions
          label={stage.name}
          actions={[
            { label: "View details", icon: Eye, onSelect: () => onOpen(stage) },
            { label: "Rename", icon: Pencil, onSelect: () => onRename(stage) },
            {
              label: canRemove ? "Remove stage" : (removeNote ?? "Can't be removed"),
              icon: Trash2,
              destructive: true,
              // A pipeline needs at least one stage, and field pipelines keep theirs.
              disabled: !canRemove || stages.length <= 1,
              onSelect: () => onRemove(stage),
            },
          ]}
        />
      )}
    />
  );
}
