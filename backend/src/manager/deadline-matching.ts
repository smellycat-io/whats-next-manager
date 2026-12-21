import type Anthropic from "@anthropic-ai/sdk";
import { type TableItem, updateItem } from "../db/client";
import { sortKeys } from "../db/keys";
import type { MatchJob } from "../lib/deadline-match-queue";
import { deadlineItem, linksOf, tasksSeenBy } from "../lib/deadlines";
import { spaceFrom } from "../lib/spaces";
import { askClaude } from "./claude";
import { MANAGER_MODEL } from "./model";

/**
 * The manager matching a deadline to the tasks that lead up to it
 * (DEADLINES.md, Matching): one small call that reads the deadline's
 * description beside the space's tasks and suggests the ones that fit,
 * for a person to confirm; it never links one itself. Claude runs it in the
 * reply function; a space on Ollama has its Mac's worker run the same
 * prompt (routes/manager-worker.ts). It's free for everyone (PRICING.md),
 * so it isn't counted as an AI job.
 */

/** How many tasks one run reads, newest first, to keep it small. */
const MAX_CANDIDATES = 200;
/** Done tasks it still considers: those finished in the last month. */
const DONE_WITHIN_DAYS = 30;
const DESCRIPTION_CHARS = 160;

export const MATCH_SYSTEM = `You match a deadline to the tasks that lead up to it. A deadline has a name, a date and a description of what has to be true by then.
Link a task when doing it is clearly part of making the description true. Put it under maybe when it could plausibly help but you aren't sure. Leave out everything else; most tasks won't fit.
Answer with task refs from the list only, by calling record_matches once.`;

/** What the model answers with: refs to link, and refs that might also fit. */
export const MATCH_SCHEMA = {
  type: "object",
  properties: {
    links: { type: "array", items: { type: "string" }, description: "Refs of tasks that clearly lead up to the deadline" },
    maybe: { type: "array", items: { type: "string" }, description: "Refs of tasks that might also fit" },
  },
  required: ["links", "maybe"],
} as const;

const RECORD_TOOL: Anthropic.Tool = { name: "record_matches", description: "Records which tasks match the deadline.", input_schema: MATCH_SCHEMA as unknown as Anthropic.Tool.InputSchema };

/** One run's prompt, the task each ref stands for, and which request it answers. */
export interface MatchPrompt {
  prompt: string;
  refs: Record<string, string>;
  requestedAt: string;
}

const recent = (task: TableItem, since: string) => !task.completed || ((task.completedAt ?? task.updatedAt) as string | undefined ?? "") >= since;

/** The prompt for a deadline still waiting to be matched; undefined once it's gone. */
export async function matchPrompt(job: MatchJob): Promise<MatchPrompt | undefined> {
  const space = spaceFrom(job.space);
  const deadline = await deadlineItem(space, job.deadlineId).catch(() => undefined);
  if (!deadline) return undefined;
  const [tasks, links] = await Promise.all([tasksSeenBy(space, job.userId), linksOf(space, job.deadlineId)]);
  // Linked ones are done with, and one unlinked by hand is never linked again.
  const decided = new Set(links.map((link) => link.taskId as string));
  const since = new Date(Date.now() - DONE_WITHIN_DAYS * 86_400_000).toISOString();
  const candidates = tasks
    .filter(({ task }) => !decided.has(sortKeys.task.idOf(task)) && recent(task, since))
    .sort((a, b) => ((b.task.updatedAt as string) ?? "").localeCompare((a.task.updatedAt as string) ?? ""))
    .slice(0, MAX_CANDIDATES);
  const refs: Record<string, string> = {};
  const lines = candidates.map(({ task, project }, index) => {
    const ref = `t${index + 1}`;
    refs[ref] = sortKeys.task.idOf(task);
    const description = typeof task.description === "string" && task.description.trim() ? ` — ${task.description.trim().replace(/\s+/g, " ").slice(0, DESCRIPTION_CHARS)}` : "";
    const facts = [project && `project: ${project}`, task.deadline && `due ${(task.deadline as string).slice(0, 10)}`, task.completed && "done"].filter(Boolean).join(", ");
    return `${ref}: ${task.name as string}${description}${facts ? ` (${facts})` : ""}`;
  });
  const prompt = [
    `Deadline: ${deadline.name as string}`,
    `Date: ${deadline.date as string}`,
    `What has to be true by then: ${(deadline.description as string | null) ?? "(no description; go by the name)"}`,
    "",
    lines.length ? "Tasks:" : "There are no tasks to match.",
    ...lines,
  ].join("\n");
  return { prompt, refs, requestedAt: deadline.matchRequestedAt as string };
}

const refList = (value: unknown): string[] => (Array.isArray(value) ? value.filter((ref): ref is string => typeof ref === "string") : []);

/**
 * Keeps what it found as the deadline's suggestions, clear matches first:
 * nothing is linked until a person confirms it (DEADLINES.md, Matching).
 * Anything linked or unlinked meanwhile is left out, and a request made
 * since keeps its own state.
 */
export async function applyMatch(job: MatchJob, { refs, requestedAt }: MatchPrompt, answer: unknown): Promise<void> {
  const space = spaceFrom(job.space);
  const deadline = await deadlineItem(space, job.deadlineId).catch(() => undefined);
  if (!deadline) return;
  const { links, maybe } = (answer ?? {}) as { links?: unknown; maybe?: unknown };
  const decided = new Set((await linksOf(space, job.deadlineId)).map((link) => link.taskId as string));
  const suggestions = [...new Set([...refList(links), ...refList(maybe)].flatMap((ref) => refs[ref] ?? []))].filter((taskId) => !decided.has(taskId));
  const stillThisRequest = deadline.matchRequestedAt === requestedAt;
  await updateItem(space.pk, space.deadlines.for(job.deadlineId), { suggestions, matchedAt: new Date().toISOString(), ...(stillThisRequest ? { matchState: null } : {}) });
}

/** Clears a deadline's "checking" when a run can't finish, so it doesn't wait forever. */
export async function giveUpMatch(job: MatchJob, requestedAt?: string): Promise<void> {
  const space = spaceFrom(job.space);
  const deadline = await deadlineItem(space, job.deadlineId).catch(() => undefined);
  if (deadline && (!requestedAt || deadline.matchRequestedAt === requestedAt)) await updateItem(space.pk, space.deadlines.for(job.deadlineId), { matchState: null });
}

/** Runs the matching on Claude (Haiku), in the reply function. Logged rather than thrown: a retried run would only do it again. */
export async function matchWithClaude(job: MatchJob): Promise<void> {
  const prompt = await matchPrompt(job);
  if (!prompt) return;
  try {
    if (Object.keys(prompt.refs).length === 0) return await applyMatch(job, prompt, { links: [], maybe: [] });
    const response = await askClaude({
      model: MANAGER_MODEL,
      max_tokens: 1024,
      system: MATCH_SYSTEM,
      tools: [RECORD_TOOL],
      tool_choice: { type: "tool", name: RECORD_TOOL.name },
      messages: [{ role: "user", content: prompt.prompt }],
    });
    const call = response.content.find((block) => block.type === "tool_use");
    if (response.stop_reason === "max_tokens" || !call) throw new Error(`No matches recorded (${response.stop_reason})`);
    await applyMatch(job, prompt, call.input);
  } catch (error) {
    console.error("Deadline matching failed", error);
    await giveUpMatch(job, prompt.requestedAt);
  }
}
