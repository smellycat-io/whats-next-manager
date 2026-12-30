import type Anthropic from "@anthropic-ai/sdk";
import { askClaude } from "./claude";
import { MANAGER_MODEL } from "./model";
import { type ToolContext, runTool } from "./tools";

/** How many rounds of tool calls a short answer gets before it must reply. */
const MAX_ROUNDS = 6;

/**
 * Runs the model with `tools` until it answers, for the manager's short
 * answers outside its own chats (team chat, task comments); returns its
 * text. Changes it calls for are proposals on `context.actions`. On the
 * asker's own key when given.
 */
export async function converse(context: ToolContext, instructions: string, prompt: string, tools: Anthropic.Tool[], ownKey?: string): Promise<string> {
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: prompt }];
  for (let round = 0; ; round++) {
    const response = await askClaude(
      {
        model: MANAGER_MODEL,
        max_tokens: 4000,
        system: [
          { type: "text", text: instructions },
          { type: "text", text: context.context.text },
        ],
        tools,
        messages,
      },
      ownKey,
    );
    const calls = response.content.filter((block): block is Anthropic.ToolUseBlock => block.type === "tool_use");
    if (response.stop_reason !== "tool_use" || calls.length === 0 || round >= MAX_ROUNDS) {
      return response.content
        .filter((block): block is Anthropic.TextBlock => block.type === "text")
        .map((block) => block.text)
        .join("\n")
        .trim();
    }
    messages.push({ role: "assistant", content: response.content });
    // One at a time: a task may go into the Project an earlier call made.
    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const call of calls) results.push(await runTool(context, call));
    messages.push({ role: "user", content: results });
  }
}
