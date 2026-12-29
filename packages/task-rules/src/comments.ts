import type { ProjectMember, TaskUpdate } from "life-dashboard-shared-types";
import { memberName } from "./members";

/** A task's log in two (COLLABORATION.md, Task comments): people's comments, and progress from agents, the dispatcher and desks. */
export function splitTaskLog(updates: TaskUpdate[]): { comments: TaskUpdate[]; progress: TaskUpdate[] } {
  return {
    comments: updates.filter((update) => update.kind === "comment"),
    progress: updates.filter((update) => update.kind !== "comment"),
  };
}

/** Who wrote a comment: "You", one of the Project's people by name, or "Someone" (a personal task has only its owner). */
export function commentAuthor(actorUserId: string, currentUserId: string | null, members: Pick<ProjectMember, "userId" | "displayName" | "email">[]): string {
  if (actorUserId === currentUserId) return "You";
  const member = members.find((candidate) => candidate.userId === actorUserId);
  return member ? memberName(member) : "Someone";
}
