import type { AgentState } from "life-dashboard-shared-types";

/** Where agent work on a task stands, as the apps show it. */
export const AGENT_STATE_LABELS: Record<AgentState, string> = {
  queued: "Agent: queued",
  claimed: "Agent: starting",
  running: "Agent: working",
  needs_review: "Agent: review",
  done: "Agent: done",
  failed: "Agent: failed",
};
