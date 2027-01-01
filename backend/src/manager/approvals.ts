import type { TableItem } from "../db/client";
import { callerDay } from "../http/local-day";
import { conflict, forbidden } from "../http/errors";
import { type StoredAction, actionsOf, setActions } from "../lib/chats";
import { roleInSpace } from "../lib/space-access";
import type { Space } from "../lib/spaces";
import { ToolInputError } from "./actions";
import { spaceContext } from "./context";
import { type ToolContext, runConfirmed } from "./tools";

/**
 * Confirming what the manager proposed (AI-MANAGER.md, Confirming
 * changes): every change it suggests, in every space, waits until the
 * person who asked says Do it, one at a time or all at once, or Skip. Each
 * runs then, as that person with their role, so a change their role
 * doesn't allow is refused, and a new Project or folder gets the id it
 * was promised, so later proposals that file into it work.
 */

/** Which proposals a decision is about: one, by its place in the list, or every one still waiting. */
export type Choice = { index: number } | { all: true };

/** The proposals a choice names, refusing one that isn't waiting. */
function chosen(actions: StoredAction[], choice: Choice): number[] {
  const waiting = actions.flatMap((action, index) => (action.status === "proposed" && action.tool ? [index] : []));
  if ("all" in choice) return waiting;
  if (!waiting.includes(choice.index)) throw conflict("That isn't waiting for an OK");
  return [choice.index];
}

/** Only the person who asked confirms the manager's changes. */
export function assertAsker(askedBy: unknown, userId: string): void {
  if (askedBy !== userId) throw forbidden("Only the person who asked can confirm the manager's changes");
}

/**
 * Runs the chosen proposals in order, as `userId`, and returns the list
 * with each replaced by what it did. A refusal leaves that one waiting and
 * is named in `failures`, so the others still go ahead.
 */
export async function confirmActions(space: Space, actions: StoredAction[], choice: Choice, userId: string, jobsUsed: number | null = null): Promise<{ actions: StoredAction[]; failures: string[] }> {
  const indexes = new Set(chosen(actions, choice));
  const role = await roleInSpace(space, userId);
  if (!role) throw forbidden();
  // One context for the whole batch, so a Project made by one is there for the next.
  const tools: ToolContext = { space, context: await spaceContext(space, callerDay(), [userId]), askedBy: userId, role, actions: [], readsPdfs: false, jobsUsed };
  const result: StoredAction[] = [];
  const failures: string[] = [];
  for (const [index, action] of actions.entries()) {
    if (!indexes.has(index)) {
      result.push(action);
      continue;
    }
    try {
      tools.actions = [];
      await runConfirmed(tools, action.tool!.name, action.tool!.input, action.plannedId);
      result.push(...tools.actions);
    } catch (error) {
      if (!(error instanceof ToolInputError)) throw error;
      failures.push(`${action.fields.name ?? action.kind}: ${error.message}`);
      result.push(action);
    }
  }
  return { actions: result, failures };
}

/** Marks the chosen proposals skipped. */
export function skipActions(actions: StoredAction[], choice: Choice): StoredAction[] {
  const indexes = new Set(chosen(actions, choice));
  return actions.map((action, index) => (indexes.has(index) ? { ...action, status: "declined" as const } : action));
}

/** Do it on a manager chat's reply. Its changes are saved before a refusal is reported. */
export async function approveAction(space: Space, message: TableItem, choice: Choice, userId: string): Promise<TableItem> {
  assertReplyDone(message);
  assertAsker(message.askedBy, userId);
  const { actions, failures } = await confirmActions(space, actionsOf(message), choice, userId, (message.jobsUsed as number | undefined) ?? null);
  const saved = await setActions(message, actions);
  if (failures.length) throw conflict(failures.join("; "));
  return saved;
}

/** Skip on a manager chat's reply. */
export async function declineAction(message: TableItem, choice: Choice, userId: string): Promise<TableItem> {
  assertReplyDone(message);
  assertAsker(message.askedBy, userId);
  return setActions(message, skipActions(actionsOf(message), choice));
}

/**
 * The reply must be finished: while the manager is still writing it, it
 * saves its list of actions every round, which would undo the decision.
 */
function assertReplyDone(message: TableItem): void {
  if (message.replyState === "queued" || message.replyState === "working") throw conflict("The manager is still working on this reply; decide once it's done");
}

/** Reads a request's choice: `{ index }` or `{ all: true }`. */
export function choiceOf(body: { index?: unknown; all?: unknown }): Choice | undefined {
  if (body.all === true) return { all: true };
  return typeof body.index === "number" ? { index: body.index } : undefined;
}
