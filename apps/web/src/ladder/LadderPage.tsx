import { useEffect, useState, type DragEvent, type FormEvent } from "react";
import type { PriorityLevel } from "life-dashboard-shared-types";
import { filterKey, ladderGroups, spaceItems, type SpaceItem } from "life-dashboard-task-rules";
import { api } from "../api";
import { messageOf } from "../errors";
import { HOME_HASH } from "../home/HomePage";
import type { TasksState } from "../tasks/useTasks";
import { Heading } from "../layout/Heading";

export const LADDER_HASH = "#ladder";

const LEVEL_DRAG_TYPE = "application/x-level-index";

/**
 * The Priority Ladder screen (BUDGETS.md, Dashboards: Edit ladder): rename,
 * reorder (arrows or dragging) and add levels, and place each Area,
 * Workspace and project on one with its level buttons, spaces with no
 * level first. The places are the person's own. An Area always has a
 * level; the others may have none.
 */
export function LadderPage({ tasksState }: { tasksState: TasksState }) {
  const { allTasks, directory, refresh, showArea, showProject, showWorkspace } = tasksState;
  const [levels, setLevels] = useState<PriorityLevel[]>(directory.levelsByUrgency());
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setLevels(directory.levelsByUrgency()), [directory]);

  async function attempt(what: string, change: () => Promise<unknown>) {
    try {
      await change();
      setError(null);
    } catch (changeError) {
      setError(`Couldn't ${what}: ${messageOf(changeError)}`);
      await refresh();
    }
  }

  async function move(from: number, to: number) {
    if (from === to || to < 0 || to >= levels.length) return;
    const reordered = [...levels];
    reordered.splice(to, 0, ...reordered.splice(from, 1));
    setLevels(reordered);
    await attempt("reorder the ladder", async () => {
      await api.updatePriorityLevels(reordered.map((level, order) => ({ id: level.id, order })));
      await refresh();
    });
  }

  /** Puts a space on a level; picking its own level again takes it off (an Area always keeps one). */
  function place(item: SpaceItem, levelId: string) {
    if (item.kind === "area") {
      void attempt("place the Area", async () => showArea(await api.updateArea(item.id, { defaultPriorityLevelId: levelId })));
      return;
    }
    const next = ownLevel(item) === levelId ? null : levelId;
    if (item.kind === "workspace") void attempt("place the Workspace", async () => showWorkspace(await api.setWorkspaceLevel(item.id, next)));
    else void attempt("place the project", async () => showProject(await api.updateProject(item.id, { priorityLevelId: next })));
  }

  /** The level the person gave this space themselves (a project may only sit with its Area's). */
  function ownLevel(item: SpaceItem): string | null {
    if (item.kind === "area") return directory.area(item.id)?.defaultPriorityLevelId ?? null;
    if (item.kind === "workspace") return directory.workspace(item.id)?.priorityLevelId ?? null;
    return directory.project(item.id)?.priorityLevelId ?? null;
  }

  const groups = ladderGroups(spaceItems(allTasks, directory), directory);
  const unplaced = groups.find((group) => group.levelId === null)?.items ?? [];
  const placed = groups.filter((group) => group.levelId !== null && group.items.length > 0);

  const placeRow = (item: SpaceItem) => {
    const own = ownLevel(item);
    return (
      <li key={filterKey(item)}>
        <span className="ladder-space">
          <strong>{item.name}</strong>
          <span className="hint">{own === null && item.levelId !== null ? `${item.detail} · with its Area` : item.detail}</span>
        </span>
        <span className="level-buttons" role="group" aria-label={`Level for ${item.name}`}>
          {levels.map((level, index) => (
            <button key={level.id} type="button" title={level.name} aria-label={`${index + 1} ${level.name}`} aria-pressed={own === level.id} onClick={() => place(item, level.id)}>
              {index + 1}
            </button>
          ))}
        </span>
      </li>
    );
  };

  return (
    <div className="todos">
      <div className="todos-main ladder-page">
        <header className="space-header">
          <p className="breadcrumb">
            <a href={HOME_HASH}>Home</a> / Settings
          </p>
          <Heading level={1}>Priority Ladder</Heading>
          <p className="hint">Tasks and spaces on a higher level come first everywhere.</p>
        </header>
        {error && <p className="status error">{error}</p>}
        <div className="ladder-columns">
          <section className="dash-card" aria-labelledby="levels-title">
            <header>
              <Heading level={2} id="levels-title">Levels</Heading>
              <p className="hint">Most basic needs first. Rename them, or reorder with the arrows or by dragging.</p>
            </header>
            <LevelList levels={levels} onMove={(from, to) => void move(from, to)} onRename={(level, name) => void attempt("rename the level", () => api.updatePriorityLevels([{ id: level.id, name }]).then(refresh))} />
            <AddLevel onAdd={(name) => attempt("add the level", () => api.createPriorityLevel(name).then(refresh))} />
          </section>
          <section className="dash-card" aria-labelledby="places-title">
            <header>
              <Heading level={2} id="places-title">Where your spaces sit</Heading>
              <p className="hint">Only you see these. Tasks take their space’s level. A project with no level of its own sits with its first Area.</p>
            </header>
            <p className="hint">{levels.map((level, index) => `${index + 1} ${level.name}`).join(" · ")}</p>
            {unplaced.length > 0 && (
              <div className="ladder-unplaced">
                <div className="ladder-space">
                  <strong>
                    {unplaced.length} space{unplaced.length === 1 ? " isn’t" : "s aren’t"} on your ladder yet
                  </strong>
                  <span className="hint">Their tasks sort after everything else until you pick a level.</span>
                </div>
                <ul className="ladder-places">{unplaced.map(placeRow)}</ul>
              </div>
            )}
            {placed.map((group) => (
              <div key={group.levelId} className="ladder-place-group">
                <Heading level={3}>{group.name}</Heading>
                <ul className="ladder-places">{group.items.map(placeRow)}</ul>
              </div>
            ))}
          </section>
        </div>
      </div>
    </div>
  );
}

interface LevelListProps {
  levels: PriorityLevel[];
  onMove: (from: number, to: number) => void;
  onRename: (level: PriorityLevel, name: string) => void;
}

/** The levels, each renamed in place and moved with its arrows or by dragging its row. */
function LevelList({ levels, onMove, onRename }: LevelListProps) {
  const [dropIndex, setDropIndex] = useState<number | null>(null);

  function allowDrop(event: DragEvent, index: number) {
    if (!event.dataTransfer.types.includes(LEVEL_DRAG_TYPE)) return;
    event.preventDefault();
    setDropIndex(index);
  }

  function drop(event: DragEvent, index: number) {
    event.preventDefault();
    setDropIndex(null);
    const from = Number(event.dataTransfer.getData(LEVEL_DRAG_TYPE));
    if (!Number.isNaN(from)) onMove(from, index);
  }

  return (
    <ol className="ladder-levels">
      {levels.map((level, index) => (
        <li
          key={level.id}
          className={dropIndex === index ? "drop-target" : undefined}
          draggable
          onDragStart={(event) => {
            event.dataTransfer.setData(LEVEL_DRAG_TYPE, String(index));
            event.dataTransfer.effectAllowed = "move";
          }}
          onDragOver={(event) => allowDrop(event, index)}
          onDragLeave={() => setDropIndex(null)}
          onDrop={(event) => drop(event, index)}
        >
          <span className="drag-handle" aria-hidden="true">
            ⠿
          </span>
          <span className="ladder-position">{index + 1}</span>
          <input
            aria-label={`Level ${index + 1} name`}
            defaultValue={level.name}
            onBlur={(event) => {
              const name = event.target.value.trim();
              if (name && name !== level.name) onRename(level, name);
            }}
          />
          <button type="button" className="quiet" aria-label={`Move ${level.name} up`} disabled={index === 0} onClick={() => onMove(index, index - 1)}>
            ↑
          </button>
          <button type="button" className="quiet" aria-label={`Move ${level.name} down`} disabled={index === levels.length - 1} onClick={() => onMove(index, index + 1)}>
            ↓
          </button>
        </li>
      ))}
    </ol>
  );
}

/** "+ Add a level", then its name. */
function AddLevel({ onAdd }: { onAdd: (name: string) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  async function add(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setBusy(true);
    await onAdd(trimmed);
    setBusy(false);
    setName("");
    setOpen(false);
  }

  if (!open) {
    return (
      <button type="button" className="link-button add-level" onClick={() => setOpen(true)}>
        + Add a level
      </button>
    );
  }
  return (
    <form className="add-level-form" onSubmit={(event) => void add(event)} aria-label="New level">
      <input autoFocus aria-label="New level name" placeholder="New level name" value={name} onChange={(event) => setName(event.target.value)} />
      <button type="submit" className="primary" disabled={busy || !name.trim()}>
        Add
      </button>
      <button type="button" className="quiet" onClick={() => setOpen(false)}>
        Cancel
      </button>
    </form>
  );
}
