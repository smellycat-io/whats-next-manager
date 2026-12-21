import Anthropic from "@anthropic-ai/sdk";
import { TableItem, getItem, updateItem } from "../db/client";
import { type RunUsage, countJobs } from "../lib/ai-jobs";
import { ownKeyOf } from "../lib/own-key";
import { spaceFrom } from "../lib/spaces";
import { askClaude } from "./claude";
import { INSTRUCTIONS, ReplyJob, conversationFor } from "./conversation";
import { type ModelChoice, jobsAsked, modelFor } from "./model";
import { reachInstructions } from "./home";
import { WEB_SEARCH_TOOL, searchesWeb } from "./desk";
import { ToolContext, runTool, toolsFor } from "./tools";

function textOf(content: Anthropic.ContentBlock[]): string {
  return content
    .filter((block): block is Anthropic.TextBlock => block.type === "text")
    .map((block) => block.text)
    .join("\n\n")
    .trim();
}

// The space's tools, with input streaming on: big tool inputs (a batch of
// tracker rows) arrive as they're written. runTool checks every input, and
// a reply cut off at max_tokens never runs its tools.
const streamed = (tools: Anthropic.Tool[]): Anthropic.Tool[] => tools.map((tool) => ({ ...tool, eager_input_streaming: true }));

/** How many times a reply resumes a turn its web searches paused, before giving up on it. */
const MAX_RESUMES = 5;

/**
 * Runs the model with its tools until it answers; returns the answer, what
 * it did and the tokens used. Each round is a sign of life for the reply.
 */
async function converse(job: ReplyJob, reply: TableItem, ownKey: string | null, saveProgress: (tools: ToolContext) => Promise<void>): Promise<{ text: string; tools: ToolContext; usage: RunUsage; choice: ModelChoice; jobs: number }> {
  const { space, context, history, question, role } = await conversationFor(job, reply);
  const choice = modelFor(question, context.desk !== undefined);
  // A desk's reports may search the web, on Claude only (DESKS.md, Outside research).
  const serverTools = searchesWeb(context.desk) ? [WEB_SEARCH_TOOL] : [];
  // Web search's filtering runs in a container, kept across the reply's calls.
  let container: string | undefined;
  let resumes = 0;
  const messages: Anthropic.MessageParam[] = history;
  const tools: ToolContext = { space, context, askedBy: question.sentBy as string, role, actions: [], readsPdfs: true };
  const jobs = jobsAsked(question);
  const usage: RunUsage = { inputTokens: 0, outputTokens: 0, cacheWriteTokens: 0, cacheReadTokens: 0 };
  for (let round = 0; ; round++) {
    const response = await askClaude({
      model: choice.model,
      max_tokens: 32000,
      output_config: { effort: "medium" },
      // Caches the instructions, context and chat so far across the tool rounds.
      cache_control: { type: "ephemeral" },
      system: [
        { type: "text", text: [INSTRUCTIONS, reachInstructions(space)].filter(Boolean).join("\n\n") },
        { type: "text", text: context.text },
      ],
      tools: [...streamed(toolsFor(space, context.desk)), ...serverTools],
      messages: [...messages],
      ...(container && { container }),
    }, ownKey ?? undefined);
    container = response.container?.id ?? container;
    usage.inputTokens += response.usage.input_tokens;
    usage.outputTokens += response.usage.output_tokens;
    usage.cacheWriteTokens += response.usage.cache_creation_input_tokens ?? 0;
    usage.cacheReadTokens += response.usage.cache_read_input_tokens ?? 0;
    const searches = response.usage.server_tool_use?.web_search_requests ?? 0;
    if (searches) usage.webSearches = (usage.webSearches ?? 0) + searches;

    if (response.stop_reason === "refusal") return { text: "I can't help with that one.", tools, usage, choice, jobs };
    // The server paused its own search loop: send its turn back unchanged and it carries on.
    if (response.stop_reason === "pause_turn" && resumes < MAX_RESUMES) {
      resumes++;
      messages.push({ role: "assistant", content: response.content });
      continue;
    }
    const calls = response.content.filter((block): block is Anthropic.ToolUseBlock => block.type === "tool_use");
    if (response.stop_reason !== "tool_use" || calls.length === 0 || round >= choice.maxToolRounds) {
      let text = textOf(response.content);
      if (response.stop_reason === "max_tokens") text += "\n\n(I ran out of room there; ask me to go on.)";
      if (response.stop_reason === "tool_use") text += "\n\n(I stopped digging there; ask me to keep going.)";
      return { text: text.trim() || (tools.actions.length ? "Done:" : "(no reply)"), tools, usage, choice, jobs };
    }
    messages.push({ role: "assistant", content: response.content });
    // One at a time: a call may use what an earlier one made (a new Project's id).
    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const call of calls) results.push(await runTool(tools, call));
    messages.push({ role: "user", content: results });
    await saveProgress(tools);
  }
}

/** The asker removed their own key after asking on it. */
class OwnKeyRemoved extends Error {}

function failureText(error: unknown, ownKey: boolean): string {
  if (ownKey && (error instanceof Anthropic.AuthenticationError || error instanceof OwnKeyRemoved)) return "Your API key was refused. Check it in Settings.";
  if (error instanceof Anthropic.AuthenticationError) return "The manager's Claude API key isn't set up yet.";
  if (error instanceof Anthropic.RateLimitError) return "Claude is busy right now. Try again in a minute.";
  return "The manager couldn't answer this time. Try again.";
}

/**
 * Writes the manager's reply into its unfinished message. Never throws, so
 * an invocation isn't retried into a second answer; a reply already
 * started is left alone.
 */
export async function writeReply(job: ReplyJob): Promise<void> {
  const pk = spaceFrom(job.space).pk;
  const reply = await getItem(pk, job.replySk);
  if (reply?.replyState !== "queued") return;
  // Paid for by the person who asked, on their own key, when they had one then; never on ours instead.
  const onOwnKey = reply.paidBy === "own-key";
  await updateItem(pk, job.replySk, { replyState: "working", heartbeatAt: new Date().toISOString() });
  try {
    // What it's done so far is kept as it goes, so a reply that fails part way can still be undone.
    const saveProgress = (tools: ToolContext) => updateItem(pk, job.replySk, { actions: tools.actions, heartbeatAt: new Date().toISOString() }).then(() => undefined);
    const ownKey = onOwnKey ? await ownKeyOf(reply.askedBy as string) : null;
    if (onOwnKey && !ownKey) throw new OwnKeyRemoved();
    const { text, tools, usage, choice, jobs } = await converse(job, reply, ownKey, saveProgress);
    // Runs on the asker's own key never count (PRICING.md).
    // A desk reply that writes a report or searches the web is a job too (DESKS.md, Cost).
    const research = usage.webSearches || tools.actions.some((action) => action.kind === "report");
    const asked = Math.max(jobs, research ? 1 : 0);
    const jobsUsed = ownKey ? 0 : await countJobs(tools.askedBy, asked, usage);
    await updateItem(pk, job.replySk, { replyState: "done", text, actions: tools.actions, usage, model: choice.model, jobsUsed: jobsUsed || null });
  } catch (error) {
    console.error("Manager reply failed", error);
    await updateItem(pk, job.replySk, { replyState: "failed", text: failureText(error, onOwnKey) });
  }
}
