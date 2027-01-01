import type { AgentState, TaskStatus } from "life-dashboard-shared-types";
import type { DueUrgency } from "life-dashboard-task-rules";

/** The What's Next design system's light tokens, as on the web (apps/web/src/styles.css). */
export const colors = {
  bg: "#eff5f1",
  surface: "#ffffff",
  surfaceSunk: "#e3ece7",
  text: "#0f2a23",
  muted: "#50645d",
  border: "#d5e0da",
  accent: "#2f6f5e",
  accentText: "#ffffff",
  error: "#b3261e",
  errorBg: "#fbe9e7",
  /** The Next card's evergreen, and the text on it. */
  brand: "#0f332b",
  brandText: "#ffffff",
  brandMuted: "#b9d6ca",
  /** Leaf: only ever on the Next card, never on a light background. */
  signal: "#c5ec6e",
  signalText: "#0f332b",
} as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const;

export const radius = 8;
/** Dashboard cards and the Next card. */
export const radiusCard = 20;
export const radiusPill = 999;

/** The design system's type scale. */
export const type = {
  display: { fontSize: 32, lineHeight: 36, fontWeight: "700" },
  title: { fontSize: 24, lineHeight: 29, fontWeight: "700" },
  heading: { fontSize: 17, lineHeight: 22, fontWeight: "600" },
  body: { fontSize: 15, lineHeight: 22 },
  label: { fontSize: 13, lineHeight: 18, fontWeight: "600" },
  small: { fontSize: 13, lineHeight: 18 },
} as const;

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
export const ERROR_TONE: BadgeTone = { color: colors.error, backgroundColor: colors.errorBg };

/** A sprint's open questions (LIST.md), as on the web: the box, its border, its text, and its buttons. */
export const QUESTION_TONE: BadgeTone = { color: "#343a80", backgroundColor: "#e6e8fb" };
export const QUESTION_BORDER = "#b4b9ec";
export const QUESTION_BUTTON = "#434a9c";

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
