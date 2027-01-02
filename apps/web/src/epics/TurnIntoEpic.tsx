import { useState } from "react";
import { can, type Task } from "life-dashboard-shared-types";
import { type TaskDirectory, type UndoOffer, epicNameOf, epicOwnerOf, keptWithTask, whyNotAnEpic, WORDS, capitalized } from "life-dashboard-task-rules";
import { useEpics, useWorkspacePeople } from "life-dashboard-app-hooks";
import { api } from "../api";
import { epicHash, hashFor } from "../tasks/filter";
import { EpicForm } from "./EpicForm";

interface TurnIntoEpicProps {
  /** A task in one of the Workspace's Projects. */
  task: Task & { projectId: string };
  workspaceId: string;
  currentUserId: string | null;
  directory: TaskDirectory;
  /** Reloads the tasks: the task has gone from the lists, its subtasks have become tasks. */
  onRefresh: () => void;
  offerUndo: (offer: UndoOffer) => void;
}

/**
 * "Turn into an epic" in a Workspace Project task's details, for Owners
 * and Managers (EPICS.md, From a task). A confirm settles the epic's name,
 * result and owner and lists what stays with the task; then the epic's
 * page opens, with Undo.
 */
export function TurnIntoEpic({ task, workspaceId, currentUserId, directory, onRefresh, offerUndo }: TurnIntoEpicProps) {
  const [open, setOpen] = useState(false);
  const people = useWorkspacePeople(api, workspaceId);
  const { fromTask, error } = useEpics(api, workspaceId);
  const workspace = directory.workspace(workspaceId);
  if (!workspace || !can(workspace.role, "epics", "edit") || !currentUserId) return null;
  const refusal = whyNotAnEpic(task);
  const kept = keptWithTask(task);

  if (!open) {
    return (
      <div className="turn-into-epic">
        <button type="button" className="outline-button small" disabled={refusal !== null} onClick={() => setOpen(true)}>
          Turn into {WORDS.anEpic}
        </button>
        {refusal && <p className="hint">{refusal}</p>}
      </div>
    );
  }

  return (
    <section className="dash-card turn-into-epic" aria-label={`Turn into ${WORDS.anEpic}`}>
      <p>
        Its subtasks become the {WORDS.epic}&apos;s tasks, in order, and its comments move with it. Anything waiting on this task waits on the {WORDS.epic}.
      </p>
      <EpicForm
        workspaceId={workspaceId}
        directory={directory}
        initial={{
          name: epicNameOf(task.name),
          description: task.description,
          ownerUserId: epicOwnerOf(task, new Set(people.map((person) => person.userId)), currentUserId),
          projectId: task.projectId,
          deskId: task.deskId,
        }}
        fixedPlace="all"
        submitLabel={`Turn into ${WORDS.anEpic}`}
        onCancel={() => setOpen(false)}
        onSave={async ({ name, description, ownerUserId }) => {
          const epic = await fromTask({ projectId: task.projectId, taskId: task.id, name, description: description ?? null, ownerUserId });
          if (!epic) return false;
          onRefresh();
          offerUndo({
            text: `Turned into ${WORDS.anEpic}`,
            task,
            undo: async () => {
              await api.undoTaskToEpic(workspaceId, epic.id);
              window.location.hash = hashFor({ kind: "project", id: task.projectId });
            },
          });
          window.location.hash = epicHash(workspaceId, epic.id);
          return true;
        }}
      >
        {kept.length > 0 && (
          <div className="kept-with-task">
            <p>{capitalized(WORDS.anEpic)} has no deadline, status, priority, cost or Involved people. These stay with the original task, which is kept out of sight:</p>
            <ul>
              {kept.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        )}
      </EpicForm>
      {error && <p className="status error">{error}</p>}
    </section>
  );
}
