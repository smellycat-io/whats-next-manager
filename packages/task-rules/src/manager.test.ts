import { describe, expect, it } from "vitest";
import type { ManagerAction } from "life-dashboard-shared-types";
import { managerActionLabel } from "./manager";

const action = (status: ManagerAction["status"], kind: ManagerAction["kind"], fields: ManagerAction["fields"]): ManagerAction => ({ kind, fields, status, approvable: status === "proposed", undoable: false });

describe("managerActionLabel", () => {
  it("says what a made change did", () => {
    expect(managerActionLabel(action("done", "task", { name: "Call Sam", deadline: "2027-01-05" }))).toBe("Added task: Call Sam (due 2027-01-05)");
    expect(managerActionLabel(action("undone", "note_append", { name: "Chat notes", added: "Launch is March 3." }))).toBe("Noted in Chat notes");
    expect(managerActionLabel(action("done", "task_update", { name: "Walk daily", changes: "due 2027-02-01, marked done" }))).toBe("Changed task: Walk daily (due 2027-02-01, marked done)");
  });

  it("says what a waiting or skipped change would do (AI-MANAGER.md, Confirming changes)", () => {
    expect(managerActionLabel(action("proposed", "task", { name: "Call Sam" }))).toBe("Add task: Call Sam");
    expect(managerActionLabel(action("proposed", "task", { name: "Send the brief", deadline: "2027-01-10", assigneeName: "Sam Lee" }))).toBe("Add task: Send the brief (due 2027-01-10, for Sam Lee)");
    expect(managerActionLabel(action("proposed", "task", { name: "Send the brief", assigneeEmail: "sam@example.com" }))).toBe("Add task: Send the brief (for sam@example.com)");
    expect(managerActionLabel(action("done", "task", { name: "Send the brief", unassigned: 1 }))).toBe("Added task: Send the brief (unassigned)");
    expect(managerActionLabel(action("proposed", "task_update", { name: "Call Sam", changes: "priority 2" }))).toBe("Change task: Call Sam (priority 2)");
    expect(managerActionLabel(action("proposed", "note_append", { name: "Chat notes", added: "Launch is March 3." }))).toBe("Note in Chat notes: Launch is March 3.");
    expect(managerActionLabel(action("declined", "move", { name: "a document" }))).toBe("File a document in the top of Documents");
    expect(managerActionLabel(action("proposed", "tracker_import", {}))).toBe("Import tracker rows from a spreadsheet");
  });
});
