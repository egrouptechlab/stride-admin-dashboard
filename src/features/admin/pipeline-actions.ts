"use server";
/**
 * Server Actions for pipeline creation and stage add, rename, move and removal.
 *
 * Each action re-checks the session and validates its input with Zod before
 * checking permission (and pillar scope where it applies), then calls the
 * feature API and revalidates affected routes. The API enforces the same
 * rules again and writes the audit entry; these checks only fail fast.
 */
import { revalidatePath } from "next/cache";
import { actionResult } from "@/lib/api/action-result";
import { withSessionApi } from "@/lib/api/session-api";
import { requireSession } from "@/lib/auth/session-server";
import { hasModulePermission, hasPermission } from "@/lib/auth/permissions";
import { createAdminApi } from "./api";
import {
  pipelineInputSchema,
  stageAddSchema,
  stageMoveSchema,
  stageRemoveSchema,
  stageRenameSchema,
} from "./schemas";

function api() {
  return withSessionApi(createAdminApi);
}
/** The stage's pipeline, read fresh so its pillar decides the permission check. */
async function pipelineOf(pipelineId: number) {
  const client = await api();
  const response = await client.pipeline(pipelineId);
  return response.success && response.data ? { client, pipeline: response.data } : null;
}
function refresh() {
  revalidatePath("/admin/pipelines");
}
export async function createPipelineAction(input: unknown) {
  const session = await requireSession();
  const parsed = pipelineInputSchema.safeParse(input);
  if (!parsed.success) return actionResult(422, "Check pipeline details");
  if (!hasPermission(session.grants, "MASTER_DATA_WRITE", { pillarId: parsed.data.pillarId }))
    return actionResult(403, "Permission denied");
  try {
    const response = await (
      await api()
    ).createPipeline({
      pillar_id: parsed.data.pillarId,
      name: parsed.data.name,
      first_stage: parsed.data.firstStage,
      last_stage: parsed.data.lastStage,
    });
    if (response.success) refresh();
    return actionResult(response.resultCode, response.message, response.data?.id);
  } catch {
    return actionResult(500, "Could not create pipeline");
  }
}
export async function addStageAction(input: unknown) {
  const session = await requireSession();
  const parsed = stageAddSchema.safeParse(input);
  if (!parsed.success) return actionResult(422, "Check stage details");
  if (!hasModulePermission(session.grants, "MASTER_DATA_WRITE"))
    return actionResult(403, "Permission denied");
  try {
    const client = await api();
    const pipelineResponse = await client.pipeline(parsed.data.pipelineId);
    const pipeline = pipelineResponse.data;
    if (
      !pipelineResponse.success ||
      !pipeline ||
      !hasPermission(session.grants, "MASTER_DATA_WRITE", { pillarId: pipeline.pillar_id })
    )
      return actionResult(403, "Permission denied");
    const response = await client.stageCommand(pipeline.id, {
      action: "ADD",
      name: parsed.data.name,
      position: parsed.data.position,
    });
    if (response.success) refresh();
    return actionResult(response.resultCode, response.message, response.data?.id);
  } catch {
    return actionResult(500, "Could not add stage");
  }
}
async function changeStage(
  input: unknown,
  schema: typeof stageRenameSchema | typeof stageMoveSchema | typeof stageRemoveSchema,
  command: "rename" | "move" | "remove"
) {
  const session = await requireSession();
  const parsed = schema.safeParse(input);
  if (!parsed.success) return actionResult(422, "Check stage details");
  if (!hasModulePermission(session.grants, "MASTER_DATA_WRITE"))
    return actionResult(403, "Permission denied");
  try {
    const context = await pipelineOf(parsed.data.pipelineId);
    if (
      !context ||
      !hasPermission(session.grants, "MASTER_DATA_WRITE", {
        pillarId: context.pipeline.pillar_id,
      })
    )
      return actionResult(403, "Permission denied");
    const values = parsed.data as { stageId: number; name?: string; direction?: "up" | "down" };
    const { stageId } = values;
    const response = await context.client.stageCommand(
      context.pipeline.id,
      command === "rename"
        ? { action: "RENAME", stageId, name: values.name ?? "" }
        : command === "move"
          ? { action: "MOVE", stageId, direction: values.direction === "up" ? "UP" : "DOWN" }
          : { action: "REMOVE", stageId }
    );
    if (response.success) refresh();
    return actionResult(response.resultCode, response.message, response.data?.id);
  } catch {
    return actionResult(500, "Could not update stage");
  }
}
export async function renameStageAction(input: unknown) {
  return changeStage(input, stageRenameSchema, "rename");
}
export async function moveStageAction(input: unknown) {
  return changeStage(input, stageMoveSchema, "move");
}
export async function removeStageAction(input: unknown) {
  return changeStage(input, stageRemoveSchema, "remove");
}
