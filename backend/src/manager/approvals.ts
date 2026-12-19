import type { TableItem } from "../db/client";
import { conflict } from "../http/errors";
import { type StoredAction, actionsOf, setActions } from "../lib/chats";
import type { Space } from "../lib/spaces";
import { ToolInputError } from "./actions";
import { spaceContext } from "./context";
import { allowedAreaIds, reaches, setAllowedAreaIds } from "./home";
import { type ToolContext, runHomeTool } from "./tools";

/**
 * Approving and declining what Home's or an Area's manager proposed (HOME.md, Asking
 * first). Approving runs the proposed tool call now, as the person, with
 * the id a new space was promised; `always` also allows the proposal's
 * Area from then on, and approves its other proposals in the same reply.
 */
export async function approveAction(space: Space, message: TableItem, index: number, userId: string, always: boolean): Promise<TableItem> {
  assertReplyDone(message);
  const actions = actionsOf(message);
  const chosen = proposalAt(space, actions, index);
  const area = always ? chosen.alwaysAllowArea : undefined;
  if (area) await setAllowedAreaIds(userId, [...(await allowedAreaIds(userId)), area.id]);
  const tools: ToolContext = { space, context: await spaceContext(space, new Date().toISOString().slice(0, 10), [userId]), askedBy: userId, role: "owner", actions: [], readsPdfs: false };
  const result: StoredAction[] = [];
  for (const [at, action] of actions.entries()) {
    const sameArea = area && action.status === "proposed" && action.tool && action.alwaysAllowArea?.id === area.id;
    if (at !== index && !sameArea) {
      result.push(action);
      continue;
    }
    try {
      tools.actions = [];
      await runHomeTool(tools, action.tool!.name, action.tool!.input, { id: action.plannedId });
      result.push(...tools.actions);
    } catch (error) {
      if (!(error instanceof ToolInputError)) throw error;
      // The chosen one says why; the others it swept up wait as they were.
      if (at === index) throw conflict(error.message);
      result.push(action);
    }
  }
  return setActions(message, result);
}

export async function declineAction(space: Space, message: TableItem, index: number): Promise<TableItem> {
  assertReplyDone(message);
  const actions = actionsOf(message);
  proposalAt(space, actions, index);
  return setActions(message, actions.map((action, at) => (at === index ? { ...action, status: "declined" as const } : action)));
}

/**
 * The reply must be finished: while the manager is still writing it, it
 * saves its list of actions every round, which would undo the decision.
 */
function assertReplyDone(message: TableItem): void {
  if (message.replyState === "queued" || message.replyState === "working") throw conflict("The manager is still working on this reply; decide once it's done");
}

function proposalAt(space: Space, actions: StoredAction[], index: number): StoredAction {
  const action = actions[index];
  if (!reaches(space) || action?.status !== "proposed" || !action.tool) throw conflict("That isn't waiting for an OK");
  return action;
}
