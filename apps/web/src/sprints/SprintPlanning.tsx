import { useState } from "react";
import type { ProjectMember, Task, TaskInput } from "life-dashboard-shared-types";
import { deadlineIntoSprint, takeOutOf, isReviewed, personLabel, pickFrom, questionReason, rangeLabel, reviewedCount, rollOverChoices, rollOverTasks, sectionOf, shortDate, WORDS } from "life-dashboard-task-rules";
import { type SprintPlaces, useEpics } from "life-dashboard-app-hooks";
import { api } from "../api";
import { Heading } from "../layout/Heading";
import { SprintInfo } from "./SprintInfo";
import { ViewSwitch } from "../layout/ViewSwitch";
import { epicHash } from "../tasks/filter";
import { SprintGoalLine } from "./SprintGoalLine";

type Step = "roll-over" | "goal" | "pick" | "finish";
const STEPS: { view: Step; label: string }[] = [
  { view: "roll-over", label: "1. Roll over" },
  { view: "goal", label: "2. Sprint goal" },
  { view: "pick", label: "3. Pick tasks" },
  { view: "finish", label: "4. Finish" },
];

interface SprintPlanningProps {
  places: SprintPlaces;
  startDate: string;
  projectId: string;
  workspaceId: string;
  people: ProjectMember[];
  onUpdate: (taskId: string, fields: TaskInput) => void;
  onOpenTask: (taskId: string) => void;
  onClose: () => void;
}

/**
 * Planning a Project's sprint (SPRINT-PLANNING.md): Roll over, Sprint
 * goal, Pick tasks and Finish, in any order. Every change is saved as it
 * happens, so leaving halfway loses nothing; anything undecided stays where
 * it was.
 */
export function SprintPlanning({ places, startDate, projectId, workspaceId, people, onUpdate, onOpenTask, onClose }: SprintPlanningProps) {
  const [step, setStep] = useState<Step>("roll-over");
  const section = sectionOf(places.shown, startDate);
  if (!section) return null;
  const { sprint } = section;
  const sprintPlace = `sprint:${startDate}`;
  // Into the sprint, a task past its deadline gets the sprint's last day.
  const intoSprint = (task: Task) => {
    const deadline = deadlineIntoSprint(task, sprint);
    places.move(task.id, sprintPlace, null, deadline ? { deadline } : "keep");
  };
  const moveTo = (task: Task, place: string) => (place === sprintPlace ? intoSprint(task) : places.move(task.id, place, null, "keep"));
  const takeOut = (task: Task) => {
    const { place, answer } = takeOutOf(startDate);
    places.move(task.id, place, null, answer);
  };
  const review = (task: Task, fields: TaskInput = {}) => onUpdate(task.id, { ...fields, reviewedFor: startDate });

  return (
    <section className="sprint-planning" aria-labelledby="sprint-planning-title">
      <header className="sprint-planning-header">
        <Heading level={2} id="sprint-planning-title">
          Plan the sprint, {rangeLabel(sprint.start, sprint.end)} <SprintInfo sprint={sprint} />
        </Heading>
        <button type="button" className="link-button" onClick={onClose}>
          Back to the List
        </button>
      </header>
      <p className="hint">Everything is saved as you go. The steps can be done in any order, and anything you don&apos;t decide stays where it is.</p>
      <ViewSwitch views={STEPS} current={step} onChange={setStep} label="Planning steps" />
      {step === "roll-over" && <RollOver places={places} startDate={startDate} onOpenTask={onOpenTask} onMove={moveTo} />}
      {step === "goal" && <GoalStep places={places} startDate={startDate} projectId={projectId} workspaceId={workspaceId} />}
      {step === "pick" && <PickTasks places={places} startDate={startDate} people={people} onOpenTask={onOpenTask} onAdd={(task) => (intoSprint(task), review(task))} onTakeOut={(task) => (takeOut(task), review(task))} onReview={review} onUnreview={(task) => onUpdate(task.id, { reviewedFor: null })} />}
      {step === "finish" && <Finish places={places} startDate={startDate} onClose={onClose} />}
    </section>
  );
}

/** A task's name, to open it. */
function TaskName({ task, onOpenTask }: { task: Task; onOpenTask: (taskId: string) => void }) {
  return (
    <button type="button" className="link-button planning-task-name" onClick={() => onOpenTask(task.id)}>
      {task.name}
    </button>
  );
}

/** Step 1: each task that rolled over goes in the sprint, its backlog or the Backlog. Planning early, this sprint's open tasks, for information. */
function RollOver({ places, startDate, onOpenTask, onMove }: { places: SprintPlaces; startDate: string; onOpenTask: (taskId: string) => void; onMove: (task: Task, place: string) => void }) {
  const { tasks, forInformation } = rollOverTasks(places.shown, startDate);
  const choices = rollOverChoices(places.shown, startDate);
  const sprint = sectionOf(places.shown, startDate)!.sprint;
  if (forInformation) {
    return (
      <div className="planning-step">
        <p className="hint">Still open in this sprint. Whatever is unfinished when it ends goes into the next sprint&apos;s open questions.</p>
        {tasks.length === 0 ? <p className="hint">Nothing is open in this sprint.</p> : <ul className="planning-list">{tasks.map((task) => <li key={task.id}><TaskName task={task} onOpenTask={onOpenTask} /></li>)}</ul>}
      </div>
    );
  }
  return (
    <div className="planning-step">
      {tasks.length === 0 && <p className="hint">Nothing rolled over into this sprint.</p>}
      <ul className="planning-list">
        {tasks.map((task) => {
          const newDeadline = deadlineIntoSprint(task, sprint);
          return (
            <li key={task.id} className="planning-row">
              <span>
                <TaskName task={task} onOpenTask={onOpenTask} />
                <span className="hint">{questionReason(task)}</span>
              </span>
              <span className="planning-actions">
                {choices
                  .filter((choice) => choice.place !== task.place)
                  .map((choice, index) => (
                    <button key={choice.place} type="button" className={index === 0 ? "question-button" : "question-button quiet"} onClick={() => onMove(task, choice.place)}>
                      {choice.label}
                      {index === 0 && newDeadline ? `, due ${shortDate(newDeadline)}` : ""}
                    </button>
                  ))}
              </span>
            </li>
          );
        })}
      </ul>
      {tasks.some((task) => deadlineIntoSprint(task, sprint)) && <p className="hint">A task past its deadline gets the sprint&apos;s last day as it goes in, and the people on it hear.</p>}
    </div>
  );
}

/** Step 2: the sprint goal, beside the Project's open epics. Quarterly goals arrive with quarterly planning. */
function GoalStep({ places, startDate, projectId, workspaceId }: { places: SprintPlaces; startDate: string; projectId: string; workspaceId: string }) {
  const { epics } = useEpics(api, workspaceId);
  const open = (epics ?? []).filter((epic) => epic.projectId === projectId && epic.status === "Open");
  return (
    <div className="planning-step">
      <SprintGoalLine goal={places.goalOf(startDate)} onSave={(goal) => places.saveGoal(startDate, goal)} />
      <Heading level={3}>The Project&apos;s {WORDS.epics}</Heading>
      {open.length === 0 ? (
        <p className="hint">No open {WORDS.epics}.</p>
      ) : (
        <ul className="planning-list">
          {open.map((epic) => (
            <li key={epic.id}>
              <a href={epicHash(workspaceId, epic.id)}>{epic.name}</a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

interface PickProps {
  places: SprintPlaces;
  startDate: string;
  people: ProjectMember[];
  onOpenTask: (taskId: string) => void;
  onAdd: (task: Task) => void;
  /** Out of the sprint into its backlog, deadline kept (SPRINT-PLANNING.md, Pick tasks). */
  onTakeOut: (task: Task) => void;
  onReview: (task: Task, fields?: TaskInput) => void;
  onUnreview: (task: Task) => void;
}

/** Step 3: the sprint's tasks, then its backlog and the Backlog, each with its Lead and the Reviewed mark. */
function PickTasks(props: PickProps) {
  const { places, startDate } = props;
  const section = sectionOf(places.shown, startDate)!;
  const { sprintBacklog, later, laterLabel } = pickFrom(places.shown, startDate);
  const all = [...section.tasks, ...sprintBacklog, ...later];
  return (
    <div className="planning-step">
      <p className="hint">{reviewedCount(all, startDate)}. Changing a task marks it reviewed; the marks start over each sprint.</p>
      <PickGroup {...props} name="In the sprint" tasks={section.tasks} inSprint />
      <PickGroup {...props} name={WORDS.sprintBacklog} tasks={sprintBacklog} inSprint={false} />
      <PickGroup {...props} name={laterLabel} tasks={later} inSprint={false} />
    </div>
  );
}

function PickGroup({ name, tasks, inSprint, startDate, people, onOpenTask, onAdd, onTakeOut, onReview, onUnreview }: PickProps & { name: string; tasks: Task[]; inSprint: boolean }) {
  return (
    <>
      <Heading level={3}>{name}</Heading>
      {tasks.length === 0 && <p className="hint">Nothing here.</p>}
      <ul className="planning-list">
        {tasks.map((task) => (
          <li key={task.id} className="planning-row">
            <TaskName task={task} onOpenTask={onOpenTask} />
            <span className="planning-actions">
              <select aria-label={`Lead for ${task.name}`} value={task.assignedToUserId ?? ""} onChange={(event) => onReview(task, { assignedToUserId: event.target.value || null })}>
                <option value="">No one yet</option>
                {people.map((person) => (
                  <option key={person.userId} value={person.userId}>
                    {personLabel(person)}
                  </option>
                ))}
              </select>
              <label className="planning-reviewed">
                <input type="checkbox" checked={isReviewed(task, startDate)} onChange={(event) => (event.target.checked ? onReview(task) : onUnreview(task))} />
                Reviewed
              </label>
              <button type="button" className="question-button" onClick={() => (inSprint ? onTakeOut : onAdd)(task)}>
                {inSprint ? "Take out" : "Add to the sprint"}
              </button>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Step 4: the team approves, and finishing tells them. Open questions may be left; they move to the bottom. */
function Finish({ places, startDate, onClose }: { places: SprintPlaces; startDate: string; onClose: () => void }) {
  const [approved, setApproved] = useState(false);
  const [asked, setAsked] = useState(false);
  const section = sectionOf(places.shown, startDate)!;
  async function finish() {
    if (!approved) return setAsked(true);
    if (await places.finishPlanning(startDate)) onClose();
  }
  return (
    <div className="planning-step">
      <p>
        {section.tasks.length} task{section.tasks.length === 1 ? "" : "s"} in the sprint
        {section.questions.length > 0 && `, ${section.questions.length} open question${section.questions.length === 1 ? "" : "s"} left; they move to the bottom`}.
      </p>
      <label className="planning-reviewed">
        <input type="checkbox" checked={approved} onChange={(event) => setApproved(event.target.checked)} />
        Team approved
      </label>
      {asked && !approved && <p className="status error">Check Team approved to finish planning.</p>}
      <button type="button" className="primary" onClick={() => void finish()}>
        Finish planning
      </button>
      <p className="hint">Finishing tells everyone on the Project the sprint is planned.</p>
    </div>
  );
}
