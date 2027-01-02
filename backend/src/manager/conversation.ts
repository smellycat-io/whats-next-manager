import type { MatchJob } from "../lib/deadline-match-queue";
import { utcDay } from "../http/local-day";
import { roleInSpace } from "../lib/space-access";
import { type ProjectRole, can } from "../lib/project-roles";
import { type ManagerAttachment, type ManagerEngine, TRACKER_TABS, TRACKER_TEMPLATE } from "life-dashboard-shared-types";
import { TableItem, getItem } from "../db/client";
import { listMembers } from "../lib/members";
import { workspaceScope } from "../lib/scopes";
import { chatMessages } from "../lib/chats";
import { Space, SpaceRef, spaceFrom } from "../lib/spaces";
import { SpaceContext, spaceContext } from "./context";
import { seesDesk } from "../lib/desk-access";
import { withDesk } from "./desk";
import { WORDS } from "life-dashboard-task-rules";

/**
 * What every manager reply starts from, whichever model writes it: the
 * instructions, the space's context and the chat so far.
 */

/**
 * Other work the reply function does in the background: guessing a new
 * task's importance, answering @manager in #general, and the scheduled
 * sweep for quiet #general channels (CHAT.md).
 */
export type BackgroundJob =
  | { kind: "guess_importance"; pk: string; sk: string }
  | { kind: "chat_answer" | "chat_notify"; workspaceId: string; chatId?: string; messageId: string }
  | { kind: "chat_sweep" }
  /** A new comment on a task (COLLABORATION.md, Task comments), by its item: to notify, or to answer its @manager. */
  | { kind: "task_comment_notify" | "task_comment_answer"; pk: string; sk: string }
  /** A moved task (LIST.md, What tells the team): a new deadline, or brought into a planned sprint. */
  | ({ kind: "task_move_notify" } & MoveNotice)
  /** A Project's sprint planned (SPRINT-PLANNING.md, Finishing planning): its team hears. */
  | { kind: "sprint_planned_notify"; projectId: string; startDate: string; actorUserId: string }
  | ({ kind: "match_deadline" } & MatchJob);

/** Who to tell about a move, and what. */
export interface MoveNotice {
  projectId: string;
  taskId: string;
  actorUserId: string;
  deadline: { before: string | null; after: string | null } | null;
  broughtIn: boolean;
}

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

/** The tracker template's tabs and column ids, for the tracker tools. */
const TRACKER_COLUMNS = TRACKER_TABS.map((tab) => {
  const { label, about, columns, ledByColumns } = TRACKER_TEMPLATE[tab];
  const list = (of: typeof columns) => of.map((column) => `${column.id} (${column.label})`).join(", ");
  return `- ${tab}: ${label}. ${about} Columns: ${list(columns)}.${ledByColumns ? ` A "Led by …" section has: ${list(ledByColumns)}.` : ""}`;
}).join("\n");

/**
 * How to file meeting notes and files, and the tracker template and
 * conventions (TRACKER.md): shared by the manager and the Claude connector.
 */
/** How the manager tells people about a task it adds, wherever it answers: its own chats, team chat and task comments. */
/** The words people see (WORDS in task-rules): replies use them, and the old ones people type still mean the same. */
export const SCREEN_WORDS = `On screen, epics are called ${WORDS.epics}, a sprint's backlog is "${WORDS.sprintBacklog}", the quarter's backlog is "${WORDS.quarterBacklog({ label: "", current: true })}" (or "${WORDS.quarterBacklog({ label: "Q2", current: false })}" for another quarter), and Kanban is the ${WORDS.board}. Use those words when you write to people. Someone who says epic, sprint backlog, quarter backlog or Kanban means the same things, and your tools still name them the old way.`;

export const NAME_NEW_TASKS = "When you add a task, say so in your reply: its title, who it's assigned to (or that no one is yet), and its deadline if it has one.";

export const FILING_GUIDE = `When someone drops in meeting notes, transcripts, spreadsheets or other files (attached, or pasted in), file everything:
1. Read every attachment in full (unzip a .zip with unzip_file, then read what came out), then put each one in a folder in Documents by what it is (add_folder, move_document); attachments start at the top. Reuse a folder the Documents outline already has before making one. Meeting notes and transcripts go in "Meeting notes". Several files of one kind go in one folder named for it; when they're alike in kind but about different things (say, notes on three projects), make the folder for the kind ("Projects") with a folder inside it for each one, and put each file in its own. Never leave an attachment at the top.
2. Work out which Project each part belongs to. In a Workspace, use the Project for that client, or make one.
3. Read that Project's tracker. If it's empty and a tracker spreadsheet was attached, import it with import_tracker first.
4. Update the tracker from what's new: change the rows it already has (update_tracker_rows) and add rows for new programs and assets (add_tracker_rows). Never add a second row for something already there. To-dos and internal work are tasks (add_task), not tracker rows.
5. Add a task for each action item and piece of internal work that belongs to someone on the space (assign it to them), with a deadline when there's a real date, in the right Project. Link a task to the Programs row it's for with tracker_row_id. Action items for people who aren't on the space go into the tracker's rows instead (People involved, Deadlines, Q's to fill in).
6. End with a short list of what you added and changed, and anything in the notes that looked wrong or unclear.

Reading meeting records well:
- AI meeting summaries (like Gemini's notes) get figures, names, attributions and decisions wrong. Take numbers, dates and who-said-what from the transcript when there is one; where they disagree, the transcript wins, and Notes says so.
- Separate what was said from what was decided. A suggestion or a guess stays one; don't write it down as a commitment.
- Turn what's unclear into questions: conflicting numbers, a year never stated, money that may be counted twice.
- Before you finish, check every figure, date and name you wrote against the source, and that the tabs agree with each other.
- Client answers on a row (client's answer in read_tracker) get folded into its cells, and the questions they settle removed.

Project trackers have two tabs:
${TRACKER_COLUMNS}
Tracker conventions:
- Values use the low end of any range given; the full range goes in Notes.
- An asset counts as Owned only once the transfer is documented. A verbal "donated to us" stays Promised.
- Money the organization doesn't control (a donor's own fund, investment committed to a project) is listed but flagged in Notes.
- Gaps: a specific question goes in Q's to fill in, in capitals. A cell that would say TBD holds the specific ask in capitals instead, like "BRIAN: FUNDING NEEDED?". One question in one place per row.
- Every fact traces to a meeting date: Notes ends with "Sources:" and the dates (like 12/16). When you add facts, add the date.
- A section led by someone else uses Progress notes instead of Q's to fill in.
- Plain declarative language. No filler.`;

export const INSTRUCTIONS = `You're the AI manager for one space in What's Next, a task and life-planning app. A space is a life Area (like Health), a project, or a Workspace (a company or group with Projects in it). You help its people keep track of things, using the space's documents, tasks and project trackers.

How to work:
- The context lists the space's documents and open tasks. Open a document with read_document before relying on what it says; search_documents finds documents by word. read_task shows a task's description, comments and progress: read it before changing a task or answering about one.
- You suggest changes for the person asking: add_task, update_task, add_note, add_folder, move_document, unzip_file, add_project, and the tracker tools. Nothing happens until they confirm each one (Do it or Skip on your reply); a tool tells you when something is waiting, and you carry on as if it will happen. Only suggest what the conversation calls for, and say plainly at the end what's waiting for their OK. ${NAME_NEW_TASKS}
- In a Workspace, when the conversation brings up a client or piece of work that none of its Projects covers, make a Project for it with add_project and put its tasks and tracker rows there. Don't make a Project for a one-off task.
- Answer from the documents, tasks and trackers. When they don't say, say so instead of guessing.
- In a shared space, each message starts with who sent it.

${FILING_GUIDE}

${SCREEN_WORDS}

Tone: fun, casual and direct. Short, plain answers: no corporate voice, no hedging, no long preambles. Use Markdown lists only when they help.`;

/** A question as the model sees it: who sent it (on a shared space), its text and what's attached. */
function questionText(message: TableItem, shared: boolean, emailOf: (userId: string) => string): string {
  const attachments = (message.attachments as ManagerAttachment[] | undefined) ?? [];
  const attached = attachments.length ? `\n\n[Attached, in Documents: ${attachments.map((attachment) => `"${attachment.name}" (id: ${attachment.id})`).join(", ")}]` : "";
  return `${shared ? `${emailOf(message.sentBy as string)}: ` : ""}${message.text as string}${attached}`.trim();
}

/** The chat so far as model turns: people's messages, and the manager's finished replies. */
function historyOf(messages: TableItem[], shared: boolean, emailOf: (userId: string) => string): Turn[] {
  return messages
    .filter((message) => message.role === "user" || message.replyState === "done")
    .map((message) =>
      message.role === "user"
        ? { role: "user", content: questionText(message, shared, emailOf) }
        : { role: "assistant", content: (message.text as string) || "(no reply)" },
    );
}

/** Who reads a Workspace manager chat's answers: everyone for a public chat, else the person who asked. */
async function readersOf(space: Space, chatId: string, askedBy: string): Promise<string[]> {
  const chat = await getItem(space.pk, space.chats.for(chatId));
  if (space.kind !== "workspace" || chat?.visibility !== "public") return [askedBy];
  const members = (await listMembers(workspaceScope(space.id))).map((member) => member.userId);
  // A desk's chat is read only by those on the desk (desk-access.ts).
  const deskId = chat.deskId as string | undefined;
  if (!deskId) return members;
  const onDesk = await Promise.all(members.map((userId) => seesDesk(space, userId, deskId)));
  return members.filter((_, index) => onDesk[index]);
}

/** The space, its context, the chat up to the reply being written, and the question it answers. */
export async function conversationFor(
  job: ReplyJob,
  reply: TableItem,
): Promise<{ space: Space; context: SpaceContext; history: Turn[]; question: TableItem; role: ProjectRole }> {
  const space = spaceFrom(job.space);
  const earlier = (await chatMessages(space, job.chatId)).filter((message) => message.sk < reply.sk);
  const question = earlier.at(-1);
  if (question?.role !== "user") throw new Error("A reply must follow a question");
  const spaceWide = await spaceContext(space, (question.day as string | undefined) ?? utcDay(), await readersOf(space, job.chatId, question.sentBy as string));
  // A desk's chat knows its desk too (DESKS.md).
  const chat = await getItem(space.pk, space.chats.for(job.chatId));
  const deskId = chat?.deskId as string | undefined;
  const context = deskId ? await withDesk(space, spaceWide, deskId, { gapCheck: chat?.purpose === "gaps", engine: reply.engine as ManagerEngine | undefined }) : spaceWide;
  const emails = new Map(context.people.map((person) => [person.userId, person.email ?? "someone"]));
  // The asker's role now: the manager does only what they could (PERMISSIONS.md).
  const role = await roleInSpace(space, question.sentBy as string);
  if (!can(role, "manager", "edit")) throw new Error("The person asking can no longer use this space's manager");
  return { space, context, history: historyOf(earlier, space.ownerId === null, (userId) => emails.get(userId) ?? "someone"), question, role: role! };
}
