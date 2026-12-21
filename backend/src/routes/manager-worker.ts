import type Anthropic from "@anthropic-ai/sdk";
import { Request, Router } from "express";
import { requireUserId } from "../auth/current-user";
import { TableItem, getItem, putItem, updateItem } from "../db/client";
import { badRequest, conflict, notFound } from "../http/errors";
import { bodyOf } from "../http/request-body";
import { actionsOf } from "../lib/chats";
import { type MatchJob, dequeueMatch, queuedMatch, queuedMatches } from "../lib/deadline-match-queue";
import { spaceFrom } from "../lib/spaces";
import { INSTRUCTIONS, ReplyJob, conversationFor } from "../manager/conversation";
import { MATCH_SCHEMA, MATCH_SYSTEM, type MatchPrompt, applyMatch, giveUpMatch, matchPrompt } from "../manager/deadline-matching";
import { dequeueReply, messageIdOf, queuedReplies, queuedReply } from "../manager/queue";
import { type DeskRef, WRITE_REPORT_TOOL } from "../manager/desk";
import { MANAGER_TOOLS, type ToolContext, runTool } from "../manager/tools";

/**
 * The Ollama queue for the user's Mac worker (AI-MANAGER.md; second-brain's
 * `second-brain-work`). The worker claims a reply, runs the local model,
 * calls the manager's tools through here, and posts the answer; and claims
 * deadline matching the same way (at the end). Every call after the claim
 * names the worker holding it.
 */
export const managerWorkerRouter = Router();
managerWorkerRouter.use(requireUserId);

// What one tool result may carry into the local model's smaller context.
const MAX_TOOL_RESULT_CHARS = 24_000;

// Tools that need the reply function's time and memory: the worker's tool
// calls run in the API's own short function (AI-MANAGER.md, Unzipping).
const REPLY_FUNCTION_ONLY = ["unzip_file"];

/** The manager's tools in Ollama's (OpenAI-style) shape; a desk's chat can write reports too (DESKS.md). */
const ollamaTools = (desk: DeskRef | undefined) =>
  [...MANAGER_TOOLS, ...(desk ? [WRITE_REPORT_TOOL] : [])]
    .filter((tool) => !REPLY_FUNCTION_ONLY.includes(tool.name))
    .map((tool) => ({ type: "function", function: { name: tool.name, description: tool.description, parameters: tool.input_schema } }));

function requireWorkerId(body: unknown): string {
  const { workerId } = bodyOf<{ workerId?: string }>(body);
  if (!workerId) throw badRequest("workerId is required");
  return workerId;
}

/** The claimed reply a worker is calling about, checking it's still that worker's. */
async function claimedReply(req: Request): Promise<{ job: ReplyJob; reply: TableItem; messageId: string }> {
  const workerId = requireWorkerId(req.body);
  const messageId = req.params.messageId as string;
  const job = await queuedReply(req.userId, messageId);
  if (!job) throw notFound("Queued reply");
  const reply = await getItem(spaceFrom(job.space).pk, job.replySk);
  if (reply?.replyState !== "working" || reply.claimedBy !== workerId) throw conflict("This reply isn't claimed by this worker");
  return { job, reply, messageId };
}

const beat = () => ({ heartbeatAt: new Date().toISOString() });

// Claims the oldest queued reply: 200 with what to send the model, or 204 when there's none.
managerWorkerRouter.post("/claim", async (req, res) => {
  const workerId = requireWorkerId(req.body);
  for (const entry of await queuedReplies(req.userId)) {
    const job = entry.job as ReplyJob;
    const pk = spaceFrom(job.space).pk;
    const reply = await updateItem(pk, job.replySk, { replyState: "working", claimedBy: workerId, ...beat() }, { replyState: "queued" });
    if (!reply) {
      // Gone with its chat, or already being written; either way not this queue's any more.
      if ((await getItem(pk, job.replySk))?.replyState !== "working") await dequeueReply(req.userId, messageIdOf(entry));
      continue;
    }
    const { context, history } = await conversationFor(job, reply);
    res.json({ messageId: messageIdOf(entry), system: `${INSTRUCTIONS}\n\n${context.text}`, messages: history, tools: ollamaTools(context.desk) });
    return;
  }
  res.status(204).send();
});

managerWorkerRouter.post("/messages/:messageId/heartbeat", async (req, res) => {
  const { job } = await claimedReply(req);
  await updateItem(spaceFrom(job.space).pk, job.replySk, beat());
  res.status(204).send();
});

/**
 * Runs one of the manager's tools: { workerId, name, input } → { content,
 * images (base64), isError }. What the tools did is kept on the reply as it happens.
 */
managerWorkerRouter.post("/messages/:messageId/tools", async (req, res) => {
  const { job, reply } = await claimedReply(req);
  const { name, input } = bodyOf<{ name?: string; input?: unknown }>(req.body);
  if (!name) throw badRequest("name is required");
  if (REPLY_FUNCTION_ONLY.includes(name)) {
    res.json({ content: `${name} isn't available with the local model; switch this space's manager to Claude to use it.`, images: [], isError: true });
    return;
  }
  const { space, context, question, role } = await conversationFor(job, reply);
  const tools: ToolContext = { space, context, askedBy: question.sentBy as string, role, actions: actionsOf(reply), readsPdfs: false };
  const call = { type: "tool_use", id: "local", name, input: input ?? {} } as Anthropic.ToolUseBlock;
  const result = await runTool(tools, call);
  await updateItem(space.pk, job.replySk, { actions: tools.actions, ...beat() });

  const blocks = typeof result.content === "string" ? [{ type: "text" as const, text: result.content }] : (result.content ?? []);
  const text = blocks.map((block) => (block.type === "text" ? block.text : "")).join("\n").trim();
  const images = blocks.flatMap((block) => (block.type === "image" && block.source.type === "base64" ? [block.source.data] : []));
  res.json({
    content: text.length > MAX_TOOL_RESULT_CHARS ? `${text.slice(0, MAX_TOOL_RESULT_CHARS)}\n\n(Cut here; the rest is too long to read at once.)` : text,
    images,
    isError: result.is_error === true,
  });
});

// Finishes the reply: { workerId, text, model, usage?, failed? }.
managerWorkerRouter.post("/messages/:messageId/reply", async (req, res) => {
  const { job, messageId } = await claimedReply(req);
  const { text, model, usage, failed } = bodyOf<{ text?: string; model?: string; usage?: Record<string, number>; failed?: boolean }>(req.body);
  const answer = typeof text === "string" ? text.trim() : "";
  if (!answer && !failed) throw badRequest("text is required");
  await updateItem(spaceFrom(job.space).pk, job.replySk, {
    replyState: failed ? "failed" : "done",
    text: failed ? `Your Mac couldn't answer this time${answer ? `: ${answer}` : ""}. Try again.` : answer,
    model: model ?? null,
    usage: usage ?? null,
  });
  await dequeueReply(req.userId, messageId);
  res.status(204).send();
});

// Deadline matching on Ollama (DEADLINES.md, Matching): the same prompt Claude gets, answered with JSON in MATCH_SCHEMA's shape.

/** A claim not answered in this long is offered again: its worker stopped. */
const MATCH_CLAIM_MS = 10 * 60_000;

// Claims the oldest queued matching: 200 with { matchId, system, prompt, schema }, or 204 when there's none.
managerWorkerRouter.post("/matches/claim", async (req, res) => {
  const workerId = requireWorkerId(req.body);
  const staleBefore = new Date(Date.now() - MATCH_CLAIM_MS).toISOString();
  for (const { key, job, entry } of await queuedMatches(req.userId)) {
    if (entry.claimedBy && (entry.claimedAt as string) > staleBefore) continue;
    const prompt = await matchPrompt(job);
    if (!prompt) {
      await dequeueMatch(req.userId, key);
      continue;
    }
    await putItem({ ...entry, claimedBy: workerId, claimedAt: new Date().toISOString(), prompt });
    res.json({ matchId: key, system: MATCH_SYSTEM, prompt: prompt.prompt, schema: MATCH_SCHEMA });
    return;
  }
  res.status(204).send();
});

// Finishes a matching: { workerId, links, maybe } with the refs it found, or { workerId, failed: true }.
managerWorkerRouter.post("/matches/:matchId", async (req, res) => {
  const workerId = requireWorkerId(req.body);
  const key = req.params.matchId as string;
  const entry = await queuedMatch(req.userId, key);
  if (!entry) throw notFound("Queued matching");
  if (entry.claimedBy !== workerId) throw conflict("This matching isn't claimed by this worker");
  const { failed, links, maybe } = bodyOf<{ failed?: boolean; links?: unknown; maybe?: unknown }>(req.body);
  const job = entry.job as MatchJob;
  const prompt = entry.prompt as MatchPrompt;
  if (failed) await giveUpMatch(job, prompt.requestedAt);
  else await applyMatch(job, prompt, { links, maybe });
  await dequeueMatch(req.userId, key);
  res.status(204).send();
});
