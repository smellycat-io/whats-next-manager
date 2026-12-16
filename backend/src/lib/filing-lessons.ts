import { TableItem, putItem, queryByPk } from "../db/client";
import { sortKeys } from "../db/keys";
import { badRequest } from "../http/errors";

/**
 * What the dispatcher learns from (AGENT-WORKERS.md, Filing checks): each
 * time someone answers its "Did I file this right?" check, or moves one of
 * their own tasks to another Area or project. One lesson per task, the
 * latest answer winning, in the user's partition.
 */
export type FilingVerdict = "right" | "moved";

/** How many lessons the dispatcher reads, newest first. */
export const FILING_LESSON_LIMIT = 50;
const MAX_REASON_LENGTH = 300;
const MAX_TEXT_LENGTH = 500;

/** Only the dispatcher (a delegate) sets a filing reason; the user can only clear it by answering. */
export function assertValidFilingReason(value: unknown, delegated: boolean): void {
  if (value === undefined || value === null) return;
  if (!delegated) throw badRequest("Only the dispatcher sets filingReason; send null to answer its check");
  if (typeof value !== "string" || !value.trim() || value.length > MAX_REASON_LENGTH) {
    throw badRequest(`filingReason must be text of at most ${MAX_REASON_LENGTH} characters`);
  }
}

interface PlacementChange {
  projectId?: string | null;
  areaIds?: string[];
  filingReason?: string | null;
}

function placementChanged(before: TableItem, change: PlacementChange): boolean {
  const projectMoved = change.projectId !== undefined && (change.projectId ?? undefined) !== before.projectId;
  const areasBefore = new Set((before.areaIds as string[] | undefined) ?? []);
  const areasMoved =
    change.areaIds !== undefined && (change.areaIds.length !== areasBefore.size || change.areaIds.some((id) => !areasBefore.has(id)));
  return projectMoved || areasMoved;
}

/**
 * The lesson a person's own change to a task teaches, if any: moving it,
 * or confirming the dispatcher's guess by clearing its filing reason.
 * Leaving a task with no Area or project teaches nothing.
 */
export function verdictOf(before: TableItem, change: PlacementChange): FilingVerdict | null {
  if (placementChanged(before, change)) return "moved";
  if (before.filingReason && change.filingReason === null) return "right";
  return null;
}

export async function recordFilingLesson(pk: string, taskId: string, after: TableItem, verdict: FilingVerdict): Promise<void> {
  const areaIds = (after.areaIds as string[] | undefined) ?? [];
  if (!after.projectId && areaIds.length === 0) return;
  const text = [after.name, after.description].filter(Boolean).join(" ").slice(0, MAX_TEXT_LENGTH);
  await putItem({
    pk,
    sk: sortKeys.filingLesson.for(taskId),
    type: "FILING_LESSON",
    text,
    projectId: after.projectId ?? null,
    areaIds,
    verdict,
    learnedAt: new Date().toISOString(),
  });
}

export async function listFilingLessons(pk: string) {
  const items = await queryByPk(pk, sortKeys.filingLesson.prefix);
  return items
    .sort((a, b) => String(b.learnedAt).localeCompare(String(a.learnedAt)))
    .slice(0, FILING_LESSON_LIMIT)
    .map((item) => ({
      taskId: sortKeys.filingLesson.idOf(item),
      text: item.text as string,
      projectId: (item.projectId as string | null) ?? null,
      areaIds: (item.areaIds as string[] | undefined) ?? [],
      verdict: item.verdict as FilingVerdict,
      learnedAt: item.learnedAt as string,
    }));
}
