import { Request, Router } from "express";
import { isDelegated } from "../auth/delegation";
import { requireProjectRole } from "../auth/project-access";
import { projectPk, userPk } from "../db/client";
import { sortKeys } from "../db/keys";
import { badRequest, conflict, forbidden } from "../http/errors";
import { bodyOf } from "../http/request-body";
import {
  Proposal,
  addQuestion,
  chatFor,
  chatMessage,
  chatMessages,
  deleteChat,
  listChats,
  markProposalDone,
  proposalIndexOf,
  startChat,
  toChat,
  toMessage,
  updateChat,
} from "../lib/chats";
import { callerAccount } from "../auth/account";
import { createDriveItem } from "../lib/drive";
import { createSharedProject } from "../lib/shared-projects";
import { listProjectPeople } from "../lib/members";
import { Space, SpaceOf, refOf } from "../lib/spaces";
import { TaskTarget, createTask } from "../lib/task-create";
import { queueReply } from "../manager/queue";
import { managerSettings, setManagerEngine } from "../manager/settings";

/** The task a proposal becomes, in the right partition, made by the person confirming it. */
async function confirmTask(req: Request, space: Space, fields: Record<string, unknown>): Promise<string> {
  const task = {
    name: fields.name as string,
    description: fields.description as string | undefined,
    deadline: fields.deadline as string | undefined,
    importance: fields.importance as number | undefined,
  };
  if (space.ownerId) {
    const target: TaskTarget = { pk: userPk(space.ownerId), userId: space.ownerId, actorUserId: req.actorUserId };
    const placed = space.kind === "area" ? { areaIds: [space.id] } : { projectId: space.id };
    return sortKeys.task.idOf(await createTask(target, { ...task, ...placed }));
  }
  // A Workspace's task goes into one of its Projects, where the confirmer must be able to add it.
  const projectId = space.kind === "workspace" ? (fields.projectId as string) : space.id;
  if (proposalIndexOf(projectId) !== null) throw conflict("Add its Project first");
  if (space.kind === "workspace") await requireProjectRole(req, projectId, "member");
  const email = (fields.assigneeEmail as string | undefined)?.toLowerCase();
  const assignee = email ? (await listProjectPeople(projectId)).find((person) => (person.email as string | null)?.toLowerCase() === email) : undefined;
  if (email && !assignee) throw badRequest(`${fields.assigneeEmail} isn't on the Project any more`);
  const target: TaskTarget = { pk: projectPk(projectId), sharedProjectId: projectId, userId: req.userId, actorUserId: req.actorUserId };
  return sortKeys.task.idOf(await createTask(target, { ...task, assignedToUserId: assignee?.userId }));
}

/** The Workspace Project a proposal becomes, owned by the person confirming it. */
async function confirmProject(req: Request, space: Space, fields: Record<string, unknown>): Promise<string> {
  const project = await createSharedProject({ name: fields.name as string, ownerId: req.userId, owner: await callerAccount(req), areaIds: [], workspaceId: space.id });
  return project.id;
}

/** The note a proposal becomes, in the space's Documents. */
async function confirmNote(req: Request, space: Space, fields: Record<string, unknown>): Promise<string> {
  const note = await createDriveItem(space.drive, req.userId, {
    kind: "note",
    name: fields.name as string,
    body: fields.body as string,
    parentId: (fields.folderId as string | undefined) ?? null,
  });
  return space.drive.items.idOf(note);
}

const CONFIRMERS = { task: confirmTask, project: confirmProject, note: confirmNote } as const;

/**
 * A space's chats with its AI manager (AI-MANAGER.md, Chats). Viewers read
 * public chats; members and owners ask, and confirm what the manager proposes.
 */
export function chatsRouter(spaceOf: SpaceOf): Router {
  const router = Router({ mergeParams: true });
  // The manager spends money on the user's behalf, so agents acting for them don't get it.
  router.use((req, _res, next) => next(isDelegated(req) ? forbidden() : undefined));
  const chatId = (req: Request) => req.params.chatId as string;

  router.get("/", async (req, res) => {
    const { space } = await spaceOf(req, "viewer");
    res.json((await listChats(space, req.userId)).map((chat) => toChat(space, chat)));
  });

  // Starts a chat with its first question: { text } → { chat, messages }.
  router.post("/", async (req, res) => {
    const { space } = await spaceOf(req, "member");
    const settings = await managerSettings(space);
    const { chat, question, reply } = await startChat(space, req.userId, bodyOf<{ text?: unknown }>(req.body).text, settings.engine);
    await queueReply({ space: refOf(space), chatId: space.chats.idOf(chat), replySk: reply.sk }, reply.messageId as string, settings);
    res.status(201).json({ chat: toChat(space, chat), messages: [toMessage(question), toMessage(reply)] });
  });

  router.put("/:chatId", async (req, res) => {
    const { space } = await spaceOf(req, "member");
    res.json(toChat(space, await updateChat(space, chatId(req), req.userId, bodyOf(req.body))));
  });

  router.delete("/:chatId", async (req, res) => {
    const { space } = await spaceOf(req, "member");
    await deleteChat(space, chatId(req), req.userId);
    res.status(204).send();
  });

  router.get("/:chatId/messages", async (req, res) => {
    const { space } = await spaceOf(req, "viewer");
    await chatFor(space, chatId(req), req.userId);
    res.json((await chatMessages(space, chatId(req))).map(toMessage));
  });

  // Asks a follow-up: { text } → [question, reply]; the reply fills in as the manager writes it.
  router.post("/:chatId/messages", async (req, res) => {
    const { space } = await spaceOf(req, "member");
    const settings = await managerSettings(space);
    const { question, reply } = await addQuestion(space, chatId(req), req.userId, bodyOf<{ text?: unknown }>(req.body).text, settings.engine);
    await queueReply({ space: refOf(space), chatId: chatId(req), replySk: reply.sk }, reply.messageId as string, settings);
    res.status(201).json([toMessage(question), toMessage(reply)]);
  });

  // Carries out one of a reply's proposals: { index } → the reply, with it marked done.
  router.post("/:chatId/messages/:messageId/confirm", async (req, res) => {
    const { space } = await spaceOf(req, "member");
    const message = await chatMessage(space, chatId(req), req.params.messageId as string, req.userId);
    const { index } = bodyOf<{ index?: unknown }>(req.body);
    const proposals = (message.proposals as Proposal[] | undefined) ?? [];
    if (typeof index !== "number" || !proposals[index]) throw badRequest("index must name one of the message's proposals");
    const proposal = proposals[index];
    if (proposal.status === "done") throw conflict("That's already done");
    const resultId = await CONFIRMERS[proposal.kind](req, space, proposal.fields);
    res.json(toMessage(await markProposalDone(message, index, resultId, req.userId)));
  });

  return router;
}

/** A space's manager settings: everyone on it sees them; owners change them. */
export function managerSettingsRouter(spaceOf: SpaceOf): Router {
  const router = Router({ mergeParams: true });
  router.use((req, _res, next) => next(isDelegated(req) ? forbidden() : undefined));

  router.get("/", async (req, res) => {
    const { space } = await spaceOf(req, "viewer");
    res.json(await managerSettings(space));
  });

  // { engine: "ollama" | "claude" }
  router.put("/", async (req, res) => {
    const { space } = await spaceOf(req, "owner");
    res.json(await setManagerEngine(space, bodyOf<{ engine?: unknown }>(req.body).engine, req.userId));
  });

  return router;
}
