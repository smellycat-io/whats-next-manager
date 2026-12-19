import { type ManagerAction, type ManagerMessage, TRACKER_TEMPLATE, type TrackerTab } from "life-dashboard-shared-types";

/** Whether the manager is still writing its last reply. */
export function isAnswering(messages: ManagerMessage[]): boolean {
  const state = messages.at(-1)?.replyState;
  return state === "queued" || state === "working";
}

/** What the manager did, in words: "Added task: Call Sam (due 2027-01-05)". */
export function managerActionLabel({ kind, fields }: ManagerAction): string {
  const details = (parts: unknown[]) => {
    const shown = parts.filter(Boolean);
    return shown.length ? ` (${shown.join(", ")})` : "";
  };
  switch (kind) {
    case "task":
      return `Added task: ${fields.name}${details([
        fields.deadline && `due ${fields.deadline}`,
        fields.assigneeEmail && `for ${fields.assigneeEmail}`,
        typeof fields.estimatedCost === "number" && `costs $${fields.estimatedCost}`,
        fields.costUnknown && "cost unknown",
      ])}`;
    case "note":
      return `Saved note: ${fields.name}`;
    case "note_append":
      return `Noted in ${fields.name}`;
    case "folder":
      return `Made folder: ${fields.name}${details([fields.parentName && `in ${fields.parentName}`])}`;
    case "move":
      return `Filed ${fields.name} in ${fields.folderName ?? "the top of Documents"}`;
    case "unzip":
      return `Unzipped ${fields.name ?? "a zip"}${details([typeof fields.files === "number" && `${fields.files} file${fields.files === 1 ? "" : "s"}`, fields.folderName && `into ${fields.folderName}`])}`;
    case "project":
      return `Made ${fields.personal ? "project" : "Project"}: ${fields.name}`;
    case "area":
      return `Made Area: ${fields.name}`;
    case "workspace":
      return `Made Workspace: ${fields.name}`;
    case "tracker_row":
      return `${fields.change === "added" ? "Added" : "Updated"} ${TRACKER_TEMPLATE[fields.tab as TrackerTab]?.label ?? "tracker"} row: ${fields.name}`;
    case "tracker_import":
      return `Imported ${fields.rows} tracker rows from ${fields.document}`;
  }
}
