import { TableItem } from "../db/client";
import { chatMessages } from "../lib/chats";
import { Space, SpaceRef, spaceFrom } from "../lib/spaces";
import { SpaceContext, spaceContext } from "./context";

/**
 * What every manager reply starts from, whichever model writes it: the
 * instructions, the space's context and the chat so far.
 */

/** A manager reply to write: the unfinished reply message, in its chat and space. */
export interface ReplyJob {
  space: SpaceRef;
  chatId: string;
  replySk: string;
}

/** One turn of the chat, in the shape both Claude and Ollama take. */
export interface Turn {
  role: "user" | "assistant";
  content: string;
}

export const INSTRUCTIONS = `You're the AI manager for one space in What's Next, a task and life-planning app. A space is a life Area (like Health), a project, or a Workspace (a company or group with Projects in it). You help its people keep track of things, using the space's documents and tasks.

How to work:
- The context lists the space's documents and open tasks. Open a document with read_document before relying on what it says; search_documents finds documents by word.
- You can't change anything yourself. To add a task or a note, call propose_task or propose_note; someone confirms it in the app. Say plainly what you proposed, and never say you added or changed anything.
- Asked to pull action items out of notes, propose one task for each.
- In a Workspace, when the conversation brings up a new piece of work that none of its Projects covers, propose a Project for it with propose_project, then its tasks with the project_id that gives. Don't propose a Project for a one-off task.
- Answer from the documents and tasks. When they don't say, say so instead of guessing.
- In a shared space, each message starts with who sent it.

Tone: fun, casual and direct. Short, plain answers: no corporate voice, no hedging, no long preambles. Use Markdown lists only when they help.`;

/** The chat so far as model turns: people's messages, and the manager's finished replies. */
function historyOf(messages: TableItem[], shared: boolean, emailOf: (userId: string) => string): Turn[] {
  return messages
    .filter((message) => message.role === "user" || message.replyState === "done")
    .map((message) =>
      message.role === "user"
        ? { role: "user", content: shared ? `${emailOf(message.sentBy as string)}: ${message.text}` : (message.text as string) }
        : { role: "assistant", content: (message.text as string) || "(no reply)" },
    );
}

/** The space, its context and the chat up to the reply being written. */
export async function conversationFor(job: ReplyJob, reply: TableItem): Promise<{ space: Space; context: SpaceContext; history: Turn[] }> {
  const space = spaceFrom(job.space);
  const context = await spaceContext(space, new Date().toISOString().slice(0, 10));
  const emails = new Map(context.people.map((person) => [person.userId, person.email ?? "someone"]));
  const earlier = (await chatMessages(space, job.chatId)).filter((message) => message.sk < reply.sk);
  return { space, context, history: historyOf(earlier, space.ownerId === null, (userId) => emails.get(userId) ?? "someone") };
}
