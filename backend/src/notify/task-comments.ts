import { CHAT_MANAGER_ID, type Task } from "life-dashboard-shared-types";
import { memberName, taskPeopleIds } from "life-dashboard-task-rules";
import { getItem } from "../db/client";
import { sortKeys } from "../db/keys";
import { listProjectPeople } from "../lib/members";
import { preview, pushToPerson } from "./push";

/**
 * Notifying people of a new comment on a task (COLLABORATION.md, Task comments): those
 * it @mentions and the task's assignee, never its writer. Only a shared
 * Project's tasks have anyone else to tell. Runs in the background
 * function after the comment is saved.
 */
export async function notifyTaskComment(pk: string, sk: string): Promise<void> {
  const comment = await getItem(pk, sk);
  if (!comment || comment.kind !== "comment" || !pk.startsWith("PROJECT#")) return;
  const projectId = pk.slice("PROJECT#".length);
  const task = await getItem(pk, sortKeys.task.for(comment.taskId as string));
  if (!task) return;
  const writer = comment.actorUserId as string;
  const people = await listProjectPeople(projectId);
  const nameOf = (userId: string) => {
    if (userId === CHAT_MANAGER_ID) return "Manager";
    const person = people.find((candidate) => candidate.userId === userId);
    return person ? memberName({ email: (person.email as string | null) ?? null, displayName: (person.displayName as string | null) ?? null }) : "Someone";
  };
  // Only people still on the Project hear about it.
  const onProject = new Set(people.map((person) => person.userId));
  // Those mentioned, and the task's Lead and everyone Involved (COLLABORATION.md, Task people).
  const told = new Set([...((comment.mentions as string[] | undefined) ?? []), ...taskPeopleIds(task as unknown as Task)]);
  told.delete(writer);
  await Promise.all(
    [...told]
      .filter((userId) => onProject.has(userId))
      .map((userId) =>
        pushToPerson(userId, {
          title: `${nameOf(writer)} on ${task.name as string}`,
          body: preview(comment.text as string),
          url: `/#project/${encodeURIComponent(projectId)}`,
          tag: `task:${comment.taskId as string}`,
        }),
      ),
  );
}
