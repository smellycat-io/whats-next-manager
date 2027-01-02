import { monthDay } from "./date-picker";

/**
 * The words people see for the app's ideas, in one place for web, phone,
 * notifications and the manager (decided January 1, 2027). Only the words
 * on screen: names in the code, saved data, the API and web addresses stay
 * as they are (an epic is still `epic` there). Sprint, Sprint goal, Plan
 * this sprint, Open questions and Backlog keep their names.
 *
 * One set today, the plain words. The Agile words join later as a second
 * set of the same shape, with a choice of which to show.
 */
export interface Words {
  /** In a sentence: "mini-project". */
  epic: string;
  epics: string;
  /** With its article: "a mini-project". */
  anEpic: string;
  /** A sprint's backlog, as its name: "If we can get to it". */
  sprintBacklog: string;
  /** A quarter's backlog, as its name: "Sometime this quarter", or "Sometime in Q2" for another one. */
  quarterBacklog(quarter: { label: string; current: boolean }): string;
  /** The board of status columns: "WorkBoard". */
  board: string;
  /** What the info beside Sprint says, with the sprint's own dates. */
  sprintExplained(sprint: { start: string; end: string }): string;
}

/** The plain words everyone sees now. */
export const PLAIN_WORDS: Words = {
  epic: "mini-project",
  epics: "mini-projects",
  anEpic: "a mini-project",
  sprintBacklog: "If we can get to it",
  // "Q2 2027" is named "Q2" in a sentence.
  quarterBacklog: ({ label, current }) => (current ? "Sometime this quarter" : `Sometime in ${label.split(" ")[0]}`),
  board: "WorkBoard",
  sprintExplained: ({ start, end }) => `A sprint is two weeks of work your team picks together. This one is ${monthDay(start)} to ${monthDay(end)}.`,
};

/** The words the apps show. */
export const WORDS: Words = PLAIN_WORDS;

/** A word as it starts a heading or button: "Mini-projects". */
export function capitalized(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** A place's name inside a sentence: Moved to "If we can get to it". */
export function quoted(name: string): string {
  return `"${name}"`;
}
