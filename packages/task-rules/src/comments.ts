import { CHAT_MANAGER_ID, type ProjectMember, type TaskUpdate } from "life-dashboard-shared-types";
import { memberName } from "./members";

/** A task's log in two (COLLABORATION.md, Task comments): people's comments, and progress from agents, the dispatcher and desks. */
export function splitTaskLog(updates: TaskUpdate[]): { comments: TaskUpdate[]; progress: TaskUpdate[] } {
  return {
    comments: updates.filter((update) => update.kind === "comment"),
    progress: updates.filter((update) => update.kind !== "comment"),
  };
}

/** How long the task panel keeps re-reading for the manager's answer after someone asks @manager. */
export const MANAGER_ANSWER_WAIT_MS = 2 * 60_000;

/** Whether the panel is still waiting for the manager to answer: asked within the wait, and no answer from it since. */
export function awaitingManager(askedAt: number | null, comments: TaskUpdate[], now = Date.now()): boolean {
  if (askedAt === null || now - askedAt > MANAGER_ANSWER_WAIT_MS) return false;
  return !comments.some((comment) => comment.actorUserId === CHAT_MANAGER_ID && Date.parse(comment.createdAt) >= askedAt);
}

/** Who wrote a comment: "You", "Manager" (answering @manager), one of the Project's people by name, or "Someone". */
export function commentAuthor(actorUserId: string, currentUserId: string | null, members: Pick<ProjectMember, "userId" | "displayName" | "email">[]): string {
  if (actorUserId === currentUserId) return "You";
  if (actorUserId === CHAT_MANAGER_ID) return "Manager";
  const member = members.find((candidate) => candidate.userId === actorUserId);
  return member ? memberName(member) : "Someone";
}
