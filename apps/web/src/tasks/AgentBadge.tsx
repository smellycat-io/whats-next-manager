import type { AgentState } from "life-dashboard-shared-types";
import { AGENT_STATE_LABELS } from "life-dashboard-task-rules";

/** Where agent work on a task stands; nothing for tasks that aren't agent work. */
export function AgentBadge({ state }: { state: AgentState | null }) {
  if (!state) return null;
  return <span className={`badge agent-${state}`}>{AGENT_STATE_LABELS[state]}</span>;
}
