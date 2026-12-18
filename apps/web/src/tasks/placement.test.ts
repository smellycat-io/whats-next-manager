import { describe, expect, it } from "vitest";
import type { Project } from "life-dashboard-shared-types";
import { TaskDirectory } from "life-dashboard-task-rules";
import { destinationFields, destinationFor, EMPTY_DRAFT, lockedAreaIds, NEW_CHOICE, placementFromDraft } from "./placement";

function project(id: string, areaIds: string[]): Project {
  return { id, name: id, areaIds, isWorkRole: false, marketRateMin: null, marketRateMax: null, shared: false, role: null, settings: null, workspaceId: null, priorityLevelId: null };
}

const PROJECTS = [project("maf", ["pin"]), project("garden", [])];

describe("lockedAreaIds", () => {
  it("is the chosen project's Areas", () => {
    expect(lockedAreaIds({ ...EMPTY_DRAFT, projectChoice: "maf" }, PROJECTS)).toEqual(["pin"]);
  });

  it("is empty for a project with no Area, a new project, or none", () => {
    expect(lockedAreaIds({ ...EMPTY_DRAFT, projectChoice: "garden" }, PROJECTS)).toEqual([]);
    expect(lockedAreaIds({ ...EMPTY_DRAFT, projectChoice: NEW_CHOICE }, PROJECTS)).toEqual([]);
    expect(lockedAreaIds(EMPTY_DRAFT, PROJECTS)).toEqual([]);
  });
});

describe("placementFromDraft", () => {
  it("is Unsorted with neither an Area nor a project", () => {
    expect(placementFromDraft(EMPTY_DRAFT, [])).toEqual({ area: null, project: null });
  });

  it("takes an Area and a project independently", () => {
    expect(placementFromDraft({ ...EMPTY_DRAFT, areaChoice: "personal", projectChoice: "garden" }, [])).toEqual({
      area: { areaId: "personal" },
      project: { projectId: "garden" },
    });
  });

  it("ignores the Area choice while the project's Area is locked in", () => {
    const draft = { ...EMPTY_DRAFT, areaChoice: "personal", projectChoice: "maf" };
    expect(placementFromDraft(draft, ["pin"])).toEqual({ area: null, project: { projectId: "maf" } });
  });

  it("needs a name, kind and default priority for a new Area, naming what's missing", () => {
    const health = { name: " Health ", kind: "life" as const, levelId: "" };
    const draft = { ...EMPTY_DRAFT, areaChoice: NEW_CHOICE, newArea: health };
    expect(placementFromDraft({ ...EMPTY_DRAFT, areaChoice: NEW_CHOICE }, [])).toEqual({
      missing: ["the new Area's name", "the new Area's kind", "the new Area's default priority"],
    });
    expect(placementFromDraft(draft, [])).toEqual({ missing: ["the new Area's default priority"] });
    expect(placementFromDraft({ ...draft, newArea: { ...health, levelId: "safety" } }, [])).toEqual({
      area: { newArea: { name: "Health", kind: "life", defaultPriorityLevelId: "safety" } },
      project: null,
    });
  });

  it("needs a name for a new project", () => {
    const draft = { ...EMPTY_DRAFT, projectChoice: NEW_CHOICE };
    expect(placementFromDraft({ ...draft, newProjectName: "  " }, [])).toEqual({ missing: ["the new project's name"] });
    expect(placementFromDraft({ ...draft, newProjectName: "Garden" }, [])).toEqual({ area: null, project: { newProjectName: "Garden" } });
  });
});

describe("destinationFor", () => {
  it("files by Area alone, project alone, or neither", () => {
    expect(destinationFor("pin", null)).toEqual({ areaIds: ["pin"] });
    expect(destinationFor(null, { id: "maf", isNew: false })).toEqual({ projectId: "maf" });
    expect(destinationFor(null, null)).toEqual({});
  });

  it("names only a new project, which was created in the Area", () => {
    expect(destinationFor("personal", { id: "garden", isNew: true })).toEqual({ projectId: "garden" });
  });

  it("tags the task with the Area when an existing project has none", () => {
    expect(destinationFor("personal", { id: "garden", isNew: false })).toEqual({ projectId: "garden", areaIds: ["personal"] });
  });
});

describe("destinationFields", () => {
  it("sends nothing for Unsorted, even for #agent work, which the dispatcher queues", () => {
    expect(destinationFields({}, "Draft the report #agent")).toEqual({});
  });

  it("queues #agent work it files, since the dispatcher never sees it", () => {
    expect(destinationFields({ projectId: "maf" }, "Draft the report #Agent")).toEqual({ projectId: "maf", agentState: "queued" });
    expect(destinationFields({ areaIds: ["pin"] }, "Read about #agentic tools")).toEqual({ areaIds: ["pin"] });
  });
});

describe("TaskDirectory choices", () => {
  const directory = new TaskDirectory({
    areas: [{ id: "pin", name: "PIN", kind: "work", defaultPriorityLevelId: "safety", sharedWorkspaceId: null }],
    levels: [
      { id: "esteem", name: "Esteem", order: 3 },
      { id: "safety", name: "Safety", order: 1 },
    ],
  });

  it("lists levels most urgent first", () => {
    expect(directory.levelsByUrgency().map((level) => level.id)).toEqual(["safety", "esteem"]);
  });

  it("names Areas by id, skipping unknown ones", () => {
    expect(directory.areaNamesFor(["pin", "gone"])).toEqual(["PIN"]);
  });

  it("adds a just-created Area in name order without changing the original", () => {
    const withHealth = directory.withArea({ id: "h", name: "Health", kind: "life", defaultPriorityLevelId: "esteem", sharedWorkspaceId: null });
    expect(withHealth.areasByName().map((area) => area.name)).toEqual(["Health", "PIN"]);
    expect(directory.areasByName().map((area) => area.name)).toEqual(["PIN"]);
  });
});
