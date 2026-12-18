import { localToday, type DashboardTracker } from "life-dashboard-task-rules";
import type { TasksState } from "../tasks/useTasks";
import { QuestionsView } from "./OpenQuestions";
import { type CardsOf, useSpaceQuestions } from "./useSpaceQuestions";

interface QuestionsPageProps {
  of: CardsOf;
  tasksState: TasksState;
  /** The space's name, for "Copy all as one message". */
  spaceName: string;
  onOpenTracker: (space: DashboardTracker["space"]) => void;
}

/** A space's Questions view: every open question it has, answered in place. */
export function QuestionsPage({ of, tasksState, spaceName, onOpenTracker }: QuestionsPageProps) {
  const { directory, updateTask, removeTask } = tasksState;
  const { groups, answerTracker, error } = useSpaceQuestions(of, tasksState);
  return (
    <>
      {error && <p className="status error">{error}</p>}
      <QuestionsView
        groups={groups}
        directory={directory}
        today={localToday()}
        spaceName={spaceName}
        onUpdateTask={(taskId, fields) => void updateTask(taskId, fields)}
        onRemoveTask={(taskId) => void removeTask(taskId)}
        onAnswerTracker={answerTracker}
        onOpenTracker={onOpenTracker}
      />
    </>
  );
}
