import type { Task, TaskInput } from "life-dashboard-shared-types";
import { CONFIRM_FILING, moveTargets, moveTo, type MoveTarget, type TaskDirectory, tasksToCheck } from "life-dashboard-task-rules";
import { Heading } from "../layout/Heading";

interface FilingCheckProps {
  tasks: Task[];
  directory: TaskDirectory;
  onUpdate: (taskId: string, fields: TaskInput) => void;
}

/**
 * "Did I file these right?": the dispatcher's guesses, each to confirm or
 * move. Either answer teaches it (AGENT-WORKERS.md, Filing checks).
 */
export function FilingCheck({ tasks, directory, onUpdate }: FilingCheckProps) {
  const toCheck = tasksToCheck(tasks);
  if (toCheck.length === 0) return null;
  const targets = moveTargets(directory);
  const plural = toCheck.length > 1;

  return (
    <section className="filing-check" aria-labelledby="filing-check-title">
      <div className="filing-check-top">
        <Heading level={2} id="filing-check-title">
          I filed {toCheck.length} new to-do{plural ? "s" : ""}. Did I get {plural ? "them" : "it"} right?
        </Heading>
        {plural && (
          <button type="button" className="quiet" onClick={() => toCheck.forEach((task) => onUpdate(task.id, CONFIRM_FILING))}>
            All look right
          </button>
        )}
      </div>
      <ul>
        {toCheck.map((task) => (
          <li key={task.id}>
            <div className="filing-check-task">
              <div>{task.name}</div>
              <div className="hint">
                Filed under <b>{directory.filedUnder(task) || "?"}</b> · {task.filingReason}
              </div>
            </div>
            <button type="button" onClick={() => onUpdate(task.id, CONFIRM_FILING)}>
              Right
            </button>
            <select
              aria-label={`Move "${task.name}" to`}
              value=""
              onChange={(event) => {
                const [kind, id] = event.target.value.split(":") as [MoveTarget["kind"], string];
                if (id) onUpdate(task.id, moveTo({ kind, id }));
              }}
            >
              <option value="">Change…</option>
              <optgroup label="Projects">
                {targets.filter((t) => t.kind === "project").map((t) => (
                  <option key={t.id} value={`project:${t.id}`}>{t.name}</option>
                ))}
              </optgroup>
              <optgroup label="Areas">
                {targets.filter((t) => t.kind === "area").map((t) => (
                  <option key={t.id} value={`area:${t.id}`}>{t.name}</option>
                ))}
              </optgroup>
            </select>
          </li>
        ))}
      </ul>
    </section>
  );
}
