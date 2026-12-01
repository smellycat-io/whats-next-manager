import type { AreaKind, TaskInput } from "life-dashboard-shared-types";

/** The same marker the dispatcher looks for when it sorts Unsorted tasks (AGENT-WORKERS.md). */
const AGENT_MARKER = /#agent\b/i;

export const AREA_KIND_LABELS: Record<AreaKind, string> = {
  work: "Work",
  project: "Project",
  life: "Life",
};

/** Where an existing task goes: an Area, a project, or nowhere yet (Unsorted). */
export type Destination = { areaId: string } | { projectId: string } | null;

/** Where the add-task form files a new task, including an Area or project it creates first. */
export type Placement =
  | { kind: "existing"; destination: Destination }
  | { kind: "newArea"; name: string; areaKind: AreaKind; defaultPriorityLevelId: string }
  | { kind: "newProject"; name: string; areaId: string | null };

/** The add-task form's placement inputs, as typed. */
export interface PlacementDraft {
  /** "unsorted", "area:<id>", "project:<id>", "newArea" or "newProject". */
  choice: string;
  newName: string;
  newAreaKind: AreaKind | "";
  newAreaLevelId: string;
  /** The new project's Area id, or "" for none. */
  newProjectAreaId: string;
}

export const EMPTY_DRAFT: PlacementDraft = {
  choice: "unsorted",
  newName: "",
  newAreaKind: "",
  newAreaLevelId: "",
  newProjectAreaId: "",
};

/** The placement the draft describes, or null while a new Area or project is missing a required field. */
export function placementFromDraft(draft: PlacementDraft): Placement | null {
  const name = draft.newName.trim();
  if (draft.choice === "newArea") {
    if (!name || !draft.newAreaKind || !draft.newAreaLevelId) return null;
    return { kind: "newArea", name, areaKind: draft.newAreaKind, defaultPriorityLevelId: draft.newAreaLevelId };
  }
  if (draft.choice === "newProject") {
    return name ? { kind: "newProject", name, areaId: draft.newProjectAreaId || null } : null;
  }
  const [type, id] = draft.choice.split(":");
  if (type === "area") return { kind: "existing", destination: { areaId: id } };
  if (type === "project") return { kind: "existing", destination: { projectId: id } };
  return { kind: "existing", destination: null };
}

/**
 * The task fields that file a new task. An Unsorted task gets none: the
 * dispatcher files it and queues it if it's #agent work. A task filed here
 * skips the dispatcher, so #agent work is queued here instead.
 */
export function destinationFields(destination: Destination, taskName: string): TaskInput {
  if (!destination) return {};
  const place: TaskInput = "projectId" in destination ? { projectId: destination.projectId } : { areaIds: [destination.areaId] };
  return AGENT_MARKER.test(taskName) ? { ...place, agentState: "queued" } : place;
}
