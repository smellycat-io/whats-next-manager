import { describe, expect, it } from "vitest";
import type { Task } from "life-dashboard-shared-types";
import { waitingLookup } from "./availability";
import { epicNameOf, epicOwnerOf, keptWithTask, whyNotAnEpic } from "./epic-from-task";

const task = (fields: Partial<Task> = {}) =>
  ({ id: "t", name: "t", completed: false, epicId: null, agentState: null, subtasks: [], deadline: null, status: "To Do", importance: null, estimatedCost: null, actualCost: null, costUnknown: false, involvedUserIds: [], blockedByTaskIds: [], startDate: null, assignedToUserId: null, ...fields }) as Task;

describe("turning a task into an epic (EPICS.md, From a task)", () => {
  it("takes a leading Epic | off the name", () => {
    expect(epicNameOf("Epic | Form the trust")).toBe("Form the trust");
    expect(epicNameOf("  epic|Insure it")).toBe("Insure it");
    expect(epicNameOf("Epic planning")).toBe("Epic planning");
  });

  it("says plainly why a task can't be one", () => {
    expect(whyNotAnEpic(task())).toBeNull();
    expect(whyNotAnEpic(task({ completed: true }))).toMatch(/finished task/);
    expect(whyNotAnEpic(task({ epicId: "e" }))).toMatch(/already in a mini-project/);
    expect(whyNotAnEpic(task({ agentState: "claimed" }))).toMatch(/agent is working/);
    expect(whyNotAnEpic(task({ agentState: "queued" }))).toBeNull();
    expect(whyNotAnEpic(task({ subtasks: Array.from({ length: 96 }, () => ({}) as Task["subtasks"][number]) }))).toMatch(/more than 95 subtasks/);
  });

  it("gives it to the Lead, or to whoever converts it when there's none or they haven't joined", () => {
    const members = new Set(["sam", "me"]);
    expect(epicOwnerOf({ assignedToUserId: "sam" }, members, "me")).toBe("sam");
    expect(epicOwnerOf({ assignedToUserId: null }, members, "me")).toBe("me");
    expect(epicOwnerOf({ assignedToUserId: "invite:lee@example.com" }, members, "me")).toBe("me");
  });

  it("lists what stays with the original task, only what's set", () => {
    expect(keptWithTask(task())).toEqual(["Status To Do"]);
    expect(keptWithTask(task({ deadline: "2027-01-08", importance: 2, estimatedCost: 500, involvedUserIds: ["a", "b"] }))).toEqual(["Deadline Jan 8", "Status To Do", "Priority P2", "Estimated cost $500", "2 people Involved"]);
  });

  it("makes a task that waited on it wait on the epic", () => {
    const waiting = task({ waitsOnEpics: [{ id: "e", name: "Form the trust" }] });
    expect(waitingLookup([waiting])(waiting).blockers).toEqual([{ id: "e", name: "Form the trust", assignedToUserId: null }]);
  });
});
