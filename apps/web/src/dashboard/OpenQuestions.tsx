import { useState } from "react";
import type { DriveSpace } from "life-dashboard-api-client";
import type { TaskInput } from "life-dashboard-shared-types";
import { addDays, CONFIRM_FILING, moveTargets, moveTo, type OpenQuestion, type TaskDirectory, type TaskQuestion } from "life-dashboard-task-rules";
import { Switcher } from "./Switcher";

/** Questions shown in a group before "See N more". */
const SHOWN = 3;

export type DashboardQuestion = { kind: "task"; question: TaskQuestion } | { kind: "tracker"; space: DriveSpace; question: OpenQuestion };

export interface QuestionGroup {
  key: string;
  label: string;
  questions: DashboardQuestion[];
}

interface OpenQuestionsProps {
  groups: QuestionGroup[];
  directory: TaskDirectory;
  today: string;
  onUpdateTask: (taskId: string, fields: TaskInput) => void;
  onRemoveTask: (taskId: string) => void;
  /** Saves a typed answer on the tracker row the question is on. */
  onAnswerTracker: (space: DriveSpace, question: OpenQuestion, answer: string) => Promise<boolean>;
}

/**
 * Open questions (BUDGETS.md, Dashboards): What's Next's first, then each
 * Project's, answered right on the card.
 */
export function OpenQuestions({ groups, directory, today, onUpdateTask, onRemoveTask, onAnswerTracker }: OpenQuestionsProps) {
  const [index, setIndex] = useState(0);
  const [all, setAll] = useState(false);
  const shownGroups = groups.filter((group) => group.questions.length > 0);
  const total = shownGroups.reduce((count, group) => count + group.questions.length, 0);
  if (total === 0) return null;
  const group = shownGroups[Math.min(index, shownGroups.length - 1)];
  const questions = all ? group.questions : group.questions.slice(0, SHOWN);

  return (
    <section className="dash-card open-questions" aria-labelledby="open-questions-title">
      <header className="dash-card-header">
        <div>
          <h2 id="open-questions-title">Open questions</h2>
          <p className="dash-card-sub">{total} to answer</p>
        </div>
      </header>
      <Switcher
        label="Question groups"
        options={shownGroups.map(({ key, label, questions: each }) => ({ key, label, count: each.length }))}
        index={shownGroups.indexOf(group)}
        onChange={(at) => {
          setIndex(at);
          setAll(false);
        }}
      />
      <ul className="question-list">
        {questions.map((each) =>
          each.kind === "task" ? (
            <TaskQuestionRow key={`${each.question.kind}/${each.question.task.id}`} question={each.question} directory={directory} today={today} onUpdateTask={onUpdateTask} onRemoveTask={onRemoveTask} />
          ) : (
            <TrackerQuestionRow key={`${each.question.rowId}/${each.question.column}/${each.question.text}`} space={each.space} question={each.question} onAnswer={onAnswerTracker} />
          ),
        )}
      </ul>
      {group.questions.length > SHOWN && (
        <button type="button" className="link-button" onClick={() => setAll((open) => !open)}>
          {all ? "See fewer" : `See ${group.questions.length - SHOWN} more`}
        </button>
      )}
    </section>
  );
}

function TaskQuestionRow({ question, directory, today, onUpdateTask, onRemoveTask }: { question: TaskQuestion } & Pick<OpenQuestionsProps, "directory" | "today" | "onUpdateTask" | "onRemoveTask">) {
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
        <p>
          I filed “{task.name}” under {directory.filedUnder(task) || "nothing yet"}. Is that right?
        </p>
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
        <p>“{task.name}” has no project. Where does it go?</p>
        <div className="question-actions">{moveChoice("File it")}</div>
      </li>
    );
  }
  if (question.kind === "cost") {
    return (
      <li>
        <p>How much will “{task.name}” cost?</p>
        <CostAnswer taskName={task.name} onSave={(estimatedCost) => onUpdateTask(task.id, { estimatedCost, costUnknown: false })} />
      </li>
    );
  }
  if (question.kind === "overdue") {
    const members = shared ? directory.membersOf(shared.id).filter((member) => member.role !== "none" && member.userId !== task.assignedToUserId) : [];
    return (
      <li>
        <p>“{task.name}” is overdue. What should happen to it?</p>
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
      <p>Nobody has touched “{task.name}” in three weeks. Is it still happening?</p>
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

function TrackerQuestionRow({ space, question, onAnswer }: { space: DriveSpace; question: OpenQuestion; onAnswer: OpenQuestionsProps["onAnswerTracker"] }) {
  const [answer, setAnswer] = useState("");
  const [saved, setSaved] = useState(false);
  if (saved) return <li className="hint">Saved your answer on “{question.rowName}”.</li>;
  return (
    <li>
      <p>
        <strong>{question.rowName}</strong>: {question.text}
      </p>
      <form
        className="question-actions"
        onSubmit={async (event) => {
          event.preventDefault();
          if (await onAnswer(space, question, answer.trim())) setSaved(true);
        }}
      >
        <input aria-label={`Answer about ${question.rowName}`} placeholder="Your answer" value={answer} onChange={(event) => setAnswer(event.target.value)} />
        <button type="submit" disabled={!answer.trim()}>
          Save answer
        </button>
      </form>
    </li>
  );
}
