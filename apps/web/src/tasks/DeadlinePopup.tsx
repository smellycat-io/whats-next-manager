import { useEffect, useRef, useState } from "react";
import type { ProjectMember } from "life-dashboard-shared-types";
import { type DeadlineAnswer, shortDate, toldAboutDeadline } from "life-dashboard-task-rules";
import type { PendingMove } from "life-dashboard-app-hooks";
import { Heading } from "../layout/Heading";
import { DateField } from "./DateField";

interface DeadlinePopupProps {
  pending: PendingMove;
  people: ProjectMember[];
  moverId: string | null;
  onAnswer: (answer: DeadlineAnswer | null) => void;
}

/**
 * The deadline pop-up (LIST.md, Deadlines): a move past a task's deadline
 * asks whether to change it too. Nothing is saved until it's answered;
 * Escape doesn't move the task.
 */
export function DeadlinePopup({ pending, people, moverId, onAnswer }: DeadlinePopupProps) {
  const { task, placeLabel, question } = pending;
  const dialog = useRef<HTMLDialogElement>(null);
  const [date, setDate] = useState<string | null>(question.sprintEnd);
  useEffect(() => dialog.current?.showModal(), []);
  const answer = (given: DeadlineAnswer | null) => {
    dialog.current?.close();
    onAnswer(given);
  };
  return (
    <dialog ref={dialog} className="deadline-popup" aria-labelledby="deadline-popup-title" onCancel={() => onAnswer(null)}>
      <Heading level={2} id="deadline-popup-title">
        Change the deadline too?
      </Heading>
      <p>
        {task.name} is due {shortDate(question.deadline)}. {placeLabel} {question.sprintEnd ? "starts after that" : "has no sprint"}.
      </p>
      <div className="deadline-popup-date">
        <span>New deadline</span>
        <DateField label="New deadline" value={date} onChange={setDate} />
      </div>
      <p className="hint">{toldAboutDeadline(task, people, moverId)}</p>
      <div className="deadline-popup-answers">
        <button type="button" className="primary" disabled={!date} onClick={() => date && answer({ deadline: date })}>
          {date ? `Move it, due ${shortDate(date)}` : "Move it with a new deadline"}
        </button>
        <button type="button" onClick={() => answer("keep")}>
          Move it, keep {shortDate(question.deadline)}
        </button>
        {!question.sprintEnd && (
          <button type="button" onClick={() => answer("off")}>
            Move it, no deadline
          </button>
        )}
        <button type="button" className="link-button" onClick={() => answer(null)}>
          Don&apos;t move it
        </button>
      </div>
    </dialog>
  );
}
