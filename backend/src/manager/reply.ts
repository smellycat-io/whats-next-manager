import Anthropic from "@anthropic-ai/sdk";
import { TableItem, getItem, updateItem } from "../db/client";
import { Proposal, chatMessages } from "../lib/chats";
import { SpaceRef, spaceFrom } from "../lib/spaces";
import { askClaude } from "./claude";
import { spaceContext } from "./context";
import { MANAGER_MODEL } from "./model";
import { MANAGER_TOOLS, ToolContext, runTool } from "./tools";

/** A manager reply to write: the unfinished reply message, in its chat and space. */
export interface ReplyJob {
  space: SpaceRef;
  chatId: string;
  replySk: string;
}

// Enough rounds of reading and proposing for one answer.
const MAX_TOOL_ROUNDS = 8;

const INSTRUCTIONS = `You're the AI manager for one space in What's Next, a task and life-planning app. A space is a life Area (like Health), a project, or a Workspace (a company or group with Projects in it). You help its people keep track of things, using the space's documents and tasks.

How to work:
- The context lists the space's documents and open tasks. Open a document with read_document before relying on what it says; search_documents finds documents by word.
- You can't change anything yourself. To add a task or a note, call propose_task or propose_note; someone confirms it in the app. Say plainly what you proposed, and never say you added or changed anything.
- Asked to pull action items out of notes, propose one task for each.
- Answer from the documents and tasks. When they don't say, say so instead of guessing.
- In a shared space, each message starts with who sent it.

Tone: fun, casual and direct. Short, plain answers: no corporate voice, no hedging, no long preambles. Use Markdown lists only when they help.`;

/** The chat so far as model turns: people's messages, and the manager's finished replies. */
function historyOf(messages: TableItem[], shared: boolean, emailOf: (userId: string) => string): Anthropic.MessageParam[] {
  return messages
    .filter((message) => message.role === "user" || message.replyState === "done")
    .map((message) =>
      message.role === "user"
        ? { role: "user", content: shared ? `${emailOf(message.sentBy as string)}: ${message.text}` : (message.text as string) }
        : { role: "assistant", content: (message.text as string) || "(no reply)" },
    );
}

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
  const space = spaceFrom(job.space);
  const context = await spaceContext(space, new Date().toISOString().slice(0, 10));
  const emails = new Map(context.people.map((person) => [person.userId, person.email ?? "someone"]));
  const earlier = (await chatMessages(space, job.chatId)).filter((message) => message.sk < reply.sk);
  const messages = historyOf(earlier, space.ownerId === null, (userId) => emails.get(userId) ?? "someone");

  const tools: ToolContext = { space, context, proposals: [] };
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
  await updateItem(pk, job.replySk, { replyState: "working" });
  try {
    const { text, proposals, usage } = await converse(job, reply);
    await updateItem(pk, job.replySk, { replyState: "done", text, proposals, usage, model: MANAGER_MODEL });
  } catch (error) {
    console.error("Manager reply failed", error);
    await updateItem(pk, job.replySk, { replyState: "failed", text: failureText(error) });
  }
}
