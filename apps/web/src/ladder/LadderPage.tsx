import { useEffect, useState } from "react";
import type { PriorityLevel } from "life-dashboard-shared-types";
import { api } from "../api";
import { messageOf } from "../errors";
import type { TasksState } from "../tasks/useTasks";

export const LADDER_HASH = "#ladder";

/**
 * The Priority Ladder screen (BUDGETS.md, Dashboards: Edit ladder): rename
 * and reorder levels, and place each Area, Workspace and project on one.
 * The places are the person's own. An Area always has a level; the others
 * may have none.
 */
export function LadderPage({ tasksState }: { tasksState: TasksState }) {
  const { directory, refresh, showArea, showProject, showWorkspace } = tasksState;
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

  async function move(index: number, by: -1 | 1) {
    const reordered = [...levels];
    [reordered[index], reordered[index + by]] = [reordered[index + by], reordered[index]];
    setLevels(reordered);
    await attempt("reorder the ladder", async () => {
      await api.updatePriorityLevels(reordered.map((level, order) => ({ id: level.id, order })));
      await refresh();
    });
  }

  const levelSelect = (label: string, value: string | null, onChange: (levelId: string | null) => void, required = false) => (
    <select aria-label={label} value={value ?? ""} onChange={(event) => onChange(event.target.value || null)}>
      {!required && <option value="">No level</option>}
      {levels.map((level) => (
        <option key={level.id} value={level.id}>
          {level.name}
        </option>
      ))}
    </select>
  );

  return (
    <div className="todos">
      <div className="todos-main ladder-page">
        <header className="page-header">
          <h1>Priority Ladder</h1>
        </header>
        <p className="hint">Most basic needs first. Tasks and spaces on a higher level come first everywhere.</p>
        {error && <p className="status error">{error}</p>}
        <ol className="ladder-levels">
          {levels.map((level, index) => (
            <li key={level.id}>
              <span className="ladder-position">{index + 1}</span>
              <input
                aria-label={`Level ${index + 1} name`}
                defaultValue={level.name}
                onBlur={(event) => {
                  const name = event.target.value.trim();
                  if (name && name !== level.name) void attempt("rename the level", () => api.updatePriorityLevels([{ id: level.id, name }]).then(refresh));
                }}
              />
              <button type="button" className="quiet" aria-label={`Move ${level.name} up`} disabled={index === 0} onClick={() => void move(index, -1)}>
                ↑
              </button>
              <button type="button" className="quiet" aria-label={`Move ${level.name} down`} disabled={index === levels.length - 1} onClick={() => void move(index, 1)}>
                ↓
              </button>
            </li>
          ))}
        </ol>
        <h2>Where your Areas, Workspaces and projects sit</h2>
        <p className="hint">Only you see these. A project with no level of its own sits with its first Area.</p>
        <ul className="ladder-places">
          {directory.areasByName().map((area) => (
            <li key={area.id}>
              <span>
                {area.name} <span className="hint">Area</span>
              </span>
              {levelSelect(
                `Level for ${area.name}`,
                area.defaultPriorityLevelId,
                (levelId) => levelId && void attempt("place the Area", async () => showArea(await api.updateArea(area.id, { defaultPriorityLevelId: levelId }))),
                true,
              )}
            </li>
          ))}
          {directory.workspacesByName().map((workspace) => (
            <li key={workspace.id}>
              <span>
                {workspace.name} <span className="hint">Workspace</span>
              </span>
              {levelSelect(`Level for ${workspace.name}`, workspace.priorityLevelId, (levelId) =>
                void attempt("place the Workspace", async () => showWorkspace(await api.setWorkspaceLevel(workspace.id, levelId))),
              )}
            </li>
          ))}
          {directory.projectsByName().map((project) => (
            <li key={project.id}>
              <span>
                {project.name} <span className="hint">{project.workspaceId ? `Project in ${directory.workspace(project.workspaceId)?.name ?? "a Workspace"}` : "Project"}</span>
              </span>
              {levelSelect(`Level for ${project.name}`, project.priorityLevelId, (levelId) =>
                void attempt("place the project", async () => showProject(await api.updateProject(project.id, { priorityLevelId: levelId }))),
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
