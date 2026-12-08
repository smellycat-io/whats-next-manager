import Anthropic from "@anthropic-ai/sdk";
import { TableItem, getItem, updateItem } from "../db/client";
import type { Proposal } from "../lib/chats";
import { spaceFrom } from "../lib/spaces";
import { askClaude } from "./claude";
import { INSTRUCTIONS, ReplyJob, conversationFor } from "./conversation";
import { MANAGER_MODEL } from "./model";
import { MANAGER_TOOLS, ToolContext, runTool } from "./tools";

// Enough rounds of reading and proposing for one answer.
const MAX_TOOL_ROUNDS = 8;

function textOf(content: Anthropic.ContentBlock[]): string {
  return content
    .filter((block): block is Anthropic.TextBlock => block.type === "text")
    .map((block) => block.text)
    .join("\n\n")
    .trim();
}

interface Usage {
  inputTokens: number;
  outputTokens: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
}

/** Runs the model with its tools until it answers; returns the answer, its proposals and the tokens used. */
async function converse(job: ReplyJob, reply: TableItem): Promise<{ text: string; proposals: Proposal[]; usage: Usage }> {
  const { space, context, history } = await conversationFor(job, reply);
  const messages: Anthropic.MessageParam[] = history;
  const tools: ToolContext = { space, context, proposals: [], readsPdfs: true };
  const usage: Usage = { inputTokens: 0, outputTokens: 0, cacheWriteTokens: 0, cacheReadTokens: 0 };
  for (let round = 0; ; round++) {
    const response = await askClaude({
      model: MANAGER_MODEL,
      max_tokens: 16000,
      output_config: { effort: "medium" },
      // Caches the instructions, context and chat so far across the tool rounds.
      cache_control: { type: "ephemeral" },
      system: [
        { type: "text", text: INSTRUCTIONS },
        { type: "text", text: context.text },
      ],
      tools: MANAGER_TOOLS,
      messages: [...messages],
    });
    usage.inputTokens += response.usage.input_tokens;
    usage.outputTokens += response.usage.output_tokens;
    usage.cacheWriteTokens += response.usage.cache_creation_input_tokens ?? 0;
    usage.cacheReadTokens += response.usage.cache_read_input_tokens ?? 0;

    if (response.stop_reason === "refusal") return { text: "I can't help with that one.", proposals: [], usage };
    const calls = response.content.filter((block): block is Anthropic.ToolUseBlock => block.type === "tool_use");
    if (response.stop_reason !== "tool_use" || calls.length === 0 || round >= MAX_TOOL_ROUNDS) {
      let text = textOf(response.content);
      if (response.stop_reason === "max_tokens") text += "\n\n(I ran out of room there; ask me to go on.)";
      if (response.stop_reason === "tool_use") text += "\n\n(I stopped digging there; ask me to keep going.)";
      return { text: text.trim() || (tools.proposals.length ? "Here's what I'd add:" : "(no reply)"), proposals: tools.proposals, usage };
    }
    messages.push({ role: "assistant", content: response.content });
    messages.push({ role: "user", content: await Promise.all(calls.map((call) => runTool(tools, call))) });
  }
}

function failureText(error: unknown): string {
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
  await updateItem(pk, job.replySk, { replyState: "working", heartbeatAt: new Date().toISOString() });
  try {
    const { text, proposals, usage } = await converse(job, reply);
    await updateItem(pk, job.replySk, { replyState: "done", text, proposals, usage, model: MANAGER_MODEL });
  } catch (error) {
    console.error("Manager reply failed", error);
    await updateItem(pk, job.replySk, { replyState: "failed", text: failureText(error) });
  }
}
