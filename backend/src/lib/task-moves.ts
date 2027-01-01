import { type MoveTaskInput, TASK_STATUSES, type Task, type TaskSpot, type TaskStatus } from "life-dashboard-shared-types";
import { type PlacedTask, deadlineChangeText, inPlaceOrder, moveOutcome, parsePlace, placeKey, placeNow, placeShows, placeTask } from "life-dashboard-task-rules";
import { type TableItem, getItem, projectPk } from "../db/client";
import { sortKeys } from "../db/keys";
import { badRequest, notFound } from "../http/errors";
import { MAX_ORDERED_IDS } from "../http/request-body";
import { invokeReplyFunction } from "../manager/reply-function";
import { changeSavedOrder } from "./saved-order";
import type { TaskTarget } from "./task-create";
import { queryTasks } from "./task-items";
import { placeDaysOf, withPlaces } from "./task-places";
import { type TaskFields, addTaskUpdate, toTask } from "./tasks";
import { updateTask } from "./task-update";

const isOpenStatus = (status: unknown): status is TaskStatus => TASK_STATUSES.includes(status as TaskStatus) && status !== "Done";

const spotOf = (value: unknown): TaskSpot => {
  if (value === null || value === undefined) return null;
  const spot = value as Record<string, unknown>;
  if (typeof spot.before === "string") return { before: spot.before };
  if (typeof spot.after === "string") return { after: spot.after };
  throw badRequest("spot must be { before } or { after } a task id, or null for last");
};

/**
 * Moves a Workspace Project's task to a place and a spot in its order
 * (LIST.md, Moving a task): the task saved first, then its spot, over the
 * order as it's stored then, so two people moving at once keep both moves.
 * Someone else's task brought into a planned sprint becomes an open
 * question; a deadline from the pop-up is saved with the place, logged,
 * and told to the Lead and Involved people. A card dropped on a Kanban
 * column brings its new status, saved in the same go. Undo puts back the
 * place and status as given, and takes off a Lead the move gave, telling no one.
 */
export async function moveTask(target: TaskTarget, taskId: string, body: Partial<MoveTaskInput>): Promise<{ item: TableItem; order: { place: string; taskIds: string[] } | null }> {
  const projectId = target.sharedProjectId;
  const days = projectId ? await placeDaysOf(projectId) : null;
  if (!projectId || !days) throw badRequest("Only a Workspace Project's tasks have places");
  const undoing = body.undoStatus !== undefined;
  if (undoing && !isOpenStatus(body.undoStatus)) throw badRequest("undoStatus must be an open status");
  if (body.status !== undefined && (undoing || !isOpenStatus(body.status))) throw badRequest("status must be an open status, and not with undoStatus");
  const to = parsePlace(body.place);
  if (!to || !placeShows(to, days) || (to.kind === "questions" && !undoing)) throw badRequest("place must be a sprint or backlog the List shows");
  const spot = spotOf(body.spot);
  const stored = await getItem(target.pk, sortKeys.task.for(taskId));
  if (!stored) throw notFound("Task");
  if (stored.completed) throw badRequest("A finished task isn't in a sprint or backlog");

  const placed = { ...stored, status: stored.status ?? "Backlog", deadline: stored.deadline ?? null, completed: false } as TableItem & PlacedTask & Pick<Task, "assignedToUserId">;
  const outcome = undoing
    ? { place: body.place as string, status: body.undoStatus as TaskStatus, leadUserId: null, takesSpot: to.kind !== "questions", broughtIn: false }
    : moveOutcome(placed, to, days, target.actorUserId);
  const fields: Partial<TaskFields> = {};
  if (outcome.place !== placeKey(placeNow(placed, days)) || undoing) fields.place = outcome.place;
  if (outcome.status) fields.status = outcome.status;
  // A dropped card's status goes with its place; an open question's is the place's own.
  if (body.status !== undefined) {
    fields.place = outcome.place;
    if (outcome.takesSpot) fields.status = body.status;
  }
  if (outcome.leadUserId) fields.assignedToUserId = outcome.leadUserId;
  if (undoing && body.undoLead === true) fields.assignedToUserId = null;
  const deadlineMoves = body.deadline !== undefined && body.deadline !== placed.deadline;
  if (deadlineMoves) fields.deadline = body.deadline;

  const task = Object.keys(fields).length > 0 ? await updateTask(target, taskId, fields) : stored;
  const order = outcome.takesSpot ? await takeSpot(projectId, outcome.place, taskId, spot) : null;
  const deadline = deadlineMoves && !undoing ? { before: placed.deadline, after: body.deadline ?? null } : null;
  if (deadline) await addTaskUpdate(target.pk, taskId, { kind: "change", text: deadlineChangeText(deadline.before, deadline.after), actorUserId: target.actorUserId });
  if ((deadline || outcome.broughtIn) && process.env.MANAGER_REPLY_FUNCTION_NAME) {
    await invokeReplyFunction({ kind: "task_move_notify", projectId, taskId, actorUserId: target.actorUserId, deadline, broughtIn: outcome.broughtIn }).catch((error) => console.error("Couldn't ask to notify a move", error));
  }
  return { item: (await withPlaces([task]))[0], order };
}

/** Puts a task at its spot in the place's shared order, as stored now (LIST.md, Order). */
async function takeSpot(projectId: string, place: string, taskId: string, spot: TaskSpot): Promise<{ place: string; taskIds: string[] }> {
  const tasks = (await withPlaces(await queryTasks(projectPk(projectId)))).map(toTask) as Task[];
  const saved = await changeSavedOrder(
    { pk: projectPk(projectId), sk: sortKeys.placeOrder.for(place) },
    "taskIds",
    (current) => placeTask(inPlaceOrder(tasks, place, current).map((task) => task.id), taskId, spot).slice(0, MAX_ORDERED_IDS),
    { type: "PLACE_ORDER" },
  );
  return { place, taskIds: saved!.taskIds as string[] };
}
