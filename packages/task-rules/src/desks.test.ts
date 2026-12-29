import { describe, expect, it } from "vitest";
import type { DeskReport, DriveItem, Project, Task } from "life-dashboard-shared-types";
import { deskAbout, deskChoices, deskPlace, deskReports, deskTaskProjects, deskSpacesOfPage, deskSpacesOfProject, deskTasks, openTasksLine, ownDesks, reportFooter, sourceName, webPage } from "./desks";
import { TaskDirectory } from "./directory";

const task = (id: string, name: string, deskId: string | null, completed = false) => ({ id, name, deskId, completed }) as Task;
const item = (id: string, kind: DriveItem["kind"], parentId: string | null, createdAt: string) => ({ id, kind, name: id, parentId, createdAt }) as DriveItem;

describe("deskTasks", () => {
  it("keeps the desk's own, open ones first, then by name", () => {
    const tasks = [task("a", "Pick the state", "trust", true), task("b", "Draft the agreement", "trust"), task("c", "Close the books", "accounting"), task("d", "Ask trustees", "trust")];
    expect(deskTasks({ id: "trust" }, tasks).map((each) => each.id)).toEqual(["d", "b", "a"]);
  });
});

describe("deskReports", () => {
  it("lists the notes in the desk's folder, newest first", () => {
    const items = [item("old", "note", "f", "2026-12-04"), item("new", "note", "f", "2026-12-16"), item("sub", "folder", "f", "2026-12-17"), item("elsewhere", "note", null, "2026-12-18")];
    expect(deskReports({ folderId: "f" }, items).map((each) => each.id)).toEqual(["new", "old"]);
    expect(deskReports({ folderId: null }, items)).toEqual([]);
  });
});

describe("openTasksLine", () => {
  it("counts them", () => {
    expect(openTasksLine({ openTasks: 1, openQuestions: 0 })).toBe("1 open task");
    expect(openTasksLine({ openTasks: 3, openQuestions: 1 })).toBe("3 open tasks · 1 open question");
    expect(openTasksLine({ openTasks: 0, openQuestions: 2 })).toBe("0 open tasks · 2 open questions");
  });
});

describe("whose desks", () => {
  const directory = new TaskDirectory({
    projects: [
      { id: "maf", name: "MAF", workspaceId: "pmi", shared: true },
      { id: "pen", name: "PEN", workspaceId: "pmi", shared: true },
      { id: "home", name: "Home jobs", workspaceId: null, shared: false },
    ] as Project[],
  });

  it("a task can be on its project's desks and its Workspace's", () => {
    expect(deskSpacesOfProject("maf", directory)).toEqual([{ kind: "project", id: "maf" }, { kind: "workspace", id: "pmi" }]);
    expect(deskSpacesOfProject("home", directory)).toEqual([{ kind: "project", id: "home" }]);
    expect(deskSpacesOfProject(null, directory)).toEqual([]);
  });

  it("a Workspace's page knows its own desks and its Projects'", () => {
    expect(deskSpacesOfPage({ kind: "workspace", id: "pmi" }, directory)).toEqual([{ kind: "workspace", id: "pmi" }, { kind: "project", id: "maf" }, { kind: "project", id: "pen" }]);
  });

  it("Show offers only the page's own desks", () => {
    const desks = [{ id: "trust", space: { kind: "project", id: "maf" } }, { id: "accounting", space: { kind: "workspace", id: "pmi" } }] as const;
    expect(ownDesks([...desks], { kind: "workspace", id: "pmi" }).map((desk) => desk.id)).toEqual(["accounting"]);
  });
});

describe("a report", () => {
  const report: DeskReport = { deskId: "trust", summary: [], sources: [{ kind: "document", id: "deed" }, { kind: "document", id: "minutes" }, { kind: "task", id: "trustees" }], jobsUsed: 3 };

  it("counts its sources and says what it cost", () => {
    expect(reportFooter(report, "MAF")).toBe("Sources: 2 MAF documents, 1 task · Cost: 3 AI jobs");
    expect(reportFooter({ ...report, sources: [], jobsUsed: null }, "MAF")).toBe("Sources: none listed · Cost: no AI jobs");
    const web = { kind: "web" as const, id: "https://example.org/trusts", title: "Registering a trust" };
    expect(reportFooter({ ...report, sources: [...report.sources, web] }, "MAF")).toBe("Sources: 2 MAF documents, 1 task, 1 web page · Cost: 3 AI jobs");
    expect(webPage(web.id, { ...report, sources: [web] })).toEqual({ url: web.id, title: "Registering a trust" });
    expect(webPage("deed", report)).toBeNull();
  });

  it("names where a point came from", () => {
    expect(sourceName("deed", [{ id: "deed", name: "Draft deed" }], [])).toBe("Draft deed");
    expect(sourceName("trustees", [], [{ id: "trustees", name: "Ask two people" }])).toBe("Ask two people");
    expect(sourceName(null, [], [])).toBeNull();
    expect(sourceName("gone", [], [])).toBeNull();
  });
});

describe("deskChoices", () => {
  it("names a Project's desk with its Project, and a Workspace's desk alone", () => {
    const directory = { project: (id: string) => (id === "maf" ? { name: "MAF" } : undefined) } as unknown as Parameters<typeof deskChoices>[1];
    const desks = [
      { id: "trust", name: "Trust formation", space: { kind: "project" as const, id: "maf" } },
      { id: "hiring", name: "Hiring", space: { kind: "workspace" as const, id: "pmi" } },
    ];
    expect(deskChoices(desks, directory)).toEqual([
      { id: "trust", name: "Trust formation · MAF" },
      { id: "hiring", name: "Hiring" },
    ]);
  });
});

describe("a desk's place and what Add a task offers", () => {
  const projects = [
    { id: "maf", name: "MAF", shared: true, role: "staff", workspaceId: "pmi" },
    { id: "pen", name: "PEN", shared: true, role: "viewer", workspaceId: "pmi" },
    { id: "mba", name: "My MBA", shared: false, role: null, workspaceId: null },
  ];
  const directory = {
    project: (id: string) => projects.find((project) => project.id === id),
    workspace: (id: string) => (id === "pmi" ? { id: "pmi", name: "PMI" } : undefined),
    projectsInWorkspace: (id: string) => projects.filter((project) => project.workspaceId === id),
  } as unknown as Parameters<typeof deskPlace>[1];

  it("names the space, and a Project's Workspace for the breadcrumb", () => {
    expect(deskPlace({ kind: "project", id: "maf" }, directory)).toEqual({ spaceName: "MAF", workspace: { id: "pmi", name: "PMI" } });
    expect(deskPlace({ kind: "workspace", id: "pmi" }, directory)).toEqual({ spaceName: "PMI", workspace: undefined });
    expect(deskAbout("Trust formation", "MAF")).toBe("Reads MAF's Documents, its tracker, and its tasks with their notes. Reports go in Documents › Desks › Trust formation.");
  });

  it("offers the desk's project, or a Workspace's Projects the person adds tasks to", () => {
    expect(deskTaskProjects({ kind: "workspace", id: "pmi" }, directory).map((project) => project.id)).toEqual(["maf"]);
    expect(deskTaskProjects({ kind: "project", id: "mba" }, directory).map((project) => project.id)).toEqual(["mba"]);
    expect(deskTaskProjects({ kind: "project", id: "pen" }, directory)).toEqual([]);
  });
});
