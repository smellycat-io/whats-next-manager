// Entity shapes as the API returns them (see DATA-MODEL.md), shared by
// apps/web and, later, apps/mobile. Only the entities a client uses so
// far are here; the rest are added with the screens that need them.

/** Kanban columns, in order. `Unsorted` holds tasks the dispatcher hasn't filed yet. */
export const TASK_STATUSES = ["Unsorted", "Backlog", "To Do", "In Progress", "Done"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

/** Agent work progress, separate from `status` (see AGENT-WORKERS.md). */
export const AGENT_STATES = ["queued", "claimed", "running", "needs_review", "done", "failed"] as const;
export type AgentState = (typeof AGENT_STATES)[number];

export type TaskSource = "phone" | "web" | "agent";

/** A task's importance within its project, and a subtask's within its task; 1 is highest and comes first. */
export const IMPORTANCE_MIN = 1;
export const IMPORTANCE_MAX = 10;

/** A subtask's statuses: a task's, minus Unsorted. */
export const SUBTASK_STATUSES = ["Backlog", "To Do", "In Progress", "Done"] as const;
export type SubtaskStatus = (typeof SUBTASK_STATUSES)[number];

export interface Subtask {
  id: string;
  name: string;
  status: SubtaskStatus;
  /** The API keeps this equal to `status === "Done"`. */
  completed: boolean;
  importance: number | null;
  deadline: string | null;
}

export interface Task {
  id: string;
  projectId: string | null;
  name: string;
  description: string | null;
  deadline: string | null;
  /** The day the task can be started, `YYYY-MM-DD`. */
  startDate: string | null;
  /** Tasks that must be done before this one can start. */
  blockedByTaskIds: string[];
  priorityLevelId: string | null;
  importance: number | null;
  areaIds: string[];
  status: TaskStatus;
  completed: boolean;
  subtasks: Subtask[];
  linkedCalendarEventId: string | null;
  assignedToUserId: string | null;
  source: TaskSource | null;
  createdAt: string | null;
  updatedAt: string | null;
  createdBy: string | null;
  agentState: AgentState | null;
  agentClaimedBy: string | null;
  agentClaimedAt: string | null;
  agentHeartbeatAt: string | null;
  /** Why the dispatcher filed it where it did, until the user confirms or moves it ("Did I file this right?"). */
  filingReason: string | null;
}

/** The fields a client may send when creating or updating a task. */
export type TaskInput = Partial<
  Pick<
    Task,
    | "name"
    | "description"
    | "deadline"
    | "startDate"
    | "blockedByTaskIds"
    | "projectId"
    | "areaIds"
    | "priorityLevelId"
    | "importance"
    | "status"
    | "completed"
    | "subtasks"
    | "source"
    | "agentState"
    /** The dispatcher sets it; a person sends null to confirm its guess. */
    | "filingReason"
    /** Shared Projects only. */
    | "assignedToUserId"
  >
>;

export type TaskUpdateKind = "progress" | "result" | "error";

/** One entry in a task's progress log. */
export interface TaskUpdate {
  id: string;
  taskId: string;
  kind: TaskUpdateKind;
  text: string;
  actorUserId: string;
  createdAt: string;
}

export type AreaKind = "life" | "work" | "project";

export interface Area {
  id: string;
  name: string;
  kind: AreaKind;
  defaultPriorityLevelId: string;
  sharedWorkspaceId: string | null;
}

/** Roles on a shared Project or Workspace, lowest first (COLLABORATION.md). */
export const PROJECT_ROLES = ["viewer", "member", "owner"] as const;
export type ProjectRole = (typeof PROJECT_ROLES)[number];

/** A shared Project's settings; its owners change them. */
export interface SharedProjectSettings {
  /** Whether unassigned tasks that need someone reach every owner's and member's own views. */
  showUnassignedToEveryone: boolean;
  /** Unassigned tasks at this priority (1–10) or higher reach everyone. */
  unassignedPriorityCutoff: number;
  /** Unassigned tasks due within the sprint window reach everyone. */
  includeUnassignedDueSoon: boolean;
  /** Takes over the tasks of anyone who leaves. */
  backupAssigneeUserId: string | null;
}

export interface Project {
  id: string;
  name: string;
  /** On a shared Project, the caller's own private Areas for it. */
  areaIds: string[];
  isWorkRole: boolean;
  marketRateMin: number | null;
  marketRateMax: number | null;
  shared: boolean;
  /** The caller's role; null on a personal project. */
  role: ProjectRole | null;
  /** Null on a personal project. */
  settings: SharedProjectSettings | null;
  /** The Workspace a shared Project is in, if any. */
  workspaceId: string | null;
}

/** A named group, such as a company, whose people reach every Project in it (COLLABORATION.md). */
export interface Workspace {
  id: string;
  name: string;
  /** The caller's role. */
  role: ProjectRole;
}

/** The fields a client sends to create an Area. */
export type AreaInput = Pick<Area, "name" | "kind" | "defaultPriorityLevelId">;

/** The fields a client sends to create a project. */
export type ProjectInput = Pick<Project, "name" | "areaIds"> & { shared?: boolean; workspaceId?: string };

/** The fields a client may change on a project; settings only on a shared one. */
export type ProjectUpdate = Partial<Pick<Project, "name" | "areaIds"> & SharedProjectSettings>;

/** Someone on a shared Project or Workspace. */
export interface ProjectMember {
  userId: string;
  role: ProjectRole;
  email: string | null;
  displayName: string | null;
  joinedAt: string | null;
  /** On a Project's list: on it directly, or reaching it through its Workspace (managed there). */
  via: "project" | "workspace";
}

/** A link never makes someone an owner. */
export type InviteLinkRole = Exclude<ProjectRole, "owner">;

export interface InviteLink {
  id: string;
  /** Goes in the link's URL fragment; see the web app's join screen. */
  token: string;
  role: InviteLinkRole;
  createdBy: string;
  createdAt: string;
  expiresAt: string | null;
  expired: boolean;
}

/** What an invite would join, shown before accepting. */
export interface InvitePreview {
  kind: "project" | "workspace";
  name: string;
  role: InviteLinkRole;
  /** The caller's role if they're already on it. */
  currentRole: ProjectRole | null;
}

/** What accepting an invite joined. */
export type JoinedByInvite = { kind: "project"; project: Project } | { kind: "workspace"; workspace: Workspace };

/** A rung on the Priority Ladder; lower `order` is more urgent. */
export interface PriorityLevel {
  id: string;
  name: string;
  order: number;
}

/** What a space's Drive holds so far (AI-MANAGER.md). */
export type DriveItemKind = "folder" | "note" | "file";

/** The largest file a Drive takes; the backend's FILE_MAX_BYTES says the same. */
export const DRIVE_FILE_MAX_BYTES = 50 * 1024 * 1024;

/** A folder or note in a space's Drive. */
export interface DriveItem {
  id: string;
  kind: DriveItemKind;
  name: string;
  /** The folder it's in; null at the top. */
  parentId: string | null;
  createdBy: string;
  createdAt: string;
  updatedBy: string;
  updatedAt: string;
  /** A note's Markdown; only when the note is read by itself, not in the Drive's listing. */
  body?: string;
  /** A file's type, size in bytes, and whether its upload has arrived. */
  mimeType?: string;
  size?: number;
  uploadState?: "uploading" | "ready";
}

/** A folder or note; files come through uploads. */
export type DriveItemInput = Pick<DriveItem, "name"> & { kind: "folder" | "note" } & { parentId?: string | null; body?: string };

/** Renaming, moving (null is the top) or editing a note. */
export type DriveItemUpdate = Partial<Pick<DriveItem, "name" | "parentId" | "body">>;

/** Which model answers a space's manager: Ollama on an owner's Mac, or Claude in AWS (AI-MANAGER.md). */
export type ManagerEngine = "ollama" | "claude";

/** A Workspace's Google Meet meeting (MEETINGS.md). */
export interface Meeting {
  id: string;
  title: string;
  meetingUri: string;
  meetingCode: string;
  projectId: string | null;
  startedBy: string;
  createdAt: string;
}

/** A Workspace's meetings, and the Google account they're made as (null until one is connected). */
export interface WorkspaceMeetings {
  account: string | null;
  meetings: Meeting[];
}

export interface ManagerSettings {
  engine: ManagerEngine;
  /** Whose Mac answers when the engine is Ollama. */
  answeredBy: string | null;
}

/** A conversation with a space's AI manager (AI-MANAGER.md, Chats). */
export interface ManagerChat {
  id: string;
  title: string;
  startedBy: string;
  /** Public chats are everyone's on a shared space; a personal space's are always private. */
  visibility: "public" | "private";
  createdAt: string;
  lastMessageAt: string;
}

/** A task or note the manager suggests, made only once someone confirms it. */
export interface ManagerProposal {
  kind: "task" | "note" | "project";
  /**
   * A task: name, description?, deadline?, importance?, assigneeEmail?,
   * projectId? (on a Workspace, `proposal:<index>` until the Project proposed
   * at that index is made). A note: name, body, folderId?. A Workspace Project: name.
   */
  fields: Record<string, string | number | undefined>;
  status: "proposed" | "done";
  resultId?: string;
  confirmedBy?: string;
}

export interface ManagerMessage {
  id: string;
  role: "user" | "manager";
  /** Who asked; null on the manager's replies. */
  sentBy: string | null;
  text: string;
  /** Which engine a reply is for, and the model that wrote it. */
  engine: ManagerEngine | null;
  model: string | null;
  /** A reply's progress; null on people's messages. */
  replyState: "queued" | "working" | "done" | "failed" | null;
  proposals: ManagerProposal[];
  createdAt: string;
}
