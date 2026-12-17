import { TableItem, getItem, queryByPk, updateItem } from "../db/client";
import { sortKeys } from "../db/keys";
import { askClaude } from "./claude";
import { MANAGER_MODEL } from "./model";

/** How many of its neighbours a guess sees, for a sense of the scale in use. */
const NEIGHBOURS = 25;

/**
 * Guesses how important a new task is (1 most, 10 least) when whoever added
 * it didn't say, from its name, details and how its neighbours in the same
 * project are ranked (TASKS.md, Importance). Runs in the background (the
 * manager's reply function), and leaves the task alone if someone set an
 * importance meanwhile.
 */
export async function guessImportance(pk: string, sk: string): Promise<void> {
  const task = await getItem(pk, sk);
  if (!task || task.importance !== undefined || task.completed) return;
  const neighbours = (await queryByPk(pk, sortKeys.task.prefix))
    .filter((other) => other.sk !== sk && !other.completed && other.importance !== undefined && other.projectId === task.projectId)
    .slice(0, NEIGHBOURS);
  const reply = await askClaude({
    model: MANAGER_MODEL,
    max_tokens: 16,
    system: "You rank tasks by importance from 1 (most important) to 10 (least). Weigh deadlines, money, other people waiting, and how it compares with the other tasks listed. Reply with the number only.",
    messages: [{ role: "user", content: promptFor(task, neighbours) }],
  });
  const text = reply.content.map((block) => (block.type === "text" ? block.text : "")).join("");
  const guess = Number.parseInt(/\d+/.exec(text)?.[0] ?? "", 10);
  if (!Number.isInteger(guess)) return;
  const importance = Math.min(10, Math.max(1, guess));
  if ((await getItem(pk, sk))?.importance !== undefined) return;
  await updateItem(pk, sk, { importance });
}

function promptFor(task: TableItem, neighbours: TableItem[]): string {
  const lines = [`New task: ${task.name as string}`];
  if (task.description) lines.push(`Details: ${task.description as string}`);
  if (task.deadline) lines.push(`Due: ${task.deadline as string}`);
  if (neighbours.length) {
    lines.push("", "Other open tasks in the same project, with their importance:");
    for (const other of neighbours) lines.push(`- ${other.importance as number}: ${other.name as string}${other.deadline ? ` (due ${other.deadline as string})` : ""}`);
  }
  return lines.join("\n");
}
