import { describe, expect, it } from "vitest";
import { PLAIN_WORDS, WORDS, capitalized, quoted } from "./words";

describe("the words people see", () => {
  it("uses the plain words", () => {
    expect(WORDS).toBe(PLAIN_WORDS);
    expect(WORDS.epic).toBe("mini-project");
    expect(WORDS.epics).toBe("mini-projects");
    expect(WORDS.anEpic).toBe("a mini-project");
    expect(WORDS.sprintBacklog).toBe("If we can get to it");
    expect(WORDS.board).toBe("WorkBoard");
  });

  it("names this quarter's backlog plainly, and another quarter by its name", () => {
    expect(WORDS.quarterBacklog({ label: "Q1 2027", current: true })).toBe("Sometime this quarter");
    expect(WORDS.quarterBacklog({ label: "Q2 2027", current: false })).toBe("Sometime in Q2");
  });

  it("explains a sprint with its own dates", () => {
    expect(WORDS.sprintExplained({ start: "2026-12-28", end: "2027-01-10" })).toBe(
      "A sprint is two weeks of work your team picks together. This one is December 28 to January 10.",
    );
  });

  it("starts a sentence with a capital and quotes a place's name", () => {
    expect(capitalized(WORDS.anEpic)).toBe("A mini-project");
    expect(quoted(WORDS.sprintBacklog)).toBe('"If we can get to it"');
  });
});
