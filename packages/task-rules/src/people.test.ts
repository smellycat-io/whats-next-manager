import { describe, expect, it } from "vitest";
import type { ProjectMember, Task } from "life-dashboard-shared-types";
import { TaskDirectory } from "./directory";
import { NO_LEAD, canLead, involvedChoices, involvedTasks, invitedEmail, invitedPersonId, isInvolved, personLabel, isLead, leadChoices, taskPeople, taskPeopleIds, taskPeopleProblem } from "./people";

const person = (userId: string, role: ProjectMember["role"], fields: Partial<ProjectMember> = {}) =>
  ({ userId, role, email: `${userId}@example.com`, displayName: null, joinedAt: null, via: "project", ...fields }) as ProjectMember;
const people = [
  person("me", "owner", { displayName: "Elise" }),
  person("sam", "staff", { displayName: "Sam Lee" }),
  person("reader", "viewer"),
  person("hidden", "none"),
  person(invitedPersonId("Curt@Example.com"), "staff", { email: "curt@example.com", pending: true }),
];
const task = (fields: Partial<Task>) => ({ id: "t", name: "Send the brief", projectId: "maf", assignedToUserId: null, involvedUserIds: [], ...fields }) as Task;

describe("a task's Lead and Involved", () => {
  it("tell the Lead from those Involved", () => {
    const brief = task({ assignedToUserId: "sam", involvedUserIds: ["me"] });
    expect([isLead(brief, "sam"), isLead(brief, "me"), isLead(brief, null)]).toEqual([true, false, false]);
    expect([isInvolved(brief, "me"), isInvolved(brief, "sam"), isInvolved(task({}), "me")]).toEqual([true, false, false]);
    expect(taskPeopleIds(brief)).toEqual(["sam", "me"]);
    expect(taskPeopleIds(task({ involvedUserIds: ["me"] }))).toEqual(["me"]);
  });

  it("never lets someone be both, or Involved twice", () => {
    expect(taskPeopleProblem("sam", ["me"])).toBeNull();
    expect(taskPeopleProblem(null, [])).toBeNull();
    expect(taskPeopleProblem("sam", ["me", "sam"])).toBe("Someone can't be both the Lead and Involved");
    expect(taskPeopleProblem(null, ["me", "me"])).toBe("Someone is Involved twice");
  });

  it("offer as Lead only people who can take tasks and aren't Involved; as Involved anyone with access but the Lead", () => {
    expect(leadChoices(people, ["me"]).map((each) => each.userId)).toEqual(["sam", "invite:curt@example.com"]);
    expect([canLead(person("x", "partner")), canLead(person("x", "finance")), canLead(person("x", "viewer")), canLead(person("x", "none"))]).toEqual([true, false, false, false]);
    expect(involvedChoices(people, "sam", ["me"]).map((each) => each.userId)).toEqual(["reader", "invite:curt@example.com"]);
  });

  it("list the open tasks someone is Involved in, apart from those they lead", () => {
    const tasks = [task({ id: "led", assignedToUserId: "me" }), task({ id: "helping", assignedToUserId: "sam", involvedUserIds: ["me"] }), task({ id: "done", involvedUserIds: ["me"], completed: true })];
    expect(involvedTasks(tasks, "me").map((each) => each.id)).toEqual(["helping"]);
    expect(involvedTasks(tasks, null)).toEqual([]);
  });

  it("can name someone invited who hasn't joined yet, by email", () => {
    expect(invitedPersonId("Curt@Example.com")).toBe("invite:curt@example.com");
    expect(invitedEmail("invite:curt@example.com")).toBe("curt@example.com");
    expect(invitedEmail("sam")).toBeNull();
  });

  it("list in the pickers by name, or someone invited by email tagged Invited", () => {
    expect(personLabel(people[1])).toBe("Sam Lee");
    expect(personLabel(person("invite:curt@example.com", "staff", { email: "curt@example.com", pending: true }))).toBe("curt@example.com · Invited");
  });

  it("show as chips, the Lead first or a dash for none, an invited person by email; a personal task has none", () => {
    const directory = new TaskDirectory({
      projects: [{ id: "maf", name: "MAF", shared: true, role: "owner" } as never],
      members: new Map([["maf", people]]),
    });
    const chips = taskPeople(task({ assignedToUserId: "invite:curt@example.com", involvedUserIds: ["sam", "gone"] }), directory);
    expect(chips).toEqual([
      { userId: "invite:curt@example.com", name: "curt@example.com · Invited", initial: "C", lead: true, pending: true },
      { userId: "sam", name: "Sam Lee", initial: "S", lead: false, pending: false },
      { userId: "gone", name: "Someone", initial: "S", lead: false, pending: false },
    ]);
    expect(taskPeople(task({ involvedUserIds: ["sam"] }), directory)?.map((each) => each.initial)).toEqual([NO_LEAD.initial, "S"]);
    expect(taskPeople(task({ projectId: null, involvedUserIds: ["sam"] }), directory)).toBeNull();
  });
});
