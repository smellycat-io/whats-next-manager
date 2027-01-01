import type { Task } from "life-dashboard-shared-types";
import { deadlineChangeText, movedText, taskPeopleIds } from "life-dashboard-task-rules";
import { getItem, projectPk } from "../db/client";
import { sortKeys } from "../db/keys";
import { listProjectPeople } from "../lib/members";
import type { MoveNotice } from "../manager/conversation";
import { nameAmong, pushToPerson } from "./push";

/**
 * Telling people about a move (LIST.md, What tells the team), never its
 * mover, and only those still on the Project. Brought into a planned
 * sprint, the whole team hears; a new deadline alone, the task's Lead and
 * Involved people. Runs in the background function after the move.
 */
export async function notifyTaskMove(notice: MoveNotice): Promise<void> {
  const task = await getItem(projectPk(notice.projectId), sortKeys.task.for(notice.taskId));
  if (!task) return;
  const people = await listProjectPeople(notice.projectId);
  const mover = nameAmong(people)(notice.actorUserId);
  const name = task.name as string;
  const place = task.place as string;
  const told = notice.broughtIn ? people.map((person) => person.userId) : taskPeopleIds(task as unknown as Task).filter((id) => people.some((person) => person.userId === id));
  const asked = place.startsWith("questions:");
  const title = notice.broughtIn ? `${mover} ${asked ? "asks to bring" : "brought"} ${name} into the sprint` : `${mover} moved ${name}`;
  const body = notice.deadline ? deadlineChangeText(notice.deadline.before, notice.deadline.after) : movedText(place);
  await Promise.all(
    told
      .filter((userId) => userId !== notice.actorUserId)
      .map((userId) => pushToPerson(userId, { title, body, url: `/#project/${encodeURIComponent(notice.projectId)}`, tag: `task:${notice.taskId}` })),
  );
}
