import { PREVIEWS, type Preview } from "life-dashboard-shared-types";
import { TableItem } from "../db/client";
import { DEFAULT_BUDGET_RESERVE_PERCENT, TokenBudget } from "./token-budget";

/**
 * The user's SETTINGS item. Only the token budget fields are built so far
 * (see AGENT-WORKERS.md); the others in DATA-MODEL.md join them as their
 * features are built.
 */
export interface SettingsFields {
  tokenBudgets: TokenBudget[];
  budgetReservePercent: number;
  /** Features still being built that this person sees (shared-types PREVIEWS). */
  previews: Preview[];
}

export function toSettings(item: TableItem | undefined): SettingsFields {
  return {
    tokenBudgets: (item?.tokenBudgets as TokenBudget[] | undefined) ?? [],
    budgetReservePercent:
      (item?.budgetReservePercent as number | undefined) ?? DEFAULT_BUDGET_RESERVE_PERCENT,
    previews: ((item?.previews as string[] | undefined) ?? []).filter((preview): preview is Preview => PREVIEWS.includes(preview as Preview)),
  };
}
