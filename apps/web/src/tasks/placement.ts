import type { AreaInput, AreaKind, Project, TaskInput } from "life-dashboard-shared-types";

/** The same marker the dispatcher looks for when it sorts Unsorted tasks (AGENT-WORKERS.md). */
const AGENT_MARKER = /#agent\b/i;

/** The select value for "create a new one". */
export const NEW_CHOICE = "new";

export const AREA_KIND_LABELS: Record<AreaKind, string> = {
  work: "Work",
  project: "Project",
  life: "Life",
};

/** What a new Area needs, as typed: a name, its kind and its default priority level. */
export interface NewAreaValues {
  name: string;
  kind: AreaKind | "";
  levelId: string;
}

export const EMPTY_AREA: NewAreaValues = { name: "", kind: "", levelId: "" };

/** The add-task form's Area and project inputs, as typed. A choice is "" (none), an id, or NEW_CHOICE. */
export interface PlacementDraft {
  areaChoice: string;
  newArea: NewAreaValues;
  projectChoice: string;
  newProjectName: string;
}

export const EMPTY_DRAFT: PlacementDraft = {
  areaChoice: "",
  newArea: EMPTY_AREA,
  projectChoice: "",
  newProjectName: "",
};

/** Where a new task goes, including an Area or project the form creates first. Neither means Unsorted. */
export interface Placement {
  area: { areaId: string } | { newArea: AreaInput } | null;
  project: { projectId: string } | { newProjectName: string } | null;
}

/**
 * The Area ids the chosen existing project already lives in. While there
 * are any, the form shows them in place of its own Area choice and won't
 * let it change: the task belongs where its project does.
 */
export function lockedAreaIds(draft: PlacementDraft, projects: Project[]): string[] {
  return projects.find((project) => project.id === draft.projectChoice)?.areaIds ?? [];
}

/** What a new Area or project still needs before the task can be added, for the form to say. */
export interface MissingFields {
  missing: string[];
}

/** The Area to create from what was typed, or which of its fields are still missing. */
export function newAreaFrom(values: NewAreaValues): { area: AreaInput } | MissingFields {
  const name = values.name.trim();
  const missing: string[] = [];
  if (!name) missing.push("the new Area's name");
  if (!values.kind) missing.push("the new Area's kind");
  if (!values.levelId) missing.push("the new Area's default priority");
  if (!values.kind || missing.length > 0) return { missing };
  return { area: { name, kind: values.kind, defaultPriorityLevelId: values.levelId } };
}

/** The placement the draft describes, or the fields a new Area or project is still missing. */
export function placementFromDraft(draft: PlacementDraft, locked: string[]): Placement | MissingFields {
  const missing: string[] = [];
  let area: Placement["area"] = null;
  if (locked.length === 0 && draft.areaChoice === NEW_CHOICE) {
    const newArea = newAreaFrom(draft.newArea);
    if ("missing" in newArea) missing.push(...newArea.missing);
    else area = { newArea: newArea.area };
  } else if (locked.length === 0 && draft.areaChoice) {
    area = { areaId: draft.areaChoice };
  }

  let project: Placement["project"] = null;
  if (draft.projectChoice === NEW_CHOICE) {
    const name = draft.newProjectName.trim();
    if (name) project = { newProjectName: name };
    else missing.push("the new project's name");
  } else if (draft.projectChoice) {
    project = { projectId: draft.projectChoice };
  }
  return missing.length > 0 ? { missing } : { area, project };
}

/**
 * Where the task points once any new Area or project exists. A new
 * project is created in the chosen Area, so the task only names the
 * project; an existing project with no Area leaves the Area on the task.
 */
export function destinationFor(areaId: string | null, project: { id: string; isNew: boolean } | null): TaskInput {
  if (!project) return areaId ? { areaIds: [areaId] } : {};
  if (project.isNew || !areaId) return { projectId: project.id };
  return { projectId: project.id, areaIds: [areaId] };
}

/**
 * The task fields that file a new task. An Unsorted task gets none: the
 * dispatcher files it and queues it if it's #agent work. A task filed here
 * skips the dispatcher, so #agent work is queued here instead.
 */
export function destinationFields(destination: TaskInput, taskName: string): TaskInput {
  const filed = Boolean(destination.projectId || destination.areaIds?.length);
  return filed && AGENT_MARKER.test(taskName) ? { ...destination, agentState: "queued" } : destination;
}
