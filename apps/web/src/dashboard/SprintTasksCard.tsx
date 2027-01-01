import { useState } from "react";
import type { Task } from "life-dashboard-shared-types";
import { type TaskDirectory, dayLabel, localToday, sprintTaskList } from "life-dashboard-task-rules";
import { Heading } from "../layout/Heading";
import { DashTaskRow, NextCard } from "./DashTask";
import { Switcher } from "./Switcher";

interface SprintTasksCardProps {
  /** The sprint's tasks that are yours, and all of them, each in the page's order. */
  yours: Task[];
  all: Task[];
  allTasks: Task[];
  directory: TaskDirectory;
  currentUserId: string | null;
  /** On a Workspace each row names its Project. */
  showProject: boolean;
  onOpenTask: (taskId: string) => void;
  onComplete: (taskId: string) => void;
  onOpenList: () => void;
}

/**
 * Tasks this sprint (BUDGETS.md, Sprint dashboards): only tasks in the
 * Workspace's sprint, Your tasks then All tasks. Your tasks starts with
 * Next, the first not waiting on anything. Up to five rows, then the List.
 * A task can be marked done here, with Undo, by someone who can edit it.
 */
export function SprintTasksCard({ yours, all, allTasks, directory, currentUserId, showProject, onOpenTask, onComplete, onOpenList }: SprintTasksCardProps) {
  const [index, setIndex] = useState(0);
  const today = localToday();
  const lists = [
    { key: "yours", label: "Your tasks", tasks: yours },
    { key: "all", label: "All tasks", tasks: all },
  ];
  const { next, rows, total } = sprintTaskList(lists[index].tasks, index === 0, allTasks, today);
  const shown = rows.length + (next ? 1 : 0);
  const due = (task: Task) => (task.deadline ? dayLabel(task.deadline, today) : "No deadline");
  const meta = (task: Task) => {
    // Your own tasks don't name you as their Lead.
    const lead = task.assignedToUserId && task.assignedToUserId !== currentUserId ? directory.assigneeName(task) : null;
    return [showProject ? directory.projectName(task) : null, lead ? `Lead: ${lead}` : null].filter(Boolean).join(" · ");
  };

  return (
    <section className="dash-card sprint" aria-labelledby="sprint-tasks-title">
      <header className="dash-card-header">
        <Heading level={2} id="sprint-tasks-title">
          Tasks this sprint
        </Heading>
        <button type="button" className="link-button" onClick={onOpenList}>
          Open the List
        </button>
      </header>
      <Switcher label="Sprint lists" options={lists.map(({ key, label, tasks }) => ({ key, label, count: tasks.length }))} index={index} onChange={setIndex} />
      {next && <NextCard task={next} detail={[due(next), showProject ? directory.projectName(next) : null].filter(Boolean).join(" · ")} onOpenTask={onOpenTask} />}
      {rows.length > 0 && (
        <ul className="dash-rows">
          {rows.map((task) => (
            <DashTaskRow
              key={task.id}
              task={task}
              detail={[meta(task), due(task)].filter(Boolean).join(" · ")}
              overdue={task.deadline !== null && task.deadline.slice(0, 10) < today}
              onOpenTask={onOpenTask}
              onComplete={directory.may(task, "tasks", "edit") ? onComplete : undefined}
            />
          ))}
        </ul>
      )}
      {total === 0 && <p className="hint">{index === 0 ? "Nothing of yours in this sprint." : "Nothing in this sprint yet."}</p>}
      {total > 0 && (
        <button type="button" className="link-button" onClick={onOpenList}>
          {total > shown ? `All ${total} on the List` : "Open the List"}
        </button>
      )}
    </section>
  );
}
