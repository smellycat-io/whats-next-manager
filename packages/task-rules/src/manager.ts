import { type ManagerAction, type ManagerMessage, TRACKER_TEMPLATE, type TrackerTab } from "life-dashboard-shared-types";

/** Two or three questions to start with, by kind of space, on the web and the phone (BUDGETS.md, Dashboards). */
export const MANAGER_SUGGESTIONS: Record<"home" | "area" | "workspace" | "project", string[]> = {
  home: ["What should I do first?", "Plan my next two weeks", "What did I miss yesterday?"],
  area: ["What should I do first here?", "What is due soon?", "What is blocked?"],
  workspace: ["Who has too much this week?", "What is blocked?", "Draft a client update"],
  project: ["What is left before launch?", "What is blocked?", "Draft an update for the client"],
};

/** A desk's manager's (DESKS.md, The desk page). */
export const DESK_SUGGESTIONS = ["What haven't we covered?", "Write a report on where this stands", "Which tasks need research?"];

/** Whether the manager is still writing its last reply. */
export function isAnswering(messages: ManagerMessage[]): boolean {
  const state = messages.at(-1)?.replyState;
  return state === "queued" || state === "working";
}

/**
 * What the manager did, in words: "Added task: Call Sam (due 2027-01-05,
 * for Sam Lee)"; a shared task no one has says "unassigned".
 * A change still waiting for an OK, or skipped, reads as what it would do:
 * "Add task: Call Sam".
 */
export function managerActionLabel({ kind, fields, status }: ManagerAction): string {
  const suggested = status === "proposed" || status === "declined";
  const verb = (done: string, would: string) => (suggested ? would : done);
  const details = (parts: unknown[]) => {
    const shown = parts.filter(Boolean);
    return shown.length ? ` (${shown.join(", ")})` : "";
  };
  switch (kind) {
    case "task":
      return `${verb("Added", "Add")} task: ${fields.name}${details([
        fields.deadline && `due ${fields.deadline}`,
        (fields.assigneeName || fields.assigneeEmail) ? `for ${fields.assigneeName ?? fields.assigneeEmail}` : fields.unassigned && "unassigned",
        typeof fields.estimatedCost === "number" && `costs $${fields.estimatedCost}`,
        fields.costUnknown && "cost unknown",
      ])}`;
    case "task_update":
      return `${verb("Changed", "Change")} task: ${fields.name}${details([fields.changes])}`;
    case "note":
      return `${verb("Saved", "Save")} note: ${fields.name}`;
    case "report":
      return `${verb("Wrote", "Write")} report: ${fields.name}`;
    case "report_attach":
      return `${verb("Attached", "Attach")} the report to: ${fields.name ?? "a task"}`;
    case "note_append":
      return `${verb("Noted", "Note")} in ${fields.name}${suggested && fields.added ? `: ${fields.added}` : ""}`;
    case "folder":
      return `${verb("Made", "Make")} folder: ${fields.name}${details([fields.parentName && `in ${fields.parentName}`])}`;
    case "move":
      return `${verb("Filed", "File")} ${fields.name} in ${fields.folderName ?? "the top of Documents"}`;
    case "unzip":
      return `${verb("Unzipped", "Unzip")} ${fields.name ?? "a zip"}${details([typeof fields.files === "number" && `${fields.files} file${fields.files === 1 ? "" : "s"}`, fields.folderName && `into ${fields.folderName}`])}`;
    case "project":
      return `${verb("Made", "Make")} ${fields.personal ? "project" : "Project"}: ${fields.name}`;
    case "area":
      return `${verb("Made", "Make")} Area: ${fields.name}`;
    case "workspace":
      return `${verb("Made", "Make")} Workspace: ${fields.name}`;
    case "tracker_row":
      return `${fields.change === "added" ? verb("Added", "Add") : verb("Updated", "Update")} ${TRACKER_TEMPLATE[fields.tab as TrackerTab]?.label ?? "tracker"} row: ${fields.name}`;
    case "tracker_import":
      return `${verb("Imported", "Import")} ${fields.rows ?? ""} tracker rows from ${fields.document ?? "a spreadsheet"}`.replace("  ", " ");
  }
}
