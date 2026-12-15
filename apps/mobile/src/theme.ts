import type { AgentState } from "life-dashboard-shared-types";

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
}

export const NEUTRAL_TONE: BadgeTone = { color: colors.muted, backgroundColor: colors.surfaceSunk };
/** For a task that can't start yet, and for queued agent work. */
export const WAITING_TONE: BadgeTone = { color: "#7a5c00", backgroundColor: "#fdf3d6" };

/** Matches the web app's agent badge colors. */
export const AGENT_TONES: Record<AgentState, BadgeTone> = {
  queued: WAITING_TONE,
  claimed: WAITING_TONE,
  running: { color: "#1d5fa8", backgroundColor: "#e3eefb" },
  needs_review: { color: "#6b3fa0", backgroundColor: "#efe7f8" },
  done: NEUTRAL_TONE,
  failed: { color: colors.error, backgroundColor: colors.errorBg },
};
