import { RETIRED_TRACKER_TAB, TRACKER_TABS, TRACKER_TEMPLATE, type TrackerColumn, type TrackerRow, type TrackerTab } from "life-dashboard-shared-types";

/**
 * Tracker conventions (TRACKER.md): a gap is written as the specific ask
 * in capitals ("BRIAN: FUNDING NEEDED?") and shown in bold red, like the
 * Q's column.
 */
export function isAsk(text: string): boolean {
  const letters = text.replace(/[^A-Za-z]/g, "");
  return letters.length >= 3 && letters === letters.toUpperCase();
}

/** A row's columns; a retired Operations row has none, since it only waits to move to tasks. */
export function columnsOf(row: Pick<TrackerRow, "tab" | "ledBy">): TrackerColumn[] {
  if (row.tab === RETIRED_TRACKER_TAB) return [];
  const template = TRACKER_TEMPLATE[row.tab];
  return row.ledBy ? (template.ledByColumns ?? template.columns) : template.columns;
}

/** One thing the client has to answer. */
/** The column label of a row's own questions (shared-types TRACKER_TEMPLATE). */
export const QUESTIONS_COLUMN = "Q's to fill in";

export interface OpenQuestion {
  rowId: string;
  tab: TrackerTab;
  rowName: string;
  /** The column it's in; "Q's to fill in" for the row's questions. */
  column: string;
  text: string;
}

/** Every open question, tab by tab: each row's Q's, then any ask written in a cell. */
export function openQuestions(rows: TrackerRow[]): OpenQuestion[] {
  const questions: OpenQuestion[] = [];
  for (const tab of TRACKER_TABS) {
    for (const row of rows.filter((candidate) => candidate.tab === tab)) {
      for (const column of columnsOf(row)) {
        const text = row.cells[column.id];
        // Progress notes on a section someone else leads are theirs, not asks of the client.
        if (!text || column.id === "name" || column.id === "progressNotes") continue;
        if (column.kind === "questions" || isAsk(text)) {
          questions.push({ rowId: row.id, tab, rowName: row.cells.name ?? "", column: column.label, text });
        }
      }
    }
  }
  return questions;
}

/**
 * One question cell's separate questions, each to show as its own bullet:
 * split by line and after each "?", with any list markers taken off.
 * Capitals stay as typed.
 */
export function questionParts(text: string): string[] {
  return text
    .split(/\n|(?<=\?)\s+/)
    .map((part) => part.replace(/^\s*(?:[-*\u2022\u25e6]|\d+[.)])\s+/, "").trim())
    .filter(Boolean);
}

/** The open questions as one message to send the client, grouped by tab and row. */
export function questionsMessage(organization: string, questions: OpenQuestion[]): string {
  if (questions.length === 0) return `No open questions for ${organization}.`;
  const lines = [`Open questions for ${organization} (${questions.length})`];
  for (const tab of TRACKER_TABS) {
    const onTab = questions.filter((question) => question.tab === tab);
    if (onTab.length === 0) continue;
    lines.push("", TRACKER_TEMPLATE[tab].label.toUpperCase());
    let lastRow = "";
    for (const question of onTab) {
      if (question.rowId !== lastRow) lines.push(`• ${question.rowName}`);
      lastRow = question.rowId;
      const where = question.column === QUESTIONS_COLUMN ? "" : `${question.column}: `;
      lines.push(`   – ${where}${question.text}`);
    }
  }
  return lines.join("\n");
}

/** A currency cell as money when it's a number ("$180,000"), else as written. */
/** Whole dollars, as $12,500. */
export function dollars(amount: number): string {
  return amount.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
}

export function formatCurrency(value: string | undefined): string {
  if (!value) return "";
  const amount = Number(value.replace(/[$,\s]/g, ""));
  return Number.isFinite(amount) && /\d/.test(value) ? dollars(amount) : value;
}

/** Owned and promised asset value, summing only cells that hold a number. */
export function assetTotals(rows: TrackerRow[]): { owned: number; promised: number } {
  const totals = { owned: 0, promised: 0 };
  for (const row of rows) {
    if (row.tab !== "assets") continue;
    const amount = Number((row.cells.value ?? "").replace(/[$,\s]/g, ""));
    if (!row.cells.value || !Number.isFinite(amount)) continue;
    if (row.cells.ownership === "Owned") totals.owned += amount;
    else totals.promised += amount;
  }
  return totals;
}
