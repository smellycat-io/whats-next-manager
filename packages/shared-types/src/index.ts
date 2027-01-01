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
  /**
   * The open epics it waits on, as it reads: a task it waited on that was
   * turned into an epic (EPICS.md, From a task). It's free once they close.
   */
  waitsOnEpics?: EpicRef[];
  priorityLevelId: string | null;
  importance: number | null;
  areaIds: string[];
  status: TaskStatus;
  completed: boolean;
  /** When it was last marked done; null while open. Older done tasks without one use `updatedAt`. */
  completedAt: string | null;
  subtasks: Subtask[];
  linkedCalendarEventId: string | null;
  /**
   * The Lead: the one person who sees a shared task through (COLLABORATION.md,
   * Task people). A user id, or `invite:<email>` for someone invited who
   * hasn't joined yet.
   */
  assignedToUserId: string | null;
  /** Everyone else involved in a shared task, never the Lead; ids as for the Lead. */
  involvedUserIds: string[];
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
  /** What it's expected to cost and has cost, in dollars (BUDGETS.md). */
  estimatedCost: number | null;
  actualCost: number | null;
  /** Its cost isn't known yet: an open question until someone gives an estimate (BUDGETS.md). */
  costUnknown: boolean;
  /** The program (a Programs row on its Project's tracker) it's part of. */
  programId: string | null;
  /** The desk it's on (DESKS.md): one of its project's, or of that Project's Workspace. */
  deskId: string | null;
  /** The epic it's part of (EPICS.md): one of its Workspace's, never on a subtask. */
  epicId: string | null;
  /**
   * Where a Workspace Project's task is (LIST.md, Where a task is), as it
   * reads on the day the app sent: "sprint:<first day>", "questions:<…>",
   * "sprint-backlog:<…>", "quarter:<first day>" or "backlog". Other tasks
   * have none.
   */
  place?: string | null;
  /** The first day of the sprint it rolled over from, until someone picks or moves it (LIST.md). */
  rolledOverFrom?: string | null;
  /** The first day of the sprint whose planning last reviewed it (SPRINT-PLANNING.md, Pick tasks). */
  reviewedFor?: string | null;
  /** The desk report last attached to it (DESKS.md), if any. */
  reportId?: string;
}

/** A person's own order for each list they've reordered by hand: list key (a filter key) to task ids, top first. */
export type TaskOrders = Record<string, string[]>;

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
    | "involvedUserIds"
    | "estimatedCost"
    | "actualCost"
    /** Giving an estimatedCost clears it. */
    | "costUnknown"
    | "programId"
    | "deskId"
    | "epicId"
  >
> & {
  /** Workspace Project tasks only: a place the List shows today (LIST.md, Where a task is); its status follows it. */
  place?: string;
  /** Workspace Project tasks only: reviewed in this sprint's planning (its first day), or null to take the mark off. */
  reviewedFor?: string | null;
};

/** "report": a desk's report attached to the task (DESKS.md), with the report's note. */
export type TaskUpdateKind = "progress" | "result" | "error" | "report" | "comment" | "change";

/** One entry in a task's progress log. */
export interface TaskUpdate {
  id: string;
  taskId: string;
  kind: TaskUpdateKind;
  text: string;
  actorUserId: string;
  createdAt: string;
  /** On a "report" update, the report's note. */
  driveItemId?: string;
  /** On a comment (COLLABORATION.md, Task comments): the people it @mentions. */
  mentions?: string[];
  /** On a comment its writer changed: when. */
  editedAt?: string;
  /** On the manager's answer to @manager: what it suggests or did, and who decides (AI-MANAGER.md, Confirming changes). */
  report?: { actions: ManagerAction[]; askedBy: string };
  /** On a "change" entry (EPICS.md): the field someone changed, from and to what, and whether it's been undone. */
  change?: TaskChange;
}

/** A change to a task the log keeps with an Undo: so far, which epic it's in. */
export interface TaskChange {
  field: "epicId";
  before: string | null;
  after: string | null;
  undone: boolean;
}

export type AreaKind = "life" | "work" | "project";

/**
 * Features still being built, shown only to accounts that turn them on
 * (on the web's #previews page). Everyone else sees "Coming soon".
 */
export const PREVIEWS = ["budget"] as const;
export type Preview = (typeof PREVIEWS)[number];

/** The person's own settings that the apps read. */
/** How long a person's archive keeps finished tasks (ARCHITECTURE.md, To-Dos view switcher). */
export const ARCHIVE_PERIODS = ["1m", "3m", "6m", "1y", "forever"] as const;
export type ArchivePeriod = (typeof ARCHIVE_PERIODS)[number];
export const DEFAULT_ARCHIVE_PERIOD: ArchivePeriod = "6m";

export interface UserSettings {
  previews: Preview[];
  archiveKeeps: ArchivePeriod;
}

export interface Area {
  id: string;
  name: string;
  kind: AreaKind;
  defaultPriorityLevelId: string;
  sharedWorkspaceId: string | null;
  /** Hidden, with the tasks filed only under it, until it's restored. Left out means false. */
  archived?: boolean;
}

/** Where an archived Area's Documents go: they stay with it, or move to a folder in Home's Documents. */
export type ArchivedDocuments = "keep" | "home";

/**
 * Roles on a shared Project or Workspace, most access first
 * (PERMISSIONS.md). Each gives none, view or edit on every section.
 */
export const PROJECT_ROLES = ["owner", "manager", "staff", "finance", "partner", "viewer"] as const;
export type ProjectRole = (typeof PROJECT_ROLES)[number];

/**
 * A space's parts, each with its own access. The tracker's tabs
 * (programs, assets) are sections by the same names. people: members and
 * invites. projects: making Projects in a Workspace. manager: asking the
 * AI manager. chat: a Workspace's #general (CHAT.md); viewers read it.
 * settings: renaming, deleting and the manager's model; view is just being
 * on the space. sprints: a Workspace's sprint goals (SPRINTS.md). epics:
 * a Workspace's epics (EPICS.md); putting a task in one takes the tasks' edit.
 */
export const SECTIONS = ["tasks", "documents", "programs", "assets", "budget", "people", "projects", "manager", "chat", "settings", "sprints", "epics"] as const;
export type Section = (typeof SECTIONS)[number];
export type AccessLevel = "none" | "view" | "edit";

const row = (tasks: AccessLevel, documents: AccessLevel, tracker: [AccessLevel, AccessLevel], budget: AccessLevel, rest: Partial<Record<Section, AccessLevel>>) => ({
  tasks,
  documents,
  programs: tracker[0],
  assets: tracker[1],
  budget,
  people: "view" as AccessLevel,
  projects: "view" as AccessLevel,
  manager: "edit" as AccessLevel,
  chat: "edit" as AccessLevel,
  settings: "view" as AccessLevel,
  sprints: "view" as AccessLevel,
  epics: "view" as AccessLevel,
  ...rest,
});

/** What each role can do in each section (PERMISSIONS.md, Roles). */
export const ROLE_ACCESS: Record<ProjectRole, Record<Section, AccessLevel>> = {
  owner: row("edit", "edit", ["edit", "edit"], "edit", { people: "edit", projects: "edit", settings: "edit", sprints: "edit", epics: "edit" }),
  // Managers invite people, but never make or change owners.
  manager: row("edit", "edit", ["edit", "edit"], "none", { people: "edit", projects: "edit", sprints: "edit", epics: "edit" }),
  staff: row("edit", "edit", ["edit", "edit"], "none", { projects: "edit" }),
  finance: row("view", "view", ["view", "view"], "edit", {}),
  partner: row("edit", "view", ["view", "view"], "none", { manager: "none" }),
  viewer: row("view", "view", ["view", "view"], "none", { manager: "none", chat: "view" }),
};

/** Whether a role gives at least `level` on a section. */
export function can(role: ProjectRole | null | undefined, section: Section, level: "view" | "edit"): boolean {
  const has = role ? ROLE_ACCESS[role][section] : "none";
  return has === "edit" || (level === "view" && has === "view");
}

/**
 * A role as stored: "member" is what Staff were called before
 * PERMISSIONS.md, and is still read (and accepted) as staff.
 */
export function toRole(stored: unknown): ProjectRole | undefined {
  if (stored === "member") return "staff";
  return PROJECT_ROLES.includes(stored as ProjectRole) ? (stored as ProjectRole) : undefined;
}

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
  /** In a Workspace: its people who aren't on it can see it on their profile and ask to join (PERMISSIONS.md, Profiles). */
  joinable: boolean;
}

export interface Project {
  id: string;
  name: string;
  /** The Area it's filed under: none or one (AREAS.md, Filing). On a shared Project, the caller's own, private to them. */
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
  /** The caller's own place for it on their Priority Ladder, if they've given one. */
  priorityLevelId: string | null;
}

/** A named group, such as a company, whose people reach every Project in it (COLLABORATION.md). */
export interface Workspace {
  id: string;
  name: string;
  /** The caller's role. */
  role: ProjectRole;
  /** The caller's own place for it on their Priority Ladder, if they've given one. */
  priorityLevelId: string | null;
  /** The Area the caller filed it under: none or one, private to them (AREAS.md, Filing). */
  areaIds: string[];
  /** The Monday its first sprint starts (SPRINTS.md), or null for the shared default. */
  sprintAnchor: string | null;
}

export const EPIC_STATUSES = ["Open", "Closed"] as const;
export type EpicStatus = (typeof EPIC_STATUSES)[number];

/** An epic named where a task refers to it. */
export interface EpicRef {
  id: string;
  name: string;
}

/** One result that takes several tasks, in a Workspace (EPICS.md). */
export interface Epic {
  id: string;
  workspaceId: string;
  name: string;
  /** The result it's after: a line, or a task's whole description when it was turned from one, line breaks kept. */
  description: string | null;
  /** The person seeing it through: anyone on the Workspace. */
  ownerUserId: string;
  /** The Workspace Project it lives in; null for one across the Workspace. */
  projectId: string | null;
  /** The desk it sits under, the Workspace's or its project's. */
  deskId: string | null;
  status: EpicStatus;
  /** Its tasks' order, shared by everyone; a task not in it yet comes last. */
  taskIds: string[];
  createdAt: string;
  closedAt: string | null;
  /** The task it was turned from (EPICS.md, From a task), kept for making it a task again; null for one made as an epic. */
  fromTaskId: string | null;
  /** What that task waited on: its Waiting on line names them until they're done. */
  blockedByTaskIds: string[];
}

/** Turning a task into an epic: what the confirm settled (EPICS.md, From a task). */
/** A spot to drop a task at: before or after another, or last (null). */
export type TaskSpot = { before: string } | { after: string } | null;

/** Moving a Workspace Project's task (LIST.md, Moving a task): where to, which spot, and the deadline pop-up's answer. */
export interface MoveTaskInput {
  place: string;
  spot: TaskSpot;
  /** A new deadline, or null to take it off; left out keeps it. */
  deadline?: string | null;
  /** A card dropped on a Kanban column: its new open status, saved with the place in one go. */
  status?: TaskStatus;
  /** Undo only: the status to put back, in the place as given, telling no one. */
  undoStatus?: TaskStatus;
  /** Undo only: takes off the Lead the move gave a task that had none. */
  undoLead?: boolean;
}

export interface MovedTask {
  task: Task;
  /** The place's order as saved, when the task took a spot. */
  order: { place: string; taskIds: string[] } | null;
}

export interface EpicFromTaskInput {
  projectId: string;
  taskId: string;
  name: string;
  description: string | null;
  ownerUserId: string;
}

export type EpicInput = Partial<Pick<Epic, "name" | "description" | "ownerUserId" | "projectId" | "deskId" | "status">>;

/** A Workspace's epics, and the shared order of the epics in each place: "project:<id>", "desk:<id>" or "workspace". */
export interface WorkspaceEpics {
  epics: Epic[];
  orders: Record<string, string[]>;
}

/** One of a Workspace's sprints that has a goal (SPRINTS.md). */
export interface SprintGoal {
  /** The sprint's first day. */
  startDate: string;
  goal: string;
}

/** One sprint as a Workspace Project plans it (LIST.md, Who plans what): its own goal, and whether its team has planned it. */
export interface ProjectSprint {
  /** The sprint's first day, on its Workspace's calendar. */
  startDate: string;
  goal: string | null;
  planned: boolean;
  plannedBy: string | null;
  plannedAt: string | null;
  /** The day planning finished, on the calendar of whoever finished it; null for one planned before it was kept. */
  plannedOn: string | null;
  teamApproved: boolean;
}

/** A Workspace Project's shared orders (LIST.md, Order): place ("sprint:<first day>", "backlog", …) to task ids, top first. */
export type PlaceOrders = Record<string, string[]>;

/** The fields a client sends to create an Area. */
export type AreaInput = Pick<Area, "name" | "kind" | "defaultPriorityLevelId">;

/** The fields a client sends to create a project. */
export type ProjectInput = Pick<Project, "name" | "areaIds"> & { shared?: boolean; workspaceId?: string };

/** The fields a client may change on a project; settings only on a shared one. */
export type ProjectUpdate = Partial<Pick<Project, "name" | "areaIds" | "priorityLevelId"> & SharedProjectSettings>;

/** Someone on a shared Project or Workspace. */
export interface ProjectMember {
  userId: string;
  /** "none": a Workspace member given no access to this Project (PERMISSIONS.md). */
  role: ProjectRole | "none";
  /**
   * On a Project in a Workspace: their Workspace role, when they have one.
   * Set alongside a Project role of their own, which then replaces it there.
   */
  workspaceRole?: ProjectRole | null;
  email: string | null;
  displayName: string | null;
  joinedAt: string | null;
  /** On a Project's list: on it directly, or reaching it through its Workspace (managed there). */
  via: "project" | "workspace";
  /** On a Workspace's list: the only Projects it gives them, or null for all (COLLABORATION.md). */
  projectIds?: string[] | null;
  /** On a Workspace's list: the only desks they see, its own and its Projects', or null for all (DESKS.md). */
  deskIds?: string[] | null;
  /** On a Project's list: invited by email and not joined yet, so tasks can be theirs already; their userId is `invite:<email>`. */
  pending?: boolean;
}

/** Anyone with the link joins with this role; never owner (or manager, who can invite). */
export type InviteLinkRole = Exclude<ProjectRole, "owner" | "manager">;

/** An invite sent to an email; whoever signs in with that email joins (COLLABORATION.md, Joining). */
export interface EmailInvite {
  email: string;
  role: ProjectRole;
  invitedBy: string;
  invitedAt: string;
  /** False when the email couldn't be sent; the invite still works. */
  emailed: boolean;
  /** For a Workspace, the only Projects they'll get; null for all. */
  projectIds: string[] | null;
  /** For a Workspace, the only desks they'll see; null for all. */
  deskIds: string[] | null;
}

/** Something the caller joined on signing in, through an email invite. */
export interface ClaimedInvite {
  kind: "project" | "workspace";
  id: string;
  name: string;
  role: ProjectRole;
}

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
  /** An archived chat transcript (SPACES.md): it can be moved or deleted, not edited. */
  readOnly?: boolean;
  /** A file's type, size in bytes, and whether its upload has arrived. */
  mimeType?: string;
  size?: number;
  uploadState?: "uploading" | "ready";
  /** A desk's report (DESKS.md, How it works): a note its manager wrote. */
  report?: DeskReport;
}

/** What a desk's report records besides its text: its summary points, what it read, and what it cost. */
export interface DeskReport {
  deskId: string;
  /** Each point with the document or task it came from, when it names one. */
  summary: { text: string; sourceId: string | null }[];
  /** A web page's id is its URL, with its title (DESKS.md, Outside research). */
  sources: { kind: "document" | "task" | "web"; id: string; title?: string }[];
  /** The AI jobs its reply used; null on the asker's own key or the local model, which cost none. */
  jobsUsed: number | null;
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

/** What the API shows of a person's own Anthropic key: its last 4 characters, or null with none (PRICING.md). */
export interface OwnKey {
  last4: string | null;
}

/** A person's AI jobs this month (PRICING.md, AI jobs); `month` is yyyy-mm, UTC. */
export interface ManagerJobs {
  month: string;
  used: number;
  limit: number;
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
  /** A desk's chat (DESKS.md), listed only on its desk; null for the space's own. */
  deskId: string | null;
  createdAt: string;
  lastMessageAt: string;
}

/**
 * Something the manager did in a reply (AI-MANAGER.md, What the manager
 * changes): a task, note or Project it made, or a tracker row it added or
 * changed, or a tracker it imported.
 */
export interface ManagerAction {
  kind: "task" | "task_update" | "note" | "note_append" | "report" | "report_attach" | "folder" | "move" | "unzip" | "project" | "area" | "workspace" | "tracker_row" | "tracker_import";
  /**
   * A task: name, description?, deadline?, importance?, assigneeEmail?,
   * estimatedCost?, costUnknown? (1 when its cost is unknown),
   * projectId? (on a Workspace). A change to a task: name (the task's,
   * before), changes (in words), projectId?. A note: name, body, folderId?. Text added
   * to a note (team chat's "Chat notes"): name, added. A folder:
   * name, parentName?. A move: name, folderName (null for the top). An
   * unzip: name (the zip's), folderName, files (how many). A Project:
   * name, personal? (1 for a personal project). An Area or Workspace
   * (from Home): name.
   * A tracker row: tab, name, change ("added" or "updated"), projectId? (a
   * Workspace Project's tracker). A tracker import: document, rows,
   * projectId?.
   */
  fields: Record<string, string | number | undefined>;
  /** Where it was done, when Home's manager did it in another space ("project:<id>"); its own space otherwise. */
  where?: string;
  /** That space's name, to show with it. */
  whereName?: string;
  /**
   * done, or undone after someone undid it. proposed: waiting for the
   * person's OK (Home's manager asks before changing other spaces, HOME.md;
   * old replies also have proposals from before managers made changes
   * themselves, which can't be approved). declined: they said no.
   */
  status: "proposed" | "done" | "undone" | "declined";
  /** A proposal the person can approve now. */
  approvable?: boolean;
  /** The task, note, Project or tracker row it made or changed. */
  resultId?: string;
  /** Whose request it was done for (or who confirmed it). */
  confirmedBy?: string;
  /** Whether Undo can reverse it (a tracker import can't be). */
  undoable: boolean;
}

/** A file or note someone attached to a question; it lives in the space's Documents. */
export interface ManagerAttachment {
  id: string;
  name: string;
}

/** A question for the manager: text, documents from the space's Documents, or both. */
export interface ManagerQuestion {
  text?: string;
  attachmentIds?: string[];
  /** Starts the chat with a desk's manager (DESKS.md); only when starting one. */
  deskId?: string;
}

export interface ManagerMessage {
  id: string;
  role: "user" | "manager";
  /** Who asked; null on the manager's replies. */
  sentBy: string | null;
  /** On a reply, who asked for it: the one person who confirms its changes (AI-MANAGER.md, Confirming changes). */
  askedBy: string | null;
  text: string;
  /** Documents attached to a question. */
  attachments: ManagerAttachment[];
  /** Which engine a reply is for, and the model that wrote it. */
  engine: ManagerEngine | null;
  model: string | null;
  /** A reply's progress; null on people's messages. */
  replyState: "queued" | "working" | "done" | "failed" | null;
  /** The AI jobs a Claude reply counted (PRICING.md, AI jobs); null when it counted none. */
  jobsUsed: number | null;
  actions: ManagerAction[];
  createdAt: string;
}

// ---- Project trackers (TRACKER.md) ----

/**
 * A tracker holds everything on the table for a client: the work it puts
 * on (Programs), what it has to get done internally (Operations), and what
 * it owns or has been promised (Assets).
 */
export const TRACKER_TABS = ["programs", "assets"] as const;
export type TrackerTab = (typeof TRACKER_TABS)[number];

/**
 * `questions` cells hold what only the client can answer, shown in bold
 * red caps; `currency` cells hold an amount (or, while it's unknown, the
 * ask in caps); `ownership` is Owned or Promised.
 */
export type TrackerColumnKind = "text" | "questions" | "currency" | "ownership";

export interface TrackerColumn {
  id: string;
  label: string;
  kind: TrackerColumnKind;
}

export const OWNERSHIP_OPTIONS = ["Owned", "Promised"] as const;

export interface TrackerTabTemplate {
  label: string;
  /** What belongs on the tab. */
  about: string;
  columns: TrackerColumn[];
  /** The columns of a section led by someone else (e.g. "Led by PIN"), when the tab has one. */
  ledByColumns?: TrackerColumn[];
}

const text = (id: string, label: string): TrackerColumn => ({ id, label, kind: "text" });
const NAME = text("name", "Name");
const QUESTIONS: TrackerColumn = { id: "questions", label: "Q's to fill in", kind: "questions" };

/** The tracker template: its tabs and their columns, in order (modeled on MAF's). */
export const TRACKER_TEMPLATE: Record<TrackerTab, TrackerTabTemplate> = {
  programs: {
    label: "Programs",
    about: "The work the organization puts on, commissions or funds. One row per project.",
    columns: [
      NAME,
      QUESTIONS,
      text("description", "Description"),
      text("people", "People involved"),
      text("fundingNeeded", "Funding needed"),
      text("potentialReturn", "Potential return"),
      text("deadlines", "Deadlines"),
      text("notes", "Notes"),
    ],
    ledByColumns: [
      NAME,
      text("progressNotes", "Progress notes"),
      text("description", "Description"),
      text("people", "People involved"),
      text("fundingNeeded", "Funding needed"),
      text("potentialReturn", "Potential return"),
      text("deadlines", "Deadlines"),
      text("notes", "Notes"),
    ],
  },
  assets: {
    label: "Assets",
    about: "Everything the organization owns or has been promised. Owned only once the transfer is documented.",
    columns: [
      { ...NAME, label: "Asset" },
      QUESTIONS,
      text("assetType", "Asset type"),
      { id: "value", label: "Value", kind: "currency" },
      text("source", "Source"),
      { id: "ownership", label: "Owned or promised", kind: "ownership" },
      text("notes", "Notes"),
    ],
  },
};

/**
 * The tab trackers had for internal work before to-dos moved to the task
 * list (TRACKER.md). Rows still on it can only be moved to tasks or deleted.
 */
export const RETIRED_TRACKER_TAB = "operations";

export interface TrackerRow {
  id: string;
  tab: TrackerTab | typeof RETIRED_TRACKER_TAB;
  /** Who leads it when it isn't the client (e.g. "PIN"); null for the client's own. */
  ledBy: string | null;
  /** Order within its tab and section, lowest first. */
  position: number;
  /** By column id; a missing column is blank. */
  cells: Record<string, string>;
  /** The client's reply to the row's questions, for the PM agent to fold in. */
  clientAnswer: string | null;
  /** The task made from this row, if any. */
  taskId: string | null;
  updatedAt: string;
  updatedBy: string;
}

export type TrackerRowInput = Partial<Pick<TrackerRow, "tab" | "ledBy" | "position" | "cells" | "clientAnswer" | "taskId">>;

/** Someone's own Claude, connected to What's Next (AGENT.md, Claude connector). */
export interface ClaudeConnection {
  id: string;
  /** The name the app gave itself when it registered, like "Claude". */
  clientName: string;
  createdAt: string;
  lastUsedAt: string | null;
}

/** What a connecting app asks for, carried from its sign-in request to the approve screen. */
export interface ConnectRequest {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  state?: string;
}

/** Money in or out (BUDGETS.md). */
export const BUDGET_LINE_KINDS = ["income", "expense"] as const;
export type BudgetLineKind = (typeof BUDGET_LINE_KINDS)[number];

/**
 * A standing area of research inside one Workspace or project (DESKS.md),
 * with its own manager: Trust formation for MAF, Accounting for PMI.
 */
export interface Desk {
  id: string;
  name: string;
  /** What it covers, which steers its manager and decides what counts as a gap. */
  covers: string;
  space: { kind: "workspace" | "project"; id: string };
  /** Its folder in Documents › Desks, where its reports go; null once someone deletes it. */
  folderId: string | null;
  /** Its open tasks the person sees. */
  openTasks: number;
  /** What its last gap check found (DESKS.md, How it works), and when; null before the first. */
  gaps: DeskGap[];
  gapsCheckedAt: string | null;
  /** Its gaps not yet handled: the card's "open questions". */
  openQuestions: number;
  /** Its Workspace's people who aren't on it can see it on their profile and ask to join (PERMISSIONS.md, Profiles). */
  joinable: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

/** Something a desk covers with nothing written on it (research) or nothing planned for it (task). */
export interface DeskGap {
  id: string;
  text: string;
  kind: "research" | "task";
  /** When someone chose Research it or Add a task for it. */
  handledAt: string | null;
}

export type DeskInput = Partial<Pick<Desk, "name" | "covers" | "joinable">>;

/** A Project or desk in a Workspace that someone can ask to join (PERMISSIONS.md, Profiles). */
export interface JoinTarget {
  kind: "project" | "desk";
  id: string;
  name: string;
  /** For a desk, the Project or Workspace it's in. */
  spaceName: string;
}

/** What someone has on a Workspace, for their profile: role, limits, and what they can ask to join. */
export interface MyWorkspaceAccess {
  role: ProjectRole;
  /** The Projects they're limited to; null for all of them. */
  projectIds: string[] | null;
  /** The desks they're limited to; null for all of them. */
  deskIds: string[] | null;
  /** Projects and desks marked "anyone can ask to join" that they aren't on. */
  joinable: JoinTarget[];
  /** Those they've asked to join, waiting on an owner or Manager. */
  requested: JoinTarget[];
}

/** Someone asking to join a Project or desk, as owners and Managers see it in People. */
export interface AccessRequest {
  userId: string;
  /** Their name, or their email when they have none. */
  name: string;
  target: JoinTarget;
  requestedAt: string;
}

/**
 * A date something has to be done by, in a Workspace, Project or Area
 * (DEADLINES.md), linked to the tasks that lead up to it. Linking never
 * changes a task's due date.
 */
export interface Deadline {
  id: string;
  name: string;
  /** YYYY-MM-DD. */
  date: string;
  /** What has to be true by then. */
  description: string | null;
  /** The space it belongs to. */
  space: { kind: "area" | "project" | "workspace"; id: string };
  /** Its linked tasks, in the order they were linked. */
  links: DeadlineLink[];
  /** Tasks the manager's matching thought might also fit, not linked (DEADLINES.md, Matching). */
  suggestions: string[];
  /** The manager checking for matching tasks: in AWS now, or queued for the space's Mac; null when it isn't. */
  matching: "working" | "queued" | null;
  /** When the manager last checked, or null if it never has. */
  matchedAt: string | null;
  /** The tracker's Programs row it was made from (DEADLINES.md, From the tracker), or null. */
  trackerRowId: string | null;
}

export interface DeadlineLink {
  taskId: string;
  /** Linked by the manager's matching, or by a person. */
  source: "auto" | "manual";
  linkedBy: string;
  linkedAt: string;
}

/** trackerRowId is set only when it's made, from the tracker. */
export type DeadlineInput = Partial<Pick<Deadline, "name" | "date" | "description">> & { trackerRowId?: string };

/** A deadline as a calendar shows it: no links; on Home, with its space's name. */
export type CalendarDeadline = Pick<Deadline, "id" | "name" | "date" | "space"> & { spaceName?: string };

/** One line of a space's or program's budget. */
export interface BudgetLine {
  id: string;
  kind: BudgetLineKind;
  category: string;
  budgeted: number;
  /** Null until there's an actual figure. */
  actual: number | null;
  notes: string | null;
  /** The program it's for, or null for the space's own. */
  programId: string | null;
  position: number;
}

export type BudgetLineInput = Partial<Pick<BudgetLine, "kind" | "category" | "budgeted" | "actual" | "notes" | "programId" | "position">>;

export interface BudgetAmounts {
  budgeted: number;
  actual: number;
}

/** Income and expenses, budgeted and actual. Task costs count as expenses. */
export interface BudgetTotals {
  income: BudgetAmounts;
  expense: BudgetAmounts;
}

/** Something under a budget whose total adds into it: a program, Project or task; on Home, an Area or Workspace too. */
export interface BudgetPart {
  kind: "program" | "project" | "task" | "area" | "workspace";
  id: string;
  name: string;
  totals: BudgetTotals;
}

/** Where a line sits, for the Budget page's "Where" column. */
export interface BudgetPlace {
  kind: "area" | "project" | "workspace" | "program";
  id: string;
  name: string;
}

/**
 * One line of a budget, or one costed task, anywhere under it, with where
 * it sits: the rows of the Budget page's Income and Expenses tables.
 */
export interface PlacedBudgetLine {
  kind: BudgetLineKind;
  category: string;
  budgeted: number;
  actual: number | null;
  where: BudgetPlace;
  /** Set when the row is a task's costs rather than a budget line. */
  taskId?: string;
  /** A task whose cost isn't known yet: no amounts, a question to answer. */
  costUnknown?: boolean;
}

/**
 * A dashboard's budget: its own lines, the parts under it, and everything
 * added up (BUDGETS.md, Adding up).
 */
export interface Budget {
  lines: BudgetLine[];
  parts: BudgetPart[];
  total: BudgetTotals;
  /** Every line and costed task under it, its own included, with where each sits. */
  placed: PlacedBudgetLine[];
}

// ---- Team chat (CHAT.md) ----

/** A message in #general or a private chat. Its id sorts by time. */
export interface ChatMessage {
  id: string;
  /** A user id. */
  sentBy: string;
  text: string;
  /** The people it @mentions, by user id. */
  mentions: string[];
  createdAt: string;
  editedAt: string | null;
  /** Deleted messages keep their place, with no text. */
  deleted: boolean;
  /** What the manager did on a pass through #general, which anyone can undo for a day (CHAT.md); on its messages only. */
  report?: ChatReport;
}

/** The manager's sender id on its own messages in #general. */
export const CHAT_MANAGER_ID = "manager";

/** Which of the manager's proposed changes a Do it or Skip is about: one, by its place, or every one still waiting. */
export type ManagerChoice = { index: number } | { all: true };

export interface ChatReport {
  actions: ManagerAction[];
  /** Who confirms its proposals (AI-MANAGER.md, Confirming changes); none on reports from before confirming. */
  askedBy?: string;
  /** Until when Undo works, as an ISO time. */
  undoUntil: string;
  undone: boolean;
}

/** What the caller hasn't read in a conversation. */
export interface ChatUnread {
  /** Messages from others since the caller's read mark. */
  unread: number;
  /** Those that @mention the caller. */
  mentions: number;
}

/** A Workspace's channel: just #general for now. */
/** How much of a chat notifies a person (CHAT.md, Notifications): Slack's three levels. */
export const NOTIFY_LEVELS = ["all", "mentions", "muted"] as const;
export type NotifyLevel = (typeof NOTIFY_LEVELS)[number];

export interface ChatChannel extends ChatUnread {
  id: string;
  name: string;
  /** The AI switch (CHAT.md): while on, the manager reads it, and the apps say it isn't private. On unless turned off. */
  ai: boolean;
  /** What notifies the caller: @mentions and the manager's reports unless they choose otherwise. */
  notify: NotifyLevel;
}

/** A private chat between two or more people on a Workspace; two is a direct message. */
export interface PrivateChat extends ChatUnread {
  id: string;
  workspaceId: string;
  memberIds: string[];
  lastMessageAt: string;
  /** The AI switch: off until someone in the chat turns it on. */
  ai: boolean;
  /** What notifies the caller: every message unless they choose otherwise. */
  notify: NotifyLevel;
}
