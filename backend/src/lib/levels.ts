import { getItem, userPk } from "../db/client";
import { sortKeys } from "../db/keys";
import { badRequest } from "../http/errors";

/**
 * A space's place on the person's own Priority Ladder (BUDGETS.md,
 * Dashboards): one of their levels, null to clear it, or undefined to
 * leave it as it is.
 */
export async function ownLevel(userId: string, value: unknown): Promise<string | null | undefined> {
  if (value === undefined || value === null) return value;
  if (typeof value !== "string" || !(await getItem(userPk(userId), sortKeys.priorityLevel.for(value)))) throw badRequest("priorityLevelId must be one of your priority levels");
  return value;
}
