import { useMemo, useState } from "react";
import type { DriveSpace } from "life-dashboard-api-client";
import {
  type DashboardScope,
  type DashboardTracker,
  localToday,
  type OpenQuestion,
  programsOf,
  type QuestionGroup,
  questionGroups,
  tasksInScope,
  trackerOf,
  trackerSpaces,
  withAnswer,
} from "life-dashboard-task-rules";
import type { Task } from "life-dashboard-shared-types";
import { api } from "../api";
import { messageOf } from "../errors";
import { usePreview } from "../previews/Previews";
import type { TasksState } from "../tasks/useTasks";
import { useTrackers } from "./useTrackers";

/** A space with the full dashboard and a Questions view: Home, an Area, a Workspace or a Project. */
export type CardsOf = { kind: "home" } | { kind: "area" | "workspace" | "project"; id: string };

export interface SpaceQuestions {
  scope: DashboardScope;
  /** The scope's tasks. */
  tasks: Task[];
  trackers: DashboardTracker[];
  groups: QuestionGroup[];
  /** Saves a typed answer on the tracker row the question is on; false when it couldn't. */
  answerTracker: (space: DriveSpace, question: OpenQuestion, answer: string) => Promise<boolean>;
  error: string | null;
  /** Reads the trackers again, after a change made elsewhere. */
  reloadTrackers: () => Promise<void>;
}

/**
 * What a space's dashboard and Questions view both read: its tasks, its
 * trackers, and its open questions (BUDGETS.md, Dashboards). Cost
 * questions only while budgets are on (the budget preview).
 */
export function useSpaceQuestions(of: CardsOf, tasksState: TasksState): SpaceQuestions {
  const { allTasks, directory } = tasksState;
  const [error, setError] = useState<string | null>(null);
  const budgetOn = usePreview("budget");
  const ofId = of.kind === "home" ? "" : of.id;

  const spaces = useMemo(() => trackerSpaces(of, directory), [of.kind, ofId, directory]);
  const { trackers, reload } = useTrackers(spaces);
  const programs = useMemo(() => programsOf(trackerOf(trackers, of.kind === "project" ? of.id : undefined)), [trackers, of.kind, ofId]);
  const scope: DashboardScope = of.kind === "project" ? { kind: "project", id: of.id, programs } : of.kind === "home" ? of : { kind: of.kind, id: of.id };
  const tasks = tasksInScope(allTasks, scope, directory);

  async function answerTracker(where: DriveSpace, question: OpenQuestion, answer: string): Promise<boolean> {
    const row = trackers.find((tracker) => tracker.space.kind === where.kind && tracker.space.id === where.id)?.rows.find((each) => each.id === question.rowId);
    try {
      // The row's one place for the client's answers; the manager folds them in (TRACKER.md).
      await api.updateTrackerRow(where, question.rowId, { clientAnswer: withAnswer(row, question, answer) });
      await reload();
      setError(null);
      return true;
    } catch (answerError) {
      setError(`Couldn't save the answer: ${messageOf(answerError)}`);
      return false;
    }
  }

  return { scope, tasks, trackers, groups: questionGroups(scope, tasks, trackers, localToday(), { costs: budgetOn }), answerTracker, error, reloadTrackers: reload };
}
