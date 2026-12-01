import { describe, expect, it } from "vitest";
import { TaskDirectory } from "./directory";
import { destinationFields, EMPTY_DRAFT, placementFromDraft } from "./placement";

describe("placementFromDraft", () => {
  it("leaves a task Unsorted by default", () => {
    expect(placementFromDraft(EMPTY_DRAFT)).toEqual({ kind: "existing", destination: null });
  });

  it("reads an existing Area or project from the choice", () => {
    expect(placementFromDraft({ ...EMPTY_DRAFT, choice: "area:pin" })).toEqual({ kind: "existing", destination: { areaId: "pin" } });
    expect(placementFromDraft({ ...EMPTY_DRAFT, choice: "project:maf" })).toEqual({
      kind: "existing",
      destination: { projectId: "maf" },
    });
  });

  it("needs a name, kind and default priority for a new Area", () => {
    const draft = { ...EMPTY_DRAFT, choice: "newArea", newName: " Health ", newAreaKind: "life" as const };
    expect(placementFromDraft(draft)).toBeNull();
    expect(placementFromDraft({ ...draft, newAreaLevelId: "safety" })).toEqual({
      kind: "newArea",
      name: "Health",
      areaKind: "life",
      defaultPriorityLevelId: "safety",
    });
  });

  it("needs only a name for a new project, whose Area is optional", () => {
    const draft = { ...EMPTY_DRAFT, choice: "newProject" };
    expect(placementFromDraft({ ...draft, newName: "  " })).toBeNull();
    expect(placementFromDraft({ ...draft, newName: "Garden" })).toEqual({ kind: "newProject", name: "Garden", areaId: null });
    expect(placementFromDraft({ ...draft, newName: "Garden", newProjectAreaId: "personal" })).toEqual({
      kind: "newProject",
      name: "Garden",
      areaId: "personal",
    });
  });
});

describe("destinationFields", () => {
  it("sends nothing for Unsorted, even for #agent work, which the dispatcher queues", () => {
    expect(destinationFields(null, "Draft the report #agent")).toEqual({});
  });

  it("files into a project or an Area", () => {
    expect(destinationFields({ projectId: "maf" }, "Send invoice")).toEqual({ projectId: "maf" });
    expect(destinationFields({ areaId: "pin" }, "Renew domain")).toEqual({ areaIds: ["pin"] });
  });

  it("queues #agent work it files, since the dispatcher never sees it", () => {
    expect(destinationFields({ projectId: "maf" }, "Draft the report #Agent")).toEqual({ projectId: "maf", agentState: "queued" });
    expect(destinationFields({ areaId: "pin" }, "Read about #agentic tools")).toEqual({ areaIds: ["pin"] });
  });
});

describe("TaskDirectory choices", () => {
  const directory = new TaskDirectory(
    [{ id: "pin", name: "PIN", kind: "work", defaultPriorityLevelId: "safety", sharedWorkspaceId: null }],
    [],
    [
      { id: "esteem", name: "Esteem", order: 3 },
      { id: "safety", name: "Safety", order: 1 },
    ],
  );

  it("lists levels most urgent first", () => {
    expect(directory.levelsByUrgency().map((level) => level.id)).toEqual(["safety", "esteem"]);
  });

  it("adds a just-created Area in name order without changing the original", () => {
    const withHealth = directory.withArea({ id: "h", name: "Health", kind: "life", defaultPriorityLevelId: "esteem", sharedWorkspaceId: null });
    expect(withHealth.areasByName().map((area) => area.name)).toEqual(["Health", "PIN"]);
    expect(directory.areasByName().map((area) => area.name)).toEqual(["PIN"]);
  });
});
