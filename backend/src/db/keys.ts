import { TableItem } from "./client";

/**
 * One entity type's sort key, `<PREFIX><id>`, under the owner's
 * `USER#<id>` partition, a shared Project's `PROJECT#<id>` one or a
 * Workspace's `WORKSPACE#<id>` one (see
 * DATA-MODEL.md and COLLABORATION.md).
 */
export class SortKey {
  constructor(readonly prefix: string) {}

  for(id: string): string {
    return `${this.prefix}${id}`;
  }

  idOf(item: TableItem): string {
    return item.sk.slice(this.prefix.length);
  }
}

/** The one place each entity's sort-key prefix is spelled out. */
export const sortKeys = {
  area: new SortKey("AREA#"),
  client: new SortKey("CLIENT#"),
  contract: new SortKey("CONTRACT#"),
  delegate: new SortKey("DELEGATE#"),
  // An invite sent to an email, in the Project's or Workspace's partition.
  emailInvite: new SortKey("EMAIL_INVITE#"),
  // An invite link to a shared Project or a Workspace, in its partition.
  // FILING_LESSON#<taskId>: what the dispatcher learned from one of the user's tasks.
  filingLesson: new SortKey("FILING_LESSON#"),
  inviteLink: new SortKey("INVITE_LINK#"),
  // ACCESS_REQUEST#<userId>#<kind>#<targetId>: someone asking to join a Project or desk, in its Workspace's partition.
  accessRequest: new SortKey("ACCESS_REQUEST#"),
  // A person on a shared Project or a Workspace, in its partition.
  member: new SortKey("MEMBER#"),
  // MEETING#<createdAt>#<meetingId>: a Workspace's Google Meet, in its partition.
  meeting: new SortKey("MEETING#"),
  priorityLevel: new SortKey("PRIORITY_LEVEL#"),
  // A personal project in its owner's partition, and also a Workspace's
  // listing of one of its Projects, in the Workspace's partition.
  project: new SortKey("PROJECT#"),
  // The user's reverse lookup of a shared Project they're on, in their partition.
  projectMembership: new SortKey("PROJECT_MEMBERSHIP#"),
  // EPIC#<id>: one of a Workspace's epics, holding its tasks' shared order; EPIC_ORDER#<place>: the shared order of a place's epics (EPICS.md).
  epic: new SortKey("EPIC#"),
  epicOrder: new SortKey("EPIC_ORDER#"),
  // SPRINT#<start date>: a sprint with a goal, in its Workspace's partition (SPRINTS.md); in a Workspace
  // Project's partition, that Project's goal and planning for it (LIST.md, Who plans what).
  sprint: new SortKey("SPRINT#"),
  // PLACE_ORDER#<place>: a Workspace Project's shared order of the tasks in one place (LIST.md, Order).
  placeOrder: new SortKey("PLACE_ORDER#"),
  task: new SortKey("TASK#"),
  // TASK_UPDATE#<taskId>#<timestamp>, so one task's updates share a prefix
  // and sort by time. "TASK_UPDATE#" doesn't begin with "TASK#", so task
  // queries never pick these up.
  taskUpdate: new SortKey("TASK_UPDATE#"),
  // TASK_ORDER#<list key>: one person's own order for one list. Doesn't begin with "TASK#".
  taskOrder: new SortKey("TASK_ORDER#"),
  timeEntry: new SortKey("TIME_ENTRY#"),
  // The user's reverse lookup of a Workspace they're on, in their partition.
  workspaceMembership: new SortKey("WORKSPACE_MEMBERSHIP#"),
} as const;

/** The one SETTINGS item per user has a fixed sort key, not a prefix. */
export const SETTINGS_SK = "SETTINGS";

/** A shared Project's or Workspace's own record, in its partition. */
export const METADATA_SK = "METADATA";
