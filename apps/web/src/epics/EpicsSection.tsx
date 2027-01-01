import { useState } from "react";
import { can } from "life-dashboard-shared-types";
import { type EpicPlace, epicPlaceKey, epicSummary, epicTasks, epicsIn, inSharedOrder, placeTask } from "life-dashboard-task-rules";
import { useEpics } from "life-dashboard-app-hooks";
import { api } from "../api";
import { Heading } from "../layout/Heading";
import { useDragReorder } from "../layout/useDragReorder";
import { useCurrentUserId } from "../auth/useCurrentUserId";
import type { TasksState } from "../tasks/useTasks";
import { EpicForm } from "./EpicForm";
import { EpicRow } from "./EpicRow";

const EPIC_ID_DRAG_TYPE = "application/x-epic-id";

interface EpicsSectionProps {
  workspaceId: string;
  place: EpicPlace;
  /** Where a new epic goes: the page's Project or desk. */
  newEpic: { projectId: string | null; deskId: string | null };
  tasksState: TasksState;
}

/**
 * A place's epics (EPICS.md): a Project's, a desk's, or the Workspace's own,
 * in the order its Owners and Managers set, with Add an epic, and closed
 * ones under a fold. Hidden for someone who can't add one while there are none.
 */
export function EpicsSection({ workspaceId, place, newEpic, tasksState }: EpicsSectionProps) {
  const { allTasks, directory } = tasksState;
  const { epics, orders, error, create, saveOrder } = useEpics(api, workspaceId);
  const currentUserId = useCurrentUserId();
  const [adding, setAdding] = useState(false);
  const role = directory.workspace(workspaceId)?.role;
  const canEdit = role !== undefined && can(role, "epics", "edit");
  const key = epicPlaceKey(place);
  const here = epicsIn(epics ?? [], place);
  const open = inSharedOrder(
    here.filter((epic) => epic.status === "Open"),
    orders[key],
  );
  const closed = here.filter((epic) => epic.status === "Closed");
  const drag = useDragReorder({
    type: EPIC_ID_DRAG_TYPE,
    disabled: !canEdit,
    onDrop: (epicId, target) => void saveOrder(key, placeTask(open.map((epic) => epic.id), epicId, target)),
  });
  if (epics === null || (here.length === 0 && !canEdit)) return null;
  const row = (epic: (typeof here)[number], draggable: boolean) => (
    <EpicRow key={epic.id} epic={epic} summary={epicSummary(epic, epicTasks(epic, allTasks), allTasks, directory)} drag={draggable ? drag.item(epic.id, key) : undefined} />
  );

  return (
    <section className="dash-card epics" aria-labelledby={`epics-${key}`}>
      <header className="dash-card-header">
        <Heading level={2} id={`epics-${key}`}>
          Epics <span className="count">{open.length}</span>
        </Heading>
        {canEdit && !adding && (
          <button type="button" className="outline-button small" onClick={() => setAdding(true)}>
            Add an epic
          </button>
        )}
      </header>
      {error && <p className="status error">{error}</p>}
      {adding && currentUserId && (
        <EpicForm
          workspaceId={workspaceId}
          directory={directory}
          initial={{ ownerUserId: currentUserId, ...newEpic }}
          submitLabel="Add epic"
          onSave={async (fields) => {
            const made = await create(fields);
            if (made) setAdding(false);
            return made !== null;
          }}
          onCancel={() => setAdding(false)}
        />
      )}
      {open.length === 0 ? (
        <p className="empty">No open epics. An epic is one result that takes several tasks, like forming a trust.</p>
      ) : (
        <ol className="epic-rows" {...drag.zone(key)}>
          {open.map((epic) => row(epic, true))}
        </ol>
      )}
      {canEdit && open.length > 1 && <p className="hint">Drag an epic to change the order; everyone sees the same order.</p>}
      {closed.length > 0 && (
        <details className="epics-closed">
          <summary>Closed ({closed.length})</summary>
          <ol className="epic-rows">{closed.map((epic) => row(epic, false))}</ol>
        </details>
      )}
    </section>
  );
}
