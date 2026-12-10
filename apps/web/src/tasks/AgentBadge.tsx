import type { AgentState } from "life-dashboard-shared-types";

const LABELS: Record<AgentState, string> = {
  queued: "Agent: queued",
  claimed: "Agent: starting",
  running: "Agent: working",
  needs_review: "Agent: review",
  done: "Agent: done",
  failed: "Agent: failed",
};

/** Where agent work on a task stands; nothing for tasks that aren't agent work. */
export function AgentBadge({ state }: { state: AgentState | null }) {
  if (!state) return null;
  return <span className={`badge agent-${state}`}>{LABELS[state]}</span>;
}
