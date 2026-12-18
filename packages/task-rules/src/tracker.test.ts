import { describe, expect, it } from "vitest";
import type { TrackerRow } from "life-dashboard-shared-types";
import { assetTotals, formatCurrency, isAsk, openQuestions, questionParts, questionsMessage } from "./tracker";

const row = (id: string, tab: TrackerRow["tab"], cells: Record<string, string>, ledBy: string | null = null) =>
  ({ id, tab, ledBy, position: 1, cells, clientAnswer: null, taskId: null, updatedAt: "", updatedBy: "" }) as TrackerRow;

const rows = [
  row("dead", "programs", { name: "Grateful Dead big band", questions: "WHAT YEAR ARE THE SHOWS?", fundingNeeded: "$2M–$3M from Alex" }),
  row("kaws", "programs", { name: "KAWS at NYBG", fundingNeeded: "BRIAN: COST?", notes: "Unveiling May 22" }),
  row("utah", "programs", { name: "Utah conference", progressNotes: "PENDING R360" }, "PIN"),
  row("sole", "assets", { name: "Sole East art", value: "180000", ownership: "Promised" }),
  row("cash", "assets", { name: "Grant", value: "$30,000", ownership: "Owned" }),
  row("posters", "assets", { name: "Posters", value: "BRIAN: VALUE?", ownership: "Promised" }),
];

describe("tracker questions", () => {
  it("know an ask by its capitals", () => {
    expect(isAsk("BRIAN: FUNDING NEEDED?")).toBe(true);
    expect(isAsk("$2M–$3M from Alex")).toBe(false);
    expect(isAsk("$5,000")).toBe(false);
  });

  it("gather each row's Q's and the asks in its cells, but not a led-by section's progress notes", () => {
    expect(openQuestions(rows).map((q) => [q.rowId, q.column, q.text])).toEqual([
      ["dead", "Q's to fill in", "WHAT YEAR ARE THE SHOWS?"],
      ["kaws", "Funding needed", "BRIAN: COST?"],
      ["posters", "Value", "BRIAN: VALUE?"],
    ]);
  });

  it("write them as one message, by tab and row", () => {
    expect(questionsMessage("MAF", openQuestions(rows))).toBe(
      [
        "Open questions for MAF (3)",
        "",
        "PROGRAMS",
        "• Grateful Dead big band",
        "   – WHAT YEAR ARE THE SHOWS?",
        "• KAWS at NYBG",
        "   – Funding needed: BRIAN: COST?",
        "",
        "ASSETS",
        "• Posters",
        "   – Value: BRIAN: VALUE?",
      ].join("\n"),
    );
  });
});

describe("question parts", () => {
  it("splits a cell after each question and by line, dropping list markers and keeping capitals", () => {
    expect(questionParts("WHO PAYS THE $1.2M SALE PRICE? WHERE DOES THE CAROUSEL GO AFTER SEPTEMBER 2029?")).toEqual([
      "WHO PAYS THE $1.2M SALE PRICE?",
      "WHERE DOES THE CAROUSEL GO AFTER SEPTEMBER 2029?",
    ]);
    expect(questionParts("- Is it ~$350K per portrait?\n• Who are the other subjects?\n2. Confirm MAF holds the third share.\n\n")).toEqual([
      "Is it ~$350K per portrait?",
      "Who are the other subjects?",
      "Confirm MAF holds the third share.",
    ]);
    expect(questionParts("What year?")).toEqual(["What year?"]);
  });
});

describe("assets", () => {
  it("total owned and promised, skipping values that are still asks", () => {
    expect(assetTotals(rows)).toEqual({ owned: 30000, promised: 180000 });
    expect(formatCurrency("180000")).toBe("$180,000");
    expect(formatCurrency("BRIAN: VALUE?")).toBe("BRIAN: VALUE?");
  });
});
