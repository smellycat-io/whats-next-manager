import { getItem, updateItem } from "../db/client";
import { sortKeys } from "../db/keys";
import { isSprintStart } from "life-dashboard-task-rules";
import { badRequest, notFound } from "../http/errors";
import { pickDefinedFields } from "../http/request-body";
import { assertAtMostOneWorkArea } from "./areas";
import { assertValidDesk } from "./desks";
import { assertValidEpic, logEpicChange, moveBetweenEpics, workspaceOfProject } from "./epics";
import { recordFilingLesson, verdictOf } from "./filing-lessons";
import { placeDaysOf, placeOfSavedTask, statusBringsIn } from "./task-places";
import { TaskTarget, assertFitsTarget, assertValidProgram, assertValidTaskFields } from "./task-create";
import { type TaskFields, normalizeSubtasks, validBlockers } from "./tasks";

/** What an update may change. */
export const UPDATABLE_FIELDS = [
  "name",
  "description",
  "deadline",
  "startDate",
  "blockedByTaskIds",
  "projectId",
  "areaIds",
  "priorityLevelId",
  "importance",
  "status",
  "completed",
  "subtasks",
  "assignedToUserId",
  "involvedUserIds",
  "agentState",
  "filingReason",
  "estimatedCost",
  "actualCost",
  "programId",
  "deskId",
  "epicId",
  "reviewedFor",
] as const satisfies readonly (keyof TaskFields)[];

/**
 * Changes a task's fields, for the app's PUT and the manager's
 * update_task alike: validated, its costs, blockers, program and desk
 * checked, and when it was finished kept. With `teachesFiling`, a person's
 * own move or answer on their own task teaches the dispatcher. A new epic
 * puts the task at the bottom of that epic's order; with `logsChanges`, a
 * person's change of it goes in the task's log with an Undo (EPICS.md).
 */
export async function updateTask(target: TaskTarget, taskId: string, body: Partial<TaskFields>, { teachesFiling = false, logsChanges = false } = {}) {
  assertValidTaskFields(body);
  const sk = sortKeys.task.for(taskId);
  // A task turned into an epic changes only through its epic (EPICS.md, From a task), for the manager and connector too.
  if ((await getItem(target.pk, sk))?.convertedToEpicId) throw notFound("Task");
  // Whether someone would be both the Lead and Involved depends on what it has now.
  const touchesPeople = body.assignedToUserId !== undefined || body.involvedUserIds !== undefined;
  if (body.reviewedFor) await assertSprintStart(target, body.reviewedFor);
  await assertFitsTarget(target, body, touchesPeople ? await getItem(target.pk, sk) : undefined);
  const updates = pickDefinedFields(body, UPDATABLE_FIELDS);
  if (body.subtasks !== undefined) updates.subtasks = normalizeSubtasks(body.subtasks);
  // Kept only while true; an estimate answers the question.
  if (body.costUnknown !== undefined) updates.costUnknown = body.costUnknown ? true : null;
  if (typeof body.estimatedCost === "number" && !body.costUnknown) updates.costUnknown = null;
  if (body.blockedByTaskIds !== undefined) {
    updates.blockedByTaskIds = await validBlockers(target.pk, taskId, body.blockedByTaskIds);
  }
  if (updates.areaIds) await assertAtMostOneWorkArea(target.userId, updates.areaIds as string[]);
  if (body.programId || body.deskId || body.projectId !== undefined) {
    const current = await getItem(target.pk, sk);
    const projectId = target.sharedProjectId ?? (body.projectId !== undefined ? body.projectId : current?.projectId);
    await assertValidProgram(target, body.programId, projectId);
    await assertValidDesk(target, body.deskId, projectId);
    // A program and a desk belong to one project, so moving the task to another leaves them.
    const moved = projectId !== current?.projectId;
    if (moved && body.programId === undefined && current?.programId) updates.programId = null;
    if (moved && body.deskId === undefined && current?.deskId) updates.deskId = null;
  }

  const epicBefore = body.epicId !== undefined ? (((await getItem(target.pk, sk))?.epicId as string | undefined) ?? null) : null;
  const epicChanged = body.epicId !== undefined && body.epicId !== epicBefore;
  if (epicChanged) await assertValidEpic(target.sharedProjectId, body.epicId);

  // A place, status or deadline can move a Workspace Project's task to another place (LIST.md).
  const { place, status, deadline, completed } = body;
  let broughtIn = false;
  if (place !== undefined || (target.sharedProjectId && (status !== undefined || deadline !== undefined || completed !== undefined))) {
    const current = await getItem(target.pk, sk);
    Object.assign(updates, await placeOfSavedTask(target.sharedProjectId, current, { place, status, deadline, completed }));
    // A status change bringing the task into a planned sprint follows a move's rule (LIST.md).
    if (target.sharedProjectId && place === undefined && status !== undefined) {
      const rule = await statusBringsIn(target.sharedProjectId, current, updates, target.actorUserId);
      Object.assign(updates, rule.fields, body.assignedToUserId !== undefined ? { assignedToUserId: body.assignedToUserId } : {});
      broughtIn = rule.broughtIn;
    }
  }

  // Requeueing (e.g. after a stale heartbeat) releases the old claim.
  if (body.agentState === "queued") {
    Object.assign(updates, { agentClaimedBy: null, agentClaimedAt: null, agentHeartbeatAt: null });
  }
  updates.updatedAt = new Date().toISOString();
  // When it was finished: set as it's marked done (not again while it stays done), cleared as it reopens.
  if (body.completed === false) updates.completedAt = null;
  if (body.completed === true && !(await getItem(target.pk, sk))?.completed) updates.completedAt = updates.updatedAt;

  const learns = teachesFiling && !target.sharedProjectId && (body.projectId !== undefined || body.areaIds !== undefined || body.filingReason !== undefined);
  const before = learns ? await getItem(target.pk, sk) : undefined;
  const verdict = before ? verdictOf(before, body) : null;
  if (verdict) updates.filingReason = null;

  const updated = await updateItem(target.pk, sk, updates);
  if (!updated) throw notFound("Task");
  if (broughtIn && process.env.MANAGER_REPLY_FUNCTION_NAME) {
    const projectId = target.sharedProjectId!;
    // Loaded here: the manager itself updates tasks, so a static import would go in a circle.
    const { invokeReplyFunction } = await import("../manager/reply-function");
    await invokeReplyFunction({ kind: "task_move_notify", projectId, taskId, actorUserId: target.actorUserId, deadline: null, broughtIn: true }).catch((error) => console.error("Couldn't ask to notify a status change", error));
  }
  if (verdict) await recordFilingLesson(target.pk, taskId, updated, verdict);
  if (epicChanged) {
    const workspaceId = (await workspaceOfProject(target.sharedProjectId!))!;
    await moveBetweenEpics(workspaceId, taskId, epicBefore, body.epicId ?? null);
    if (logsChanges) await logEpicChange(target.pk, taskId, workspaceId, target.actorUserId, epicBefore, body.epicId ?? null);
  }
  return updated;
}

/** A Reviewed mark is for one of the task's Workspace's sprints (SPRINT-PLANNING.md, Pick tasks). */
async function assertSprintStart(target: TaskTarget, startDate: string): Promise<void> {
  const days = target.sharedProjectId ? await placeDaysOf(target.sharedProjectId) : null;
  if (!days || !isSprintStart(days.anchor, startDate)) throw badRequest("reviewedFor must be the first day of one of the Workspace's sprints");
}
