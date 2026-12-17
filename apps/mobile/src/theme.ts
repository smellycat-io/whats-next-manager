import type { AgentState, TaskStatus } from "life-dashboard-shared-types";
import type { DueUrgency } from "life-dashboard-task-rules";

/** The web app's light palette (apps/web/src/styles.css), so both apps look alike. */
export const colors = {
  bg: "#f6f5f2",
  surface: "#ffffff",
  surfaceSunk: "#eeece7",
  text: "#1d1c1a",
  muted: "#6b6862",
  border: "#dedad2",
  accent: "#2f6f5e",
  accentText: "#ffffff",
  error: "#b3261e",
  errorBg: "#fbe9e7",
} as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const;

export const radius = 8;

/** A badge's text and background colors. */
export interface BadgeTone {
  color: string;
  backgroundColor: string;
  fontWeight?: "600";
}

export const NEUTRAL_TONE: BadgeTone = { color: colors.muted, backgroundColor: colors.surfaceSunk };
/** For a task that can't start yet, and for queued agent work. */
export const WAITING_TONE: BadgeTone = { color: "#7a5c00", backgroundColor: "#fdf3d6" };

const RUNNING_TONE: BadgeTone = { color: "#1d5fa8", backgroundColor: "#e3eefb" };
const ERROR_TONE: BadgeTone = { color: colors.error, backgroundColor: colors.errorBg };

/** Matches the web app's status badge colors. */
export const STATUS_TONES: Record<TaskStatus, BadgeTone> = {
  Unsorted: WAITING_TONE,
  Backlog: NEUTRAL_TONE,
  "To Do": { color: colors.accent, backgroundColor: colors.surfaceSunk },
  "In Progress": RUNNING_TONE,
  Done: NEUTRAL_TONE,
};

/** Who a shared task is assigned to; bold on the web. */
export const ASSIGNEE_TONE: BadgeTone = { color: colors.text, backgroundColor: colors.surfaceSunk, fontWeight: "600" };

/** Matches the web app's deadline badge colors. */
export const DUE_TONES: Record<DueUrgency, BadgeTone> = { overdue: ERROR_TONE, soon: WAITING_TONE, later: NEUTRAL_TONE };

/** Matches the web app's agent badge colors. */
export const AGENT_TONES: Record<AgentState, BadgeTone> = {
  queued: WAITING_TONE,
  claimed: WAITING_TONE,
  running: RUNNING_TONE,
  needs_review: { color: "#6b3fa0", backgroundColor: "#efe7f8" },
  done: NEUTRAL_TONE,
  failed: ERROR_TONE,
};
