import { useState, type FormEvent, type ReactNode } from "react";
import type { DeadlineInput, Task } from "life-dashboard-shared-types";
import {
  byDate,
  countdown,
  dateBlock,
  deadlineSpaces,
  doneCount,
  linkableTasks,
  linkedTasks,
  linksLine,
  linkWarning,
  localToday,
  mayEditDeadlines,
  statusChange,
  suggestedTasks,
  waitingLookup,
  weekdayDate,
  whenDue,
  type DeadlineSpace,
  type TaskDirectory,
} from "life-dashboard-task-rules";
import { type ShownDeadline, useDeadlines } from "life-dashboard-app-hooks";
import { api } from "../api";
import { Heading } from "../layout/Heading";
import { ConfirmButton } from "../projects/ConfirmButton";
import { TaskCard } from "../tasks/TaskCard";
import type { TasksState } from "../tasks/useTasks";
import { FromTracker } from "./FromTracker";

interface DeadlinesPageProps {
  /** The Workspace, Project or Area whose page this is. */
  page: { kind: DeadlineSpace["kind"]; id: string };
  tasksState: TasksState;
  onOpenTask: (taskId: string) => void;
}

/**
 * A space's Deadlines tab (DEADLINES.md; wireframes p17): its deadlines,
 * and on a Workspace or Area those of the spaces under it, as cards soonest
 * first, each with its linked tasks; New deadline beside them.
 */
export function DeadlinesPage({ page, tasksState, onOpenTask }: DeadlinesPageProps) {
  const { allTasks, directory, updateTask } = tasksState;
  const spaces = deadlineSpaces(page, directory);
  const state = useDeadlines(api, spaces);
  const today = localToday();
  const own = spaces[0];
  const canAdd = own !== undefined && mayEditDeadlines(own, directory);
  // A Workspace and its shared Projects have a tracker (TRACKER.md), whose dated Programs rows it offers.
  const hasTracker = own?.kind === "workspace" || (own?.kind === "project" && directory.project(own.id)?.shared === true);
  const { upcoming, past } = byDate(state.deadlines ?? [], today);
  const cardProps = { page, tasks: allTasks, directory, today, state, onOpenTask, onUpdateTask: updateTask };

  return (
    <div className="deadlines-page">
      <p className="deadlines-intro">A deadline is a date with a description of what has to be true by then. The manager reads the description and suggests the tasks that match; nothing is linked until you confirm it.</p>
      <div className="deadlines-layout">
        <div className="deadlines-list">
          {state.error && <p className="status error">{state.error}</p>}
          {state.deadlines === null ? (
            <p className="empty">Loading…</p>
          ) : upcoming.length === 0 && past.length === 0 ? (
            <p className="empty">No deadlines yet.{canAdd ? " Add the first one." : ""}</p>
          ) : (
            <>
              {upcoming.map((deadline) => (
                <DeadlineCard key={deadline.id} deadline={deadline} {...cardProps} />
              ))}
              {past.length > 0 && <PastDeadlines count={past.length}>{past.map((deadline) => <DeadlineCard key={deadline.id} deadline={deadline} {...cardProps} />)}</PastDeadlines>}
            </>
          )}
        </div>
        {canAdd && (
          <div className="deadlines-side">
            <aside className="dash-card new-deadline" aria-labelledby="new-deadline-title">
              <Heading level={2} id="new-deadline-title">
                New deadline
              </Heading>
              <DeadlineForm submitLabel="Add deadline" hint="When you save, the manager suggests matching tasks in this space for you to link. Tasks due after the date are flagged." onSave={(fields) => state.add(own, fields)} />
            </aside>
            {hasTracker && state.deadlines && <FromTracker space={own} deadlines={state.deadlines} onAdd={(fields) => state.add(own, fields)} />}
          </div>
        )}
      </div>
    </div>
  );
}

/** Past deadlines, folded away under a "Past (n)" button. */
function PastDeadlines({ count, children }: { count: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="deadlines-past" aria-label="Past deadlines">
      <button type="button" className="link-button" aria-expanded={open} onClick={() => setOpen((shown) => !shown)}>
        {open ? "Hide past deadlines" : `Past deadlines (${count})`}
      </button>
      {open && children}
    </section>
  );
}

interface DeadlineCardProps {
  deadline: ShownDeadline;
  page: DeadlinesPageProps["page"];
  tasks: Task[];
  directory: TaskDirectory;
  today: string;
  state: ReturnType<typeof useDeadlines>;
  onOpenTask: (taskId: string) => void;
  onUpdateTask: TasksState["updateTask"];
}

/** One deadline: its date block, countdown, description, progress and linked tasks, each with Unlink and then Undo. */
function DeadlineCard({ deadline, page, tasks, directory, today, state, onOpenTask, onUpdateTask }: DeadlineCardProps) {
  const [editing, setEditing] = useState(false);
  const [picking, setPicking] = useState(false);
  // Tasks unlinked here, offered back with Undo until the page is left.
  const [unlinked, setUnlinked] = useState<Task[]>([]);
  const canEdit = mayEditDeadlines(deadline.space, directory);
  const linked = linkedTasks(deadline, tasks);
  const suggested = suggestedTasks(deadline, tasks);
  const waitingOn = waitingLookup(tasks, today);
  const { month, day } = dateBlock(deadline.date);
  const elsewhere = deadline.space.kind !== page.kind || deadline.space.id !== page.id;
  const isPast = deadline.date < today;

  async function unlink(task: Task) {
    if (await state.unlink(deadline, task.id)) setUnlinked((shown) => [...shown, task]);
  }

  async function linkAll(each: Task[]) {
    for (const task of each) if (!(await state.link(deadline, task.id))) return;
  }

  async function undo(task: Task) {
    if (await state.link(deadline, task.id)) setUnlinked((shown) => shown.filter((each) => each.id !== task.id));
  }

  return (
    <article className={`dash-card deadline-card${isPast ? " past" : ""}`} aria-labelledby={`deadline-${deadline.id}`}>
      {editing ? (
        <DeadlineForm
          initial={deadline}
          submitLabel="Save"
          onSave={async (fields) => {
            const saved = await state.update(deadline, fields);
            if (saved) setEditing(false);
            return saved;
          }}
          onCancel={() => setEditing(false)}
          onDelete={() => void state.remove(deadline)}
        />
      ) : (
        <header className="deadline-head">
          <span className="date-block" aria-hidden="true">
            <span>{month}</span>
            <strong>{day}</strong>
          </span>
          <div className="deadline-about">
            <Heading level={2} id={`deadline-${deadline.id}`}>
              {deadline.name}
            </Heading>
            <p className="dash-card-sub">
              {weekdayDate(deadline.date)}
              {elsewhere && ` · ${deadline.spaceName}`}
            </p>
            {(deadline.description || canEdit) && (
              <p className="deadline-description">
                {deadline.description}{" "}
                {canEdit && (
                  <button type="button" className="link-button" onClick={() => setEditing(true)}>
                    Edit
                  </button>
                )}
              </p>
            )}
          </div>
          <span className="deadline-countdown">{countdown(deadline.date, today)}</span>
        </header>
      )}
      <div className="meter">
        <div className="meter-label">
          <span>{doneCount(linked)}</span>
          <span>{linksLine(deadline, linked)}</span>
        </div>
        <progress value={linked.filter((task) => task.completed).length} max={Math.max(linked.length, 1)} aria-label={doneCount(linked)} />
      </div>
      {linked.length > 0 && (
        <div className="deadline-tasks">
          {linked.map((task) => (
            <TaskCard
              key={task.id}
              layout="row"
              task={task}
              directory={directory}
              today={today}
              waiting={waitingOn(task)}
              selected={false}
              onSelect={onOpenTask}
              onComplete={(taskId) => void onUpdateTask(taskId, statusChange("Done"))}
              onPriority={(taskId, importance) => void onUpdateTask(taskId, { importance })}
              note={linkWarning(task, deadline)}
              actions={
                canEdit && (
                  <button type="button" className="link-button" onClick={() => void unlink(task)}>
                    Unlink
                  </button>
                )
              }
            />
          ))}
        </div>
      )}
      {unlinked.map((task) => (
        <p key={task.id} className="deadline-unlinked">
          Unlinked “{task.name}”.{" "}
          <button type="button" className="link-button" onClick={() => void undo(task)}>
            Undo
          </button>
        </p>
      ))}
      {canEdit && suggested.length > 0 && (
        <section className="might-fit" aria-label="Suggested by the manager">
          <div className="might-fit-row">
            <Heading level={3}>Suggested by the manager</Heading>
            {suggested.length > 1 && (
              <button type="button" className="link-button" onClick={() => void linkAll(suggested)}>
                Link all {suggested.length}
              </button>
            )}
          </div>
          {suggested.map((task) => (
            <div key={task.id} className="might-fit-row">
              <span>
                {task.name}
                {task.deadline && <span className="muted-text"> · Due {whenDue(task.deadline, today)}</span>}
              </span>
              <button type="button" className="outline-button small" onClick={() => void state.link(deadline, task.id)}>
                Link
              </button>
            </div>
          ))}
        </section>
      )}
      {canEdit &&
        (picking ? (
          <LinkPicker
            choices={linkableTasks(deadline, tasks, directory)}
            onLink={async (taskId) => {
              if (await state.link(deadline, taskId)) setPicking(false);
            }}
            onCancel={() => setPicking(false)}
          />
        ) : (
          <div className="deadline-more">
            <button type="button" className="link-button" onClick={() => setPicking(true)}>
              {linked.length === 0 ? "Link a task" : "Link another task"}
            </button>
            <button type="button" className="link-button" disabled={deadline.matching !== null} onClick={() => void state.recheck(deadline)}>
              Re-check matches
            </button>
          </div>
        ))}
    </article>
  );
}

/** Picks one of the space's tasks to link by hand. */
function LinkPicker({ choices, onLink, onCancel }: { choices: Task[]; onLink: (taskId: string) => Promise<void>; onCancel: () => void }) {
  const [taskId, setTaskId] = useState("");
  const [busy, setBusy] = useState(false);
  if (choices.length === 0) {
    return (
      <p className="deadline-unlinked">
        Every task here is linked already.{" "}
        <button type="button" className="link-button" onClick={onCancel}>
          OK
        </button>
      </p>
    );
  }
  return (
    <form
      className="deadline-picker"
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        await onLink(taskId);
        setBusy(false);
      }}
    >
      <select autoFocus aria-label="Task to link" value={taskId} onChange={(event) => setTaskId(event.target.value)}>
        <option value="">Pick a task…</option>
        {choices.map((task) => (
          <option key={task.id} value={task.id}>
            {task.name}
            {task.completed ? " (done)" : ""}
          </option>
        ))}
      </select>
      <button type="submit" className="outline-button small" disabled={!taskId || busy}>
        Link
      </button>
      <button type="button" className="quiet" onClick={onCancel}>
        Cancel
      </button>
    </form>
  );
}

interface DeadlineFormProps {
  initial?: ShownDeadline;
  submitLabel: string;
  /** Said under the fields. */
  hint?: string;
  onSave: (fields: DeadlineInput) => Promise<boolean>;
  onCancel?: () => void;
  onDelete?: () => void;
}

/** A deadline's name, date and what has to be done by then: New deadline, or a card's Edit. */
function DeadlineForm({ initial, submitLabel, hint, onSave, onCancel, onDelete }: DeadlineFormProps) {
  const [name, setName] = useState(initial?.name ?? "");
  const [date, setDate] = useState(initial?.date ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    const saved = await onSave({ name: name.trim(), date, description: description.trim() || null });
    setBusy(false);
    if (saved && !initial) {
      setName("");
      setDate("");
      setDescription("");
    }
  }

  return (
    <form className="deadline-form" onSubmit={save} aria-label={initial ? `Edit ${initial.name}` : "New deadline"}>
      <label className="field">
        Name
        <input value={name} maxLength={200} onChange={(event) => setName(event.target.value)} />
      </label>
      <label className="field">
        Date
        <input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
      </label>
      <label className="field">
        What has to be done by then
        <textarea rows={3} maxLength={2000} value={description} onChange={(event) => setDescription(event.target.value)} />
      </label>
      {hint && <p className="hint">{hint}</p>}
      <div className="deadline-form-actions">
        <button type="submit" className="primary" disabled={busy || !name.trim() || !date}>
          {submitLabel}
        </button>
        {onCancel && (
          <button type="button" className="quiet" onClick={onCancel}>
            Cancel
          </button>
        )}
        {onDelete && (
          <ConfirmButton confirmLabel="Delete it" onConfirm={onDelete}>
            Delete deadline
          </ConfirmButton>
        )}
      </div>
    </form>
  );
}
