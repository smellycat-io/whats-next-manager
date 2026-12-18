import { useState } from "react";
import type { DriveSpace } from "life-dashboard-api-client";
import type { TaskInput } from "life-dashboard-shared-types";
import {
  addDays,
  CONFIRM_FILING,
  type DashboardTracker,
  moveTargets,
  moveTo,
  type OpenQuestion,
  type QuestionGroup,
  QUESTIONS_COLUMN,
  questionParts,
  questionsMessage,
  type TaskDirectory,
  type TaskQuestion,
} from "life-dashboard-task-rules";
import { Switcher } from "./Switcher";

/** Questions the dashboard's preview shows before "Answer questions". */
const PREVIEWED = 3;

interface QuestionsViewProps {
  groups: QuestionGroup[];
  directory: TaskDirectory;
  today: string;
  /** The space's name, for "Copy all as one message". */
  spaceName: string;
  onUpdateTask: (taskId: string, fields: TaskInput) => void;
  onRemoveTask: (taskId: string) => void;
  /** Saves a typed answer on the tracker row the question is on. */
  onAnswerTracker: (space: DriveSpace, question: OpenQuestion, answer: string) => Promise<boolean>;
  /** Opens the tracker a group's questions come from. */
  onOpenTracker: (space: DashboardTracker["space"]) => void;
}

/**
 * A dashboard's Open questions card (BUDGETS.md, Dashboards): how many,
 * how many from each source, and the first few, with Answer questions
 * opening the Questions view.
 */
export function QuestionsPreview({ groups, directory, onOpen }: { groups: QuestionGroup[]; directory: TaskDirectory; onOpen: () => void }) {
  const total = groups.reduce((count, group) => count + group.questions.length, 0);
  if (total === 0) return null;
  const first = groups.flatMap((group) => group.questions).slice(0, PREVIEWED);
  return (
    <section className="dash-card open-questions" aria-labelledby="open-questions-title">
      <header className="dash-card-header">
        <div>
          <h2 id="open-questions-title">Open questions</h2>
          <p className="dash-card-sub">{total} to answer</p>
        </div>
        <button type="button" className="link-button" onClick={onOpen}>
          Open Questions
        </button>
      </header>
      <ul className="source-chips" aria-label="Where they come from">
        {groups.map((group) => (
          <li key={group.key} className="chip">
            {group.label} <span className="switcher-count">{group.questions.length}</span>
          </li>
        ))}
      </ul>
      <ul className="question-list preview">
        {first.map((each) =>
          each.kind === "task" ? (
            <li key={`${each.question.kind}/${each.question.task.id}`}>
              <p className="question-source">From What’s Next</p>
              <p>{taskQuestionText(each.question, directory)}</p>
            </li>
          ) : (
            <li key={`${each.question.rowId}/${each.question.column}/${each.question.text}`}>
              <p className="question-source">{each.question.rowName}</p>
              <QuestionParts question={each.question} />
            </li>
          ),
        )}
      </ul>
      <button type="button" className="outline-button" onClick={onOpen}>
        Answer questions
      </button>
    </section>
  );
}

/**
 * The Questions view: every open question, one source at a time, with a
 * By program filter for a tracker's questions, answered in place.
 */
export function QuestionsView({ groups, directory, today, spaceName, onUpdateTask, onRemoveTask, onAnswerTracker, onOpenTracker }: QuestionsViewProps) {
  const [index, setIndex] = useState(0);
  const [row, setRow] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const total = groups.reduce((count, group) => count + group.questions.length, 0);
  if (total === 0) return <p className="empty">No open questions. When What’s Next or a tracker has one, it shows here.</p>;
  const group = groups[Math.min(index, groups.length - 1)];
  const tracker = group.questions.flatMap((each) => (each.kind === "tracker" ? [each] : []));
  const byRow = rowCounts(tracker.map((each) => each.question));
  const shown = row === null ? group.questions : group.questions.filter((each) => each.kind === "tracker" && each.question.rowName === row);

  async function copyAll() {
    await navigator.clipboard.writeText(questionsMessage(spaceName, tracker.map((each) => each.question)));
    setCopied(true);
  }

  return (
    <div className="questions-view">
      <section className="dash-card open-questions" aria-labelledby="questions-title">
        <header className="dash-card-header">
          <div>
            <h2 id="questions-title">Open questions</h2>
            <p className="dash-card-sub">{total} to answer</p>
          </div>
        </header>
        <Switcher
          label="Question sources"
          options={groups.map(({ key, label, questions: each }) => ({ key, label, count: each.length }))}
          index={groups.indexOf(group)}
          onChange={(at) => {
            setIndex(at);
            setRow(null);
            setCopied(false);
          }}
        />
        <ul className="question-list">
          {shown.map((each) =>
            each.kind === "task" ? (
              <TaskQuestionRow key={`${each.question.kind}/${each.question.task.id}`} question={each.question} directory={directory} today={today} onUpdateTask={onUpdateTask} onRemoveTask={onRemoveTask} />
            ) : (
              <TrackerQuestionRow key={`${each.question.rowId}/${each.question.column}/${each.question.text}`} space={each.space} question={each.question} onAnswer={onAnswerTracker} />
            ),
          )}
        </ul>
        {tracker.length > 0 && (
          <footer className="question-links">
            <button type="button" className="link-button" onClick={() => onOpenTracker(tracker[0].space)}>
              See all {tracker.length} in the Tracker
            </button>
            <button type="button" className="link-button" onClick={() => void copyAll()}>
              {copied ? "Copied" : "Copy all as one message"}
            </button>
          </footer>
        )}
      </section>
      {byRow.length > 1 && (
        <nav className="dash-card by-program" aria-label="By program">
          <h2>By program</h2>
          <ul>
            <li>
              <button type="button" aria-pressed={row === null} onClick={() => setRow(null)}>
                <strong>All programs</strong> <span>{tracker.length}</span>
              </button>
            </li>
            {byRow.map(([name, count]) => (
              <li key={name}>
                <button type="button" aria-pressed={row === name} onClick={() => setRow(name)}>
                  {name} <span>{count}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}

/** Each row's number of questions, most first, then by name. */
function rowCounts(questions: OpenQuestion[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const question of questions) counts.set(question.rowName, (counts.get(question.rowName) ?? 0) + 1);
  return [...counts].sort(([a, countA], [b, countB]) => countB - countA || a.localeCompare(b));
}

/** What What's Next asks about a task, as one sentence. */
function taskQuestionText(question: TaskQuestion, directory: TaskDirectory): string {
  const { task } = question;
  switch (question.kind) {
    case "filing":
      return `I filed “${task.name}” under ${directory.filedUnder(task) || "nothing yet"}. Is that right?`;
    case "unfiled":
      return `“${task.name}” has no project. Where does it go?`;
    case "cost":
      return `How much will “${task.name}” cost?`;
    case "overdue":
      return `“${task.name}” is overdue. What should happen to it?`;
    case "stale":
      return `Nobody has touched “${task.name}” in three weeks. Is it still happening?`;
  }
}

/** A tracker question's parts, each its own bullet, with its column when it isn't the row's Q's. */
function QuestionParts({ question }: { question: OpenQuestion }) {
  return (
    <>
      {question.column !== QUESTIONS_COLUMN && <p className="hint">{question.column}</p>}
      <ul className="question-parts">
        {questionParts(question.text).map((part) => (
          <li key={part}>{part}</li>
        ))}
      </ul>
    </>
  );
}

function TaskQuestionRow({ question, directory, today, onUpdateTask, onRemoveTask }: { question: TaskQuestion } & Pick<QuestionsViewProps, "directory" | "today" | "onUpdateTask" | "onRemoveTask">) {
  const { task } = question;
  const shared = directory.sharedProjectOf(task);
  const moveChoice = (label: string) => (
    <select
      aria-label={`${label} "${task.name}"`}
      value=""
      onChange={(event) => {
        const [kind, id] = event.target.value.split(":") as ["project" | "area", string];
        if (id) onUpdateTask(task.id, moveTo({ kind, id }));
      }}
    >
      <option value="">{label}…</option>
      {moveTargets(directory).map((target) => (
        <option key={`${target.kind}:${target.id}`} value={`${target.kind}:${target.id}`}>
          {target.name}
        </option>
      ))}
    </select>
  );

  if (question.kind === "filing") {
    return (
      <li>
        <p>{taskQuestionText(question, directory)}</p>
        <div className="question-actions">
          <button type="button" onClick={() => onUpdateTask(task.id, CONFIRM_FILING)}>
            Right
          </button>
          {moveChoice("Move it")}
        </div>
      </li>
    );
  }
  if (question.kind === "unfiled") {
    return (
      <li>
        <p>{taskQuestionText(question, directory)}</p>
        <div className="question-actions">{moveChoice("File it")}</div>
      </li>
    );
  }
  if (question.kind === "cost") {
    return (
      <li>
        <p>{taskQuestionText(question, directory)}</p>
        <CostAnswer taskName={task.name} onSave={(estimatedCost) => onUpdateTask(task.id, { estimatedCost, costUnknown: false })} />
      </li>
    );
  }
  if (question.kind === "overdue") {
    const members = shared ? directory.membersOf(shared.id).filter((member) => member.role !== "none" && member.userId !== task.assignedToUserId) : [];
    return (
      <li>
        <p>{taskQuestionText(question, directory)}</p>
        <div className="question-actions">
          {members.length > 0 && (
            <select aria-label={`Give "${task.name}" to`} value="" onChange={(event) => event.target.value && onUpdateTask(task.id, { assignedToUserId: event.target.value })}>
              <option value="">Give it to…</option>
              {members.map((member) => (
                <option key={member.userId} value={member.userId}>
                  {member.displayName ?? member.email ?? "Someone"}
                </option>
              ))}
            </select>
          )}
          <button type="button" onClick={() => onUpdateTask(task.id, { deadline: addDays(today, 1) })}>
            Move it to tomorrow
          </button>
        </div>
      </li>
    );
  }
  return (
    <li>
      <p>{taskQuestionText(question, directory)}</p>
      <div className="question-actions">
        <button type="button" onClick={() => onUpdateTask(task.id, {})}>
          Keep it
        </button>
        <button type="button" className="quiet" onClick={() => onRemoveTask(task.id)}>
          Remove it
        </button>
      </div>
    </li>
  );
}

/** An estimate for a task whose cost was unknown; saving it answers the question. */
export function CostAnswer({ taskName, onSave }: { taskName: string; onSave: (amount: number) => void }) {
  const [text, setText] = useState("");
  const amount = Number(text.replace(/[$,\s]/g, ""));
  const valid = text.trim() !== "" && Number.isFinite(amount) && amount >= 0;
  return (
    <form
      className="question-actions"
      onSubmit={(event) => {
        event.preventDefault();
        if (valid) onSave(amount);
      }}
    >
      <span className="money-field">
        $<input aria-label={`Estimated cost of "${taskName}"`} inputMode="decimal" placeholder="Estimate" value={text} onChange={(event) => setText(event.target.value)} />
      </span>
      <button type="submit" disabled={!valid}>
        Save estimate
      </button>
    </form>
  );
}

/** A tracker question: its row, each part as a bullet, and Answer opening a full-width box. */
function TrackerQuestionRow({ space, question, onAnswer }: { space: DriveSpace; question: OpenQuestion; onAnswer: QuestionsViewProps["onAnswerTracker"] }) {
  const [answering, setAnswering] = useState(false);
  const [answer, setAnswer] = useState("");
  const [saved, setSaved] = useState(false);
  if (saved) return <li className="hint">Saved your answer on “{question.rowName}”.</li>;
  return (
    <li>
      <p className="question-source">{question.rowName}</p>
      <QuestionParts question={question} />
      {!answering ? (
        <button type="button" className="outline-button small" onClick={() => setAnswering(true)}>
          Answer
        </button>
      ) : (
        <form
          className="answer-form"
          onSubmit={async (event) => {
            event.preventDefault();
            if (await onAnswer(space, question, answer.trim())) setSaved(true);
          }}
        >
          <label>
            Your answer
            <textarea rows={4} autoFocus placeholder="Answer each part. It’s saved to the tracker row." value={answer} onChange={(event) => setAnswer(event.target.value)} />
          </label>
          <div className="question-actions">
            <button type="submit" className="primary" disabled={!answer.trim()}>
              Save answer
            </button>
            <button
              type="button"
              className="quiet"
              onClick={() => {
                setAnswering(false);
                setAnswer("");
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </li>
  );
}
