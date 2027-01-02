import { type ReactNode, useState } from "react";
import { can } from "life-dashboard-shared-types";
import { EPIC_SORTS, type EpicPlace, type EpicSort, epicPlaceKey, epicSummary, epicTasks, epicsIn, inSharedOrder, memberName, placeTask, sortEpicRows, WORDS, capitalized, NOT_IN_AN_EPIC } from "life-dashboard-task-rules";
import { useEpics, useWorkspacePeople } from "life-dashboard-app-hooks";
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
  /** As a Workspace Project List's Epics side (LIST.md, The Epics side): its sort, "Not in an epic", and Done this sprint. */
  side?: { notInEpic: number; onShowNotInEpic: () => void; onOpenTask: (taskId: string) => void; done: ReactNode };
}

/**
 * A place's epics (EPICS.md): a Project's, a desk's, or the Workspace's own,
 * in the order its Owners and Managers set, with Add an epic, and closed
 * ones under a fold. Hidden for someone who can't add one while there are none.
 * As a List's Epics side, each row also shows its owner and tasks, the
 * epics sort three ways, and the tasks in no epic come last.
 */
export function EpicsSection({ workspaceId, place, newEpic, tasksState, side }: EpicsSectionProps) {
  const { allTasks, directory } = tasksState;
  const { epics, orders, error, create, saveOrder } = useEpics(api, workspaceId);
  const currentUserId = useCurrentUserId();
  const [adding, setAdding] = useState(false);
  const [sort, setSort] = useState<EpicSort>("order");
  const people = useWorkspacePeople(api, workspaceId);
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
    // Only the team's order drags (EPICS.md); a sort just shows it another way.
    disabled: !canEdit || sort !== "order",
    onDrop: (epicId, target) => void saveOrder(key, placeTask(open.map((epic) => epic.id), epicId, target)),
  });
  if (epics === null || (here.length === 0 && !canEdit && !side)) return null;
  const withSummary = (epic: (typeof here)[number]) => {
    const tasks = epicTasks(epic, allTasks);
    return { epic, tasks, summary: epicSummary(epic, tasks, allTasks, directory) };
  };
  const ownerOf = (userId: string) => {
    const owner = people.find((person) => person.userId === userId);
    return owner ? memberName(owner) : "Someone";
  };
  const row = ({ epic, tasks, summary }: ReturnType<typeof withSummary>, draggable: boolean) => (
    <EpicRow
      key={epic.id}
      epic={epic}
      summary={summary}
      drag={draggable ? drag.item(epic.id, key) : undefined}
      {...(side ? { ownerName: ownerOf(epic.ownerUserId), tasks, onOpenTask: side.onOpenTask } : {})}
    />
  );
  const openRows = sortEpicRows(open.map(withSummary), sort);

  return (
    <section className="dash-card epics" aria-labelledby={`epics-${key}`}>
      <header className="dash-card-header">
        <Heading level={2} id={`epics-${key}`}>
          {capitalized(WORDS.epics)} <span className="count">{open.length}</span>
        </Heading>
        {side && open.length > 1 && (
          <label className="epics-sort">
            Sort by{" "}
            <select value={sort} onChange={(event) => setSort(event.target.value as EpicSort)}>
              {EPIC_SORTS.map((option) => (
                <option key={option.key} value={option.key}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        )}
        {canEdit && !adding && (
          <button type="button" className="outline-button small" onClick={() => setAdding(true)}>
            Add {WORDS.anEpic}
          </button>
        )}
      </header>
      {error && <p className="status error">{error}</p>}
      {adding && currentUserId && (
        <EpicForm
          workspaceId={workspaceId}
          directory={directory}
          initial={{ ownerUserId: currentUserId, ...newEpic }}
          submitLabel={`Add ${WORDS.anEpic}`}
          onSave={async (fields) => {
            const made = await create(fields);
            if (made) setAdding(false);
            return made !== null;
          }}
          onCancel={() => setAdding(false)}
        />
      )}
      {open.length === 0 ? (
        <p className="empty">No open {WORDS.epics}. {capitalized(WORDS.anEpic)} is one result that takes several tasks, like forming a trust.</p>
      ) : (
        <ol className="epic-rows" {...drag.zone(key)}>
          {openRows.map((each) => row(each, true))}
        </ol>
      )}
      {canEdit && open.length > 1 && sort === "order" && <p className="hint">Drag {WORDS.anEpic} to change the order; everyone sees the same order.</p>}
      {side && (
        <p className="epics-not-in-one">
          {NOT_IN_AN_EPIC}: {side.notInEpic} open task{side.notInEpic === 1 ? "" : "s"}.{" "}
          {side.notInEpic > 0 && (
            <button type="button" className="link-button" onClick={side.onShowNotInEpic}>
              See them
            </button>
          )}
        </p>
      )}
      {closed.length > 0 && (
        <details className="epics-closed">
          <summary>Closed ({closed.length})</summary>
          <ol className="epic-rows">{closed.map((epic) => row(withSummary(epic), false))}</ol>
        </details>
      )}
      {side?.done}
    </section>
  );
}
