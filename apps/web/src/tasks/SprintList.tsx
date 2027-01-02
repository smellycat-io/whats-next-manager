import { type ReactNode, useState } from "react";
import type { Task, TaskInput } from "life-dashboard-shared-types";
import { type SprintSection, answerQuestion, placeKey, questionReason, rangeLabel, rolledOverLabel, sprintCounts, statusChange, waitingLookup, withoutUnsorted, WORDS } from "life-dashboard-task-rules";
import { useDragReorder } from "../layout/useDragReorder";
import { MoveMenu } from "./MoveMenu";
import { SprintGoalLine } from "../sprints/SprintGoalLine";
import { SprintInfo } from "../sprints/SprintInfo";
import { DoneSection } from "./DoneSection";
import { TASK_ID_DRAG_TYPE, type TaskCardProps } from "./TaskCard";
import { TaskGroup, type TaskRowsProps } from "./TaskList";
import type { SprintPlaces } from "life-dashboard-app-hooks";

export interface SprintListProps extends TaskRowsProps {
  places: SprintPlaces;
  /** Every task, for what each row waits on. */
  allTasks: Task[];
  /** Whether a search is narrowing it: the sections with a match open. */
  searching: boolean;
  /** Whether the person can edit the Project's tasks: move them, answer open questions, set goals. */
  canEdit: boolean;
  onUpdate: (taskId: string, fields: TaskInput) => void;
  /** Opens planning for a sprint the team can plan (SPRINT-PLANNING.md, Starting). */
  onPlan: (startDate: string) => void;
}

/** What a List section needs: whether it's open, where its rows drag, and what each row shows. */
function useSections({ places, allTasks, searching, canEdit }: SprintListProps) {
  // Sections opened or closed by hand; the rest are as they start.
  const [toggled, setToggled] = useState<ReadonlySet<string>>(new Set());
  // A drop in its own section reorders it; in another, moves it there (LIST.md, Moving a task).
  const drag = useDragReorder({ type: TASK_ID_DRAG_TYPE, disabled: !canEdit, onDrop: (taskId, target, zone) => places.move(taskId, zone, target) });
  const collapse = (key: string, tasks: Task[], startsOpen = true) => ({
    open: searching ? tasks.length > 0 : toggled.has(key) !== startsOpen,
    onToggle: () =>
      setToggled((now) => {
        const next = new Set(now);
        if (!next.delete(key)) next.add(key);
        return next;
      }),
  });
  return {
    waitingOn: waitingLookup(allTasks),
    collapse,
    /** A section that is a place: it collapses, and its rows drag in and out of it. */
    place: (key: string, tasks: Task[], startsOpen = true) => ({ collapse: collapse(key, tasks, startsOpen), drag: canEdit ? { hook: drag, zone: key } : undefined }),
    /** On a row: where it rolled over from, in amber; its status in This sprint; and Move. */
    rowExtras: (task: Task, current: boolean): Pick<TaskCardProps, "note" | "actions"> => {
      const rolled = rolledOverLabel(task);
      return {
        note: rolled ? { tone: "amber", label: rolled } : null,
        actions: (
          <>
            {current && <span className="badge status-badge">{task.status}</span>}
            {canEdit && <MoveMenu task={task} places={places} />}
          </>
        ),
      };
    },
  };
}

/** The props every row shares, without the List's own. */
function rowsOf({ places: _places, allTasks: _all, searching: _searching, canEdit: _canEdit, onUpdate: _onUpdate, onPlan: _onPlan, ...rows }: SprintListProps): TaskRowsProps {
  return rows;
}

/**
 * A Workspace Project's List grouped by sprint (LIST.md, When the quarter
 * has no plan): this sprint with its open questions and backlog, the
 * coming sprints, the Backlog, and Done this sprint. Each section
 * collapses; a row drags, or Moves, to any place or spot, in the team's order.
 */
export function SprintList(props: SprintListProps) {
  const { places, canEdit, onUpdate } = props;
  const { shown } = places;
  const rows = rowsOf(props);
  const sections = useSections(props);
  const { waitingOn } = sections;

  // A planned quarter's next sprint starts open, its later ones closed.
  function sprintBox(name: string, section: SprintSection<Task>, current: boolean, startsOpen = true) {
    const { sprint } = section;
    const done = current ? shown.done : [];
    const questions = <OpenQuestions key="questions" {...props} section={section} collapse={sections.collapse} />;
    return (
      <TaskGroup
        key={sprint.start}
        {...rows}
        {...sections.place(placeKey({ kind: "sprint", start: sprint.start }), [...section.tasks, ...section.questions, ...section.backlog], startsOpen)}
        className="sprint-box"
        name={name}
        tasks={section.tasks}
        waitingOn={waitingOn}
        count={
          <>
            {current && <SprintInfo sprint={sprint} />}
            <span className="count">{sprintCounts(section.tasks.length, done.length)}</span>
          </>
        }
        rowExtras={(task) => sections.rowExtras(task, current)}
        intro={
          <>
            {canEdit && places.plannable.includes(sprint.start) && (
              <button type="button" className="primary plan-sprint" onClick={() => props.onPlan(sprint.start)}>
                Plan this sprint
              </button>
            )}
            <p className="hint sprint-box-dates">{rangeLabel(sprint.start, sprint.end)}</p>
            <SprintGoalLine goal={places.goalOf(sprint.start)} onSave={canEdit ? (goal) => places.saveGoal(sprint.start, goal) : undefined} />
            {!section.planned && questions}
            {section.tasks.length === 0 && <p className="hint">Nothing in this sprint yet.</p>}
          </>
        }
      >
        {section.planned && questions}
        <SprintBacklog {...props} section={section} sections={sections} />
      </TaskGroup>
    );
  }

  return (
    <div className="task-list sprint-list">
      {sprintBox("This sprint", shown.thisSprint, true)}
      {shown.quarter ? (
        <TaskGroup
          {...rows}
          collapse={sections.collapse(`quarter-box:${shown.quarter.start}`, shown.coming.flatMap((section) => section.tasks))}
          className="quarter-box"
          name={`${shown.quarter.label} sprints`}
          tasks={[]}
          waitingOn={waitingOn}
          count={null}
        >
          {shown.coming.map((section, index) => sprintBox(`Sprint ${section.sprint.number}`, section, false, index === 0))}
          {shown.planning && <p className="hint">Planning week, {rangeLabel(shown.planning.start, shown.planning.end)}</p>}
          {shown.quarterBacklog && (
            <TaskGroup
              {...rows}
              {...sections.place(placeKey({ kind: "quarter", start: shown.quarter.start }), shown.quarterBacklog)}
              name={WORDS.quarterBacklog(shown.quarter)}
              tasks={shown.quarterBacklog}
              waitingOn={waitingOn}
              rowExtras={(task) => sections.rowExtras(task, false)}
            />
          )}
        </TaskGroup>
      ) : (
        shown.coming.map((section) => sprintBox("Next sprint", section, false))
      )}
      <TaskGroup {...rows} {...sections.place("backlog", shown.backlog)} name="Backlog" tasks={shown.backlog} waitingOn={waitingOn} rowExtras={(task) => sections.rowExtras(task, false)} />
      <DoneSection {...rows} name="Done this sprint" tasks={shown.done} onReopen={canEdit ? (taskId) => onUpdate(taskId, statusChange("To Do")) : undefined} />
      <p className="hint">Priority runs P1 (most important) to P10.{canEdit && " Drag a row, or use its Move, to put it somewhere else on the List or change the team's order; everyone sees it."}</p>
    </div>
  );
}

/** Under Kanban's columns: this sprint's open questions and backlog, the List's own sections (LIST.md, Kanban). */
export function SprintFooter(props: SprintListProps) {
  const sections = useSections(props);
  // Unsorted tasks are in the Unsorted column above, so they aren't repeated here.
  const section = withoutUnsorted(props.places.shown.thisSprint);
  return (
    <div className="task-list sprint-footer">
      <OpenQuestions {...props} section={section} collapse={sections.collapse} />
      <SprintBacklog {...props} section={section} sections={sections} />
    </div>
  );
}

type Sections = ReturnType<typeof useSections>;

/** A sprint's backlog, inside it under its tasks; hidden when empty. */
function SprintBacklog(props: SprintListProps & { section: SprintSection<Task>; sections: Sections }) {
  const { section, sections } = props;
  if (section.backlog.length === 0) return null;
  return (
    <TaskGroup
      {...rowsOf(props)}
      {...sections.place(placeKey({ kind: "sprint-backlog", start: section.sprint.start }), section.backlog)}
      className="sprint-backlog"
      name={WORDS.sprintBacklog}
      tasks={section.backlog}
      waitingOn={sections.waitingOn}
      rowExtras={(task) => sections.rowExtras(task, false)}
    />
  );
}

/**
 * A sprint's open questions (LIST.md): each says why it's there, and goes
 * into the sprint or its backlog in one click, with Undo. Hidden when
 * empty, and not a place to drop a task.
 */
function OpenQuestions(props: SprintListProps & { section: SprintSection<Task>; collapse: Sections["collapse"] }): ReactNode {
  const { section, canEdit, onUpdate } = props;
  if (section.questions.length === 0) return null;
  const answer = (task: Task, into: "sprint" | "sprint-backlog") => {
    const fields = answerQuestion(task, into);
    if (fields) onUpdate(task.id, fields);
  };
  return (
    <TaskGroup
      {...rowsOf(props)}
      className="open-questions"
      name="Open questions"
      tasks={section.questions}
      waitingOn={waitingLookup(props.allTasks)}
      collapse={props.collapse(placeKey({ kind: "questions", start: section.sprint.start }), section.questions)}
      rowExtras={(task) => ({
        note: { tone: "question", label: questionReason(task) },
        actions: canEdit && (
          <span className="question-answers">
            <button type="button" className="question-button" onClick={() => answer(task, "sprint")}>
              Add to the sprint
            </button>
            <button type="button" className="question-button quiet" onClick={() => answer(task, "sprint-backlog")}>
              {WORDS.sprintBacklog}
            </button>
          </span>
        ),
      })}
    />
  );
}
