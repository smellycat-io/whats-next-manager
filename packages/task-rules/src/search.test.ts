import { describe, expect, it } from "vitest";
import type { Subtask, Task } from "life-dashboard-shared-types";
import { TaskDirectory } from "./directory";
import { matchSummary, matchesSearch, searchWords } from "./search";

/** Made-up sample tasks in a Household Area and a Harbor project. */
const directory = new TaskDirectory({
  areas: [{ id: "household", name: "Household", kind: "life", defaultPriorityLevelId: "physio", sharedWorkspaceId: null }],
  workspaces: [],
  projects: [
    {
      id: "harbor",
      name: "Harbor Studio site",
      areaIds: [],
      isWorkRole: false,
      marketRateMin: null,
      marketRateMax: null,
      shared: false,
      role: null,
      settings: null,
      workspaceId: null,
      priorityLevelId: null,
    },
  ],
  levels: [{ id: "physio", name: "Physiological", order: 0 }],
});

const task = (fields: Partial<Task>) => ({ id: "t", name: "", description: null, subtasks: [], projectId: null, areaIds: [], ...fields }) as Task;

describe("searching tasks", () => {
  const deck = task({ name: "Draft the pitch deck", description: "Ten slides for the board", projectId: "harbor", subtasks: [{ name: "Find photos" } as Subtask] });
  const dogs = task({ name: "Walk the dogs", areaIds: ["household"] });

  it("finds every word anywhere, in any order and case", () => {
    expect(matchesSearch(deck, "DECK", directory)).toBe(true);
    expect(matchesSearch(deck, "board slides", directory)).toBe(true);
    expect(matchesSearch(deck, "photos", directory)).toBe(true);
    expect(matchesSearch(deck, "harbor deck", directory)).toBe(true);
    expect(matchesSearch(dogs, "household", directory)).toBe(true);
    expect(matchesSearch(deck, "deck dogs", directory)).toBe(false);
  });

  it("matches everything when blank", () => {
    expect(matchesSearch(dogs, "   ", directory)).toBe(true);
    expect(searchWords("  Pitch   deck ")).toEqual(["pitch", "deck"]);
  });
});

describe("matchSummary", () => {
  it("counts the matches, or says none matched the search", () => {
    expect(matchSummary(3, "deck")).toBe("3 tasks match");
    expect(matchSummary(1, "deck")).toBe("1 task matches");
    expect(matchSummary(0, " deck ")).toBe("No tasks match “deck”");
  });
});
