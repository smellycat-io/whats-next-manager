import type {
  MoveTaskInput,
  MovedTask,
  AccessRequest,
  Area,
  AreaInput,
  ArchivedDocuments,
  Budget,
  BudgetLine,
  BudgetLineInput,
  CalendarDeadline,
  Deadline,
  Desk,
  DeskInput,
  DeadlineInput,
  JoinTarget,
  MyWorkspaceAccess,
  DeadlineLink,
  DriveItem,
  DriveItemInput,
  DriveItemUpdate,
  ManagerChat,
  ManagerEngine,
  ManagerChoice,
  ManagerMessage,
  NotifyLevel,
  ManagerQuestion,
  ChatChannel,
  ChatMessage,
  ManagerJobs,
  PrivateChat,
  OwnKey,
  ManagerSettings,
  Preview,
  Meeting,
  ClaimedInvite,
  ClaudeConnection,
  ConnectRequest,
  EmailInvite,
  InviteLink,
  InviteLinkRole,
  InvitePreview,
  JoinedByInvite,
  PriorityLevel,
  ArchivePeriod,
  Project,
  ProjectInput,
  ProjectMember,
  ProjectRole,
  ProjectUpdate,
  Task,
  TaskInput,
  UserSettings,
  TrackerRow,
  TrackerRowInput,
  TaskStatus,
  TaskUpdate,
  Workspace,
  WorkspaceMeetings,
  TaskOrders,
  SprintGoal,
  ProjectSprint,
  PlaceOrders,
  Epic,
  EpicFromTaskInput,
  EpicInput,
  WorkspaceEpics,
} from "life-dashboard-shared-types";
import { localToday } from "life-dashboard-task-rules";

/** A non-2xx response, carrying the backend's `{ message }` when it sent one. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** What the person sees when their sign-in can't be renewed; never the authorizer's own words. */
export const SESSION_ENDED_MESSAGE = "Your session ended. Sign in again";

/** A call turned away because the person's sign-in has ended and can't be renewed. */
export class SessionEndedError extends Error {
  constructor() {
    super(SESSION_ENDED_MESSAGE);
  }
}

/** The text to show a person for a failed call. */
export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** A shared Project or a Workspace, for the calls that work the same on both. */
export interface PeopleScope {
  kind: "project" | "workspace";
  id: string;
}

/** A space with Documents and a manager; the person's Home is { kind: "home", id: "me" } (HOME.md). */
export interface DriveSpace {
  kind: "area" | "project" | "workspace" | "home";
  id: string;
}

export interface TaskFilters {
  status?: TaskStatus;
  updatedSince?: string;
}

export interface ApiClientOptions {
  /** The env's API URL, e.g. the stack's `ApiUrl` output. */
  baseUrl: string;
  /** A current Cognito access token; the caller's auth layer refreshes it. */
  getAccessToken: () => Promise<string>;
  /**
   * A new access token, asked for when the API turns one away (401): the
   * auth layer can think a token good after it expired. Resolves null when
   * the session can't be renewed. Leave out to never retry.
   */
  refreshAccessToken?: () => Promise<string | null>;
  fetch?: typeof fetch;
  /** The waits before each retry of a read the API was too busy for. */
  retryDelaysMs?: number[];
  /** The person's own day, sent with every call (LIST.md: a sprint ends at their midnight, not the server's). The device's by default. */
  today?: () => string;
}

/** A read is tried twice more, after 0.3 s and then 1 s. */
const READ_RETRY_DELAYS_MS = [300, 1000];
/**
 * What a busy API answers: the account's Lambda limit turns calls away as a
 * 500 or 429 from API Gateway, and 502–504 mean the same.
 */
const BUSY_STATUSES = new Set([429, 500, 502, 503, 504]);

/** Typed calls to the What's Next API, one method per endpoint a client uses. */
export class ApiClient {
  private readonly baseUrl: string;
  private readonly getAccessToken: () => Promise<string>;
  private readonly refreshAccessToken?: () => Promise<string | null>;
  /** The refresh under way, shared by every call turned away meanwhile. */
  private refreshing: Promise<string | null> | null = null;
  private readonly sessionEndedListeners = new Set<() => void>();
  private readonly fetchImpl: typeof fetch;
  private readonly retryDelaysMs: number[];
  private readonly today: () => string;

  constructor(options: ApiClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.getAccessToken = options.getAccessToken;
    this.refreshAccessToken = options.refreshAccessToken;
    // Bound so a bare `fetch` keeps its window receiver in the browser.
    this.fetchImpl = options.fetch ?? fetch.bind(globalThis);
    this.retryDelaysMs = options.retryDelaysMs ?? READ_RETRY_DELAYS_MS;
    this.today = options.today ?? (() => localToday());
  }

  listTasks(filters: TaskFilters = {}): Promise<Task[]> {
    return this.request("GET", `/tasks${queryString(filters)}`);
  }

  // Task calls take `sharedProjectId` for a task in a shared Project, which
  // lives under that Project's own routes; leave it out for personal tasks.

  createTask(fields: TaskInput & { name: string }, sharedProjectId?: string): Promise<Task> {
    return this.request("POST", tasksPath(sharedProjectId), fields);
  }

  updateTask(id: string, fields: TaskInput, sharedProjectId?: string): Promise<Task> {
    return this.request("PUT", tasksPath(sharedProjectId, id), fields);
  }

  /** Deletes the task and its progress log. */
  deleteTask(id: string, sharedProjectId?: string): Promise<void> {
    return this.request("DELETE", tasksPath(sharedProjectId, id));
  }

  listTaskUpdates(taskId: string, sharedProjectId?: string): Promise<TaskUpdate[]> {
    return this.request("GET", `${tasksPath(sharedProjectId, taskId)}/updates`);
  }

  /** Comments (COLLABORATION.md, Task comments): anyone who sees the task adds one; only its writer changes it. */
  addTaskComment(taskId: string, text: string, sharedProjectId?: string): Promise<TaskUpdate> {
    return this.request("POST", `${tasksPath(sharedProjectId, taskId)}/comments`, { text });
  }

  editTaskComment(taskId: string, commentId: string, text: string, sharedProjectId?: string): Promise<TaskUpdate> {
    return this.request("PUT", `${tasksPath(sharedProjectId, taskId)}/comments/${encodeURIComponent(commentId)}`, { text });
  }

  deleteTaskComment(taskId: string, commentId: string, sharedProjectId?: string): Promise<void> {
    return this.request("DELETE", `${tasksPath(sharedProjectId, taskId)}/comments/${encodeURIComponent(commentId)}`);
  }

  /** Do it or Skip on what the manager suggested in its answer to @manager. */
  decideTaskComment(taskId: string, commentId: string, choice: ManagerChoice, doIt: boolean, sharedProjectId?: string): Promise<TaskUpdate> {
    return this.request("POST", `${tasksPath(sharedProjectId, taskId)}/comments/${encodeURIComponent(commentId)}/${doIt ? "approve" : "decline"}`, choice);
  }

  /** Undo on a change the task's log noted, such as its epic (EPICS.md). */
  undoTaskChange(taskId: string, updateId: string, sharedProjectId?: string): Promise<TaskUpdate> {
    return this.request("POST", `${tasksPath(sharedProjectId, taskId)}/updates/${encodeURIComponent(updateId)}/undo`);
  }

  undoTaskCommentAction(taskId: string, commentId: string, index: number, sharedProjectId?: string): Promise<TaskUpdate> {
    return this.request("POST", `${tasksPath(sharedProjectId, taskId)}/comments/${encodeURIComponent(commentId)}/undo`, { index });
  }

  /** Every task in a shared Project. */
  listProjectTasks(projectId: string): Promise<Task[]> {
    return this.request("GET", tasksPath(projectId));
  }

  /**
   * The shared tasks that reach the user across their Projects, each on
   * their own ladder.
   */
  listMyTasks(): Promise<Task[]> {
    return this.request("GET", "/tasks/mine");
  }

  /** The person's Areas; archived ones too when `archived` is true. */
  listAreas({ archived = false } = {}): Promise<Area[]> {
    return this.request("GET", archived ? "/areas?archived=true" : "/areas");
  }

  createArea(fields: AreaInput): Promise<Area> {
    return this.request("POST", "/areas", fields);
  }

  /** Renames an Area, or changes its kind or default priority level. */
  updateArea(id: string, fields: Partial<AreaInput>): Promise<Area> {
    return this.request("PUT", `/areas/${encodeURIComponent(id)}`, fields);
  }

  /** Hides an Area and the tasks filed only under it; its Documents stay or move to Home's. */
  archiveArea(id: string, documents: ArchivedDocuments): Promise<Area> {
    return this.request("POST", `/areas/${encodeURIComponent(id)}/archive`, { documents });
  }

  restoreArea(id: string): Promise<Area> {
    return this.request("POST", `/areas/${encodeURIComponent(id)}/restore`);
  }

  listProjects(): Promise<Project[]> {
    return this.request("GET", "/projects");
  }

  createProject(fields: ProjectInput): Promise<Project> {
    return this.request("POST", "/projects", fields);
  }

  updateProject(id: string, fields: ProjectUpdate): Promise<Project> {
    return this.request("PUT", projectPath(id), fields);
  }

  /**
   * Deletes a project and its tasks. A shared Project takes its owner; a
   * personal one is refused while it has contracts or logged time.
   */
  deleteProject(id: string): Promise<void> {
    return this.request("DELETE", projectPath(id));
  }

  /** Moves a personal project into its own space and makes it shared, in a Workspace if one is given. */
  shareProject(id: string, workspaceId?: string): Promise<Project> {
    return this.request("POST", projectPath(id, "/share"), workspaceId ? { workspaceId } : undefined);
  }

  /** Puts a shared Project that's in no Workspace into one; its owner does. */
  moveProjectIntoWorkspace(id: string, workspaceId: string): Promise<Project> {
    return this.request("POST", projectPath(id, "/workspace"), { workspaceId });
  }

  /** Turns a project in no Workspace into a Workspace of the same name, holding it as its first Project (SPACES.md). */
  makeProjectAWorkspace(id: string): Promise<Workspace> {
    return this.request("POST", projectPath(id, "/make-workspace"));
  }

  /** Turns a Workspace with no Projects into a shared Project of the same name; its chats are archived as transcripts (SPACES.md). */
  makeWorkspaceAProject(id: string): Promise<Project> {
    return this.request("POST", workspacePath(id, "/make-project"));
  }

  /** Turns a project in no Workspace into an Area; everyone else leaves it (SPACES.md). */
  makeProjectAnArea(id: string): Promise<Area> {
    return this.request("POST", projectPath(id, "/make-area"));
  }

  /** Turns a Workspace into an Area; everyone else leaves it, and its Projects stay shared, filed under the Area (SPACES.md). */
  makeWorkspaceAnArea(id: string): Promise<Area> {
    return this.request("POST", workspacePath(id, "/make-area"));
  }

  /** Makes a shared Project personal again, once its owner is the only one on it. */
  unshareProject(id: string): Promise<Project> {
    return this.request("POST", projectPath(id, "/unshare"));
  }

  // People and invite links work the same on a shared Project and a
  // Workspace, so these take which one as a PeopleScope.

  /** The caller's own order for each list they've reordered (ARCHITECTURE.md, Reordering by hand). */
  listTaskOrders(): Promise<TaskOrders> {
    return this.request("GET", "/task-orders");
  }

  /** Saves the caller's order for one list; only they see it. */
  saveTaskOrder(listKey: string, taskIds: string[]): Promise<{ listKey: string; taskIds: string[] }> {
    return this.request("PUT", `/task-orders/${encodeURIComponent(listKey)}`, { taskIds });
  }

  /**
   * On a Project, also lists its Workspace's people (`via: "workspace"`),
   * and with `withInvited` those invited who haven't joined (`pending`),
   * who can already lead or be Involved in tasks.
   */
  listMembers(scope: PeopleScope, { withInvited = false }: { withInvited?: boolean } = {}): Promise<ProjectMember[]> {
    return this.request("GET", scopePath(scope, withInvited ? "/members?withInvited=1" : "/members"));
  }

  /** On a Project, also gives a Workspace member a role of their own there, or "none" (PERMISSIONS.md). */
  changeMemberRole(scope: PeopleScope, userId: string, role: ProjectRole | "none"): Promise<ProjectMember> {
    return this.request("PUT", scopePath(scope, `/members/${encodeURIComponent(userId)}`), { role });
  }

  /** An owner removing someone, or the caller leaving. */
  removeMember(scope: PeopleScope, userId: string): Promise<void> {
    return this.request("DELETE", scopePath(scope, `/members/${encodeURIComponent(userId)}`));
  }

  listEmailInvites(scope: PeopleScope): Promise<EmailInvite[]> {
    return this.request("GET", scopePath(scope, "/members/invites"));
  }

  /** Invites an email and emails them; whoever signs in with it joins. */
  /** For a Workspace, `projectIds` and `deskIds` limit them to those Projects and desks; null gives them all. */
  inviteByEmail(scope: PeopleScope, email: string, role: ProjectRole, projectIds: string[] | null = null, deskIds: string[] | null = null): Promise<EmailInvite> {
    return this.request("POST", scopePath(scope, "/members/invites"), { email, role, projectIds, deskIds });
  }

  /** Limits a Workspace member to some of its Projects, or with null gives them all (COLLABORATION.md). */
  /** Limits a Workspace member to some of its desks (its own and its Projects'); null gives them all. */
  limitToDesks(workspaceId: string, userId: string, deskIds: string[] | null): Promise<ProjectMember> {
    return this.request("PUT", scopePath({ kind: "workspace", id: workspaceId }, `/members/${encodeURIComponent(userId)}/desks`), { deskIds });
  }

  // Profiles and asking to join (PERMISSIONS.md, Profiles)

  /** The caller's role and limits on a Workspace, and what they can ask to join. */
  myWorkspaceAccess(workspaceId: string): Promise<MyWorkspaceAccess> {
    return this.request("GET", scopePath({ kind: "workspace", id: workspaceId }, "/me"));
  }

  askToJoin(workspaceId: string, target: Pick<JoinTarget, "kind" | "id">): Promise<MyWorkspaceAccess> {
    return this.request("POST", scopePath({ kind: "workspace", id: workspaceId }, "/access-requests"), { kind: target.kind, id: target.id });
  }

  /** A Workspace's open requests to join; for its owners and Managers. */
  accessRequests(workspaceId: string): Promise<AccessRequest[]> {
    return this.request("GET", scopePath({ kind: "workspace", id: workspaceId }, "/access-requests"));
  }

  decideAccessRequest(workspaceId: string, request: Pick<AccessRequest, "userId" | "target">, approve: boolean): Promise<void> {
    const body = { userId: request.userId, kind: request.target.kind, id: request.target.id };
    return this.request("POST", scopePath({ kind: "workspace", id: workspaceId }, `/access-requests/${approve ? "approve" : "decline"}`), body);
  }

  limitToProjects(workspaceId: string, userId: string, projectIds: string[] | null): Promise<ProjectMember> {
    return this.request("PUT", scopePath({ kind: "workspace", id: workspaceId }, `/members/${encodeURIComponent(userId)}/projects`), { projectIds });
  }

  withdrawEmailInvite(scope: PeopleScope, email: string): Promise<void> {
    return this.request("DELETE", scopePath(scope, `/members/invites/${encodeURIComponent(email)}`));
  }

  listInviteLinks(scope: PeopleScope): Promise<InviteLink[]> {
    return this.request("GET", scopePath(scope, "/invite-links"));
  }

  createInviteLink(scope: PeopleScope, fields: { role: InviteLinkRole; expiresAt?: string }): Promise<InviteLink> {
    return this.request("POST", scopePath(scope, "/invite-links"), fields);
  }

  revokeInviteLink(scope: PeopleScope, linkId: string): Promise<void> {
    return this.request("DELETE", scopePath(scope, `/invite-links/${encodeURIComponent(linkId)}`));
  }

  /** A Workspace's Projects, by name. */
  listWorkspaceProjects(workspaceId: string): Promise<{ id: string; name: string }[]> {
    return this.request("GET", workspacePath(workspaceId, "/projects"));
  }

  /** A Workspace's sprint goals for sprints starting from `from` to `to`, both included (SPRINTS.md). */
  listSprintGoals(workspaceId: string, from: string, to: string): Promise<SprintGoal[]> {
    return this.request("GET", workspacePath(workspaceId, `/sprints?from=${from}&to=${to}`));
  }

  /** A Workspace Project's sprints starting from `from` to `to` that have a goal or planning (LIST.md, Who plans what). */
  listProjectSprints(projectId: string, from: string, to: string): Promise<ProjectSprint[]> {
    return this.request("GET", projectPath(projectId, `/sprints?from=${from}&to=${to}`));
  }

  /** Sets a Workspace Project's goal for one sprint, by its first day; a blank goal clears it. Anyone who can edit its tasks. */
  saveProjectSprintGoal(projectId: string, startDate: string, goal: string): Promise<ProjectSprint> {
    return this.request("PUT", projectPath(projectId, `/sprints/${startDate}`), { goal });
  }

  /** Finishes planning a Project's sprint, with the team's approval, or undoes it (SPRINT-PLANNING.md, Finishing planning). */
  /** `plannedOn` is the planner's own day, which says whether the sprint was planned early. */
  saveSprintPlanning(projectId: string, startDate: string, planned: boolean, plannedOn: string): Promise<ProjectSprint> {
    return this.request("PUT", projectPath(projectId, `/sprints/${startDate}/planning`), planned ? { planned, teamApproved: true, plannedOn } : { planned });
  }

  /** A Workspace Project's shared order of each place's tasks (LIST.md, Order). */
  listPlaceOrders(projectId: string): Promise<PlaceOrders> {
    return this.request("GET", projectPath(projectId, "/place-orders"));
  }

  /** Moves a Workspace Project's task to a place and spot (LIST.md, Moving a task), over the team's order as it's stored. */
  moveTask(projectId: string, taskId: string, move: MoveTaskInput): Promise<MovedTask> {
    return this.request("POST", projectPath(projectId, `/tasks/${encodeURIComponent(taskId)}/move`), move);
  }

  /** A Workspace's epics the caller can see, and each place's shared order of them (EPICS.md). */
  listEpics(workspaceId: string): Promise<WorkspaceEpics> {
    return this.request("GET", workspacePath(workspaceId, "/epics"));
  }

  /** Makes an epic; Owners and Managers only. */
  createEpic(workspaceId: string, fields: EpicInput & Pick<Epic, "name" | "ownerUserId">): Promise<Epic> {
    return this.request("POST", workspacePath(workspaceId, "/epics"), fields);
  }

  /** Changes, closes or reopens an epic; null clears its description, Project or desk. */
  updateEpic(workspaceId: string, epicId: string, fields: EpicInput): Promise<Epic> {
    return this.request("PATCH", workspacePath(workspaceId, `/epics/${encodeURIComponent(epicId)}`), fields);
  }

  /** Deletes an epic; its tasks stay in their Projects, in no epic. Resolves to how many, and whether the task it was turned from went too. */
  deleteEpic(workspaceId: string, epicId: string): Promise<{ tasksLeft: number; taskDeleted: boolean }> {
    return this.request("DELETE", workspacePath(workspaceId, `/epics/${encodeURIComponent(epicId)}`));
  }

  /** Turns a Workspace Project's task into an epic (EPICS.md, From a task); Owners and Managers only. */
  convertTaskToEpic(workspaceId: string, fields: EpicFromTaskInput): Promise<Epic> {
    return this.request("POST", workspacePath(workspaceId, "/epics/from-task"), fields);
  }

  /** Undo, right after converting: the task back exactly as it was. Resolves to it. */
  undoTaskToEpic(workspaceId: string, epicId: string): Promise<Task> {
    return this.request("POST", workspacePath(workspaceId, `/epics/${encodeURIComponent(epicId)}/undo-from-task`));
  }

  /** "Make it a task again": the original back, with the epic's name, description and owner. Resolves to it. */
  makeEpicATask(workspaceId: string, epicId: string): Promise<Task> {
    return this.request("POST", workspacePath(workspaceId, `/epics/${encodeURIComponent(epicId)}/make-task`));
  }

  /** The comments of the task an epic was turned from, shown and added on the epic's page. */
  listEpicComments(workspaceId: string, epicId: string): Promise<TaskUpdate[]> {
    return this.request("GET", workspacePath(workspaceId, `/epics/${encodeURIComponent(epicId)}/comments`));
  }

  addEpicComment(workspaceId: string, epicId: string, text: string): Promise<TaskUpdate> {
    return this.request("POST", workspacePath(workspaceId, `/epics/${encodeURIComponent(epicId)}/comments`), { text });
  }

  editEpicComment(workspaceId: string, epicId: string, commentId: string, text: string): Promise<TaskUpdate> {
    return this.request("PUT", workspacePath(workspaceId, `/epics/${encodeURIComponent(epicId)}/comments/${encodeURIComponent(commentId)}`), { text });
  }

  deleteEpicComment(workspaceId: string, epicId: string, commentId: string): Promise<void> {
    return this.request("DELETE", workspacePath(workspaceId, `/epics/${encodeURIComponent(epicId)}/comments/${encodeURIComponent(commentId)}`));
  }

  /** Saves an epic's tasks in their shared order. */
  saveEpicTaskOrder(workspaceId: string, epicId: string, taskIds: string[]): Promise<Epic> {
    return this.request("PUT", workspacePath(workspaceId, `/epics/${encodeURIComponent(epicId)}/order`), { taskIds });
  }

  /** Saves the shared order of a place's epics: "project:<id>", "desk:<id>" or "workspace". */
  saveEpicOrder(workspaceId: string, place: string, epicIds: string[]): Promise<{ place: string; epicIds: string[] }> {
    return this.request("PUT", workspacePath(workspaceId, `/epics/orders/${encodeURIComponent(place)}`), { epicIds });
  }

  /** A Workspace's meetings, newest first, and the Google account they're made as. */
  listMeetings(workspaceId: string): Promise<WorkspaceMeetings> {
    return this.request("GET", workspacePath(workspaceId, "/meetings"));
  }

  /** Starts a Google Meet for a Workspace, optionally about one of its Projects. */
  startMeeting(workspaceId: string, fields: { title?: string; projectId?: string } = {}): Promise<Meeting> {
    return this.request("POST", workspacePath(workspaceId, "/meetings"), fields);
  }

  // A shared Project's or Workspace's project tracker (TRACKER.md).

  /** A space's deadlines, soonest first (DEADLINES.md). */
  /** Starts a desk's gap check (DESKS.md): a desk chat whose reply records what's missing. */
  checkDeskGaps(space: DriveSpace, deskId: string): Promise<{ chat: ManagerChat; messages: ManagerMessage[] }> {
    return this.request("POST", spacePath(space, `desks/${encodeURIComponent(deskId)}/gaps/check`));
  }

  /** Marks a gap handled, after Research it or Add a task. */
  handleDeskGap(space: DriveSpace, deskId: string, gapId: string): Promise<Desk> {
    return this.request("PUT", spacePath(space, `desks/${encodeURIComponent(deskId)}/gaps/${encodeURIComponent(gapId)}`), { handled: true });
  }

  /** A Workspace's or project's desks (DESKS.md). */
  desks(space: DriveSpace): Promise<Desk[]> {
    return this.request("GET", spacePath(space, "desks"));
  }

  addDesk(space: DriveSpace, fields: DeskInput): Promise<Desk> {
    return this.request("POST", spacePath(space, "desks"), fields);
  }

  updateDesk(space: DriveSpace, deskId: string, fields: DeskInput): Promise<Desk> {
    return this.request("PUT", spacePath(space, `desks/${encodeURIComponent(deskId)}`), fields);
  }

  /** Only once no task is on it; its reports stay in Documents. */
  deleteDesk(space: DriveSpace, deskId: string): Promise<void> {
    return this.request("DELETE", spacePath(space, `desks/${encodeURIComponent(deskId)}`));
  }

  deadlines(space: DriveSpace): Promise<Deadline[]> {
    return this.request("GET", spacePath(space, "deadlines"));
  }

  /** A dashboard calendar's deadlines: on Home every one the person sees, with its space's name; on a space its own. */
  calendarDeadlines(space: DriveSpace): Promise<CalendarDeadline[]> {
    return space.kind === "home" ? this.request("GET", "/homes/me/deadlines") : this.deadlines(space);
  }

  addDeadline(space: DriveSpace, fields: DeadlineInput): Promise<Deadline> {
    return this.request("POST", spacePath(space, "deadlines"), fields);
  }

  updateDeadline(space: DriveSpace, deadlineId: string, fields: DeadlineInput): Promise<Deadline> {
    return this.request("PUT", spacePath(space, "deadlines", encodeURIComponent(deadlineId)), fields);
  }

  deleteDeadline(space: DriveSpace, deadlineId: string): Promise<void> {
    return this.request("DELETE", spacePath(space, "deadlines", encodeURIComponent(deadlineId)));
  }

  /** Re-check matches: the manager looks for the deadline's tasks again. */
  recheckDeadline(space: DriveSpace, deadlineId: string): Promise<Deadline> {
    return this.request("POST", spacePath(space, "deadlines", `${encodeURIComponent(deadlineId)}/match`));
  }

  /** Links a task to a deadline by hand; also the Undo after an unlink. */
  linkToDeadline(space: DriveSpace, deadlineId: string, taskId: string): Promise<DeadlineLink> {
    return this.request("PUT", spacePath(space, "deadlines", `${encodeURIComponent(deadlineId)}/links/${encodeURIComponent(taskId)}`));
  }

  /** Unlinks a task; the manager's matching won't link it again. */
  unlinkFromDeadline(space: DriveSpace, deadlineId: string, taskId: string): Promise<void> {
    return this.request("DELETE", spacePath(space, "deadlines", `${encodeURIComponent(deadlineId)}/links/${encodeURIComponent(taskId)}`));
  }

  /** A dashboard's budget, added up (BUDGETS.md): the space's, or one of its programs'. */
  budget(space: DriveSpace, programId?: string): Promise<Budget> {
    return this.request("GET", `${spacePath(space, "budget")}${programId ? `?program=${encodeURIComponent(programId)}` : ""}`);
  }

  addBudgetLine(space: DriveSpace, line: BudgetLineInput): Promise<BudgetLine> {
    return this.request("POST", spacePath(space, "budget/lines"), line);
  }

  updateBudgetLine(space: DriveSpace, lineId: string, fields: BudgetLineInput): Promise<BudgetLine> {
    return this.request("PUT", spacePath(space, "budget/lines", encodeURIComponent(lineId)), fields);
  }

  deleteBudgetLine(space: DriveSpace, lineId: string): Promise<void> {
    return this.request("DELETE", spacePath(space, "budget/lines", encodeURIComponent(lineId)));
  }

  listTrackerRows(space: DriveSpace): Promise<TrackerRow[]> {
    return this.request("GET", spacePath(space, "tracker"));
  }

  addTrackerRow(space: DriveSpace, row: TrackerRowInput): Promise<TrackerRow> {
    return this.request("POST", spacePath(space, "tracker"), row);
  }

  updateTrackerRow(space: DriveSpace, rowId: string, fields: TrackerRowInput): Promise<TrackerRow> {
    return this.request("PUT", spacePath(space, "tracker", encodeURIComponent(rowId)), fields);
  }

  deleteTrackerRow(space: DriveSpace, rowId: string): Promise<void> {
    return this.request("DELETE", spacePath(space, "tracker", encodeURIComponent(rowId)));
  }

  /** Replaces the whole tracker, as an import or the PM agent's draft does. */
  replaceTracker(space: DriveSpace, rows: TrackerRowInput[]): Promise<TrackerRow[]> {
    return this.request("PUT", spacePath(space, "tracker"), { rows });
  }

  // A space's Drive.

  /** Every folder and note, without note bodies. */
  listDrive(space: DriveSpace): Promise<DriveItem[]> {
    return this.request("GET", drivePath(space));
  }

  /** One item; a note comes with its body. */
  getDriveItem(space: DriveSpace, itemId: string): Promise<DriveItem> {
    return this.request("GET", drivePath(space, encodeURIComponent(itemId)));
  }

  createDriveItem(space: DriveSpace, item: DriveItemInput): Promise<DriveItem> {
    return this.request("POST", drivePath(space), item);
  }

  updateDriveItem(space: DriveSpace, itemId: string, update: DriveItemUpdate): Promise<DriveItem> {
    return this.request("PUT", drivePath(space, encodeURIComponent(itemId)), update);
  }

  /** Starts a file upload: its item, and the URL to PUT the file to (with this mimeType as Content-Type). */
  startDriveUpload(
    space: DriveSpace,
    file: { name: string; mimeType: string; size: number; parentId: string | null },
  ): Promise<{ item: DriveItem; uploadUrl: string }> {
    return this.request("POST", drivePath(space, "uploads"), file);
  }

  /** Marks a file ready once its PUT has finished. */
  finishDriveUpload(space: DriveSpace, itemId: string): Promise<DriveItem> {
    return this.request("POST", drivePath(space, `${encodeURIComponent(itemId)}/uploaded`));
  }

  /** A link that opens a ready file for a few minutes. */
  driveFileUrl(space: DriveSpace, itemId: string): Promise<{ url: string }> {
    return this.request("GET", drivePath(space, `${encodeURIComponent(itemId)}/download`));
  }

  /** A folder goes with everything inside it. */
  deleteDriveItem(space: DriveSpace, itemId: string): Promise<void> {
    return this.request("DELETE", drivePath(space, encodeURIComponent(itemId)));
  }

  // A space's chats with its AI manager.

  /** The person's own settings: the features in preview they see. */
  getSettings(): Promise<UserSettings> {
    return this.request("GET", "/settings");
  }

  setPreviews(previews: Preview[]): Promise<UserSettings> {
    return this.request("PUT", "/settings", { previews });
  }

  setArchiveKeeps(archiveKeeps: ArchivePeriod): Promise<UserSettings> {
    return this.request("PUT", "/settings", { archiveKeeps });
  }

  /** The caller's own Anthropic key, as its last 4 characters (PRICING.md). */
  getOwnKey(): Promise<OwnKey> {
    return this.request("GET", "/settings/anthropic-key");
  }

  /** Checked with Anthropic once; a key it rejects is refused. */
  saveOwnKey(key: string): Promise<OwnKey> {
    return this.request("PUT", "/settings/anthropic-key", { key });
  }

  removeOwnKey(): Promise<OwnKey> {
    return this.request("DELETE", "/settings/anthropic-key");
  }

  /** The caller's AI jobs this month (PRICING.md). */
  getManagerJobs(): Promise<ManagerJobs> {
    return this.request("GET", "/manager/jobs");
  }

  getManagerSettings(space: DriveSpace): Promise<ManagerSettings> {
    return this.request("GET", spacePath(space, "manager"));
  }

  /** Owners only; on a shared space, Ollama means the caller's Mac answers everyone. */
  setManagerEngine(space: DriveSpace, engine: ManagerEngine): Promise<ManagerSettings> {
    return this.request("PUT", spacePath(space, "manager"), { engine });
  }

  /** The chats the caller can see, most recent first: the space's own, or a desk's (DESKS.md). */
  listChats(space: DriveSpace, deskId?: string): Promise<ManagerChat[]> {
    return this.request("GET", `${chatsPath(space)}${deskId ? `?deskId=${encodeURIComponent(deskId)}` : ""}`);
  }

  /**
   * Starts a chat with its first question, which may attach documents from
   * the space's Documents; the reply comes back unfinished, to poll for.
   */
  startChat(space: DriveSpace, question: ManagerQuestion): Promise<{ chat: ManagerChat; messages: ManagerMessage[] }> {
    return this.request("POST", chatsPath(space), question);
  }

  updateChat(space: DriveSpace, chatId: string, update: Partial<Pick<ManagerChat, "title" | "visibility">>): Promise<ManagerChat> {
    return this.request("PUT", chatsPath(space, encodeURIComponent(chatId)), update);
  }

  deleteChat(space: DriveSpace, chatId: string): Promise<void> {
    return this.request("DELETE", chatsPath(space, encodeURIComponent(chatId)));
  }

  listChatMessages(space: DriveSpace, chatId: string): Promise<ManagerMessage[]> {
    return this.request("GET", chatsPath(space, `${encodeURIComponent(chatId)}/messages`));
  }

  /** Asks a follow-up: the question and the unfinished reply. */
  askManager(space: DriveSpace, chatId: string, question: ManagerQuestion): Promise<ManagerMessage[]> {
    return this.request("POST", chatsPath(space, `${encodeURIComponent(chatId)}/messages`), question);
  }

  /** Undoes one of the things a reply did; returns the reply with it marked undone. */
  undoManagerAction(space: DriveSpace, chatId: string, messageId: string, index: number): Promise<ManagerMessage> {
    return this.request("POST", chatsPath(space, `${encodeURIComponent(chatId)}/messages/${encodeURIComponent(messageId)}/undo`), { index });
  }

  /** Do it or Skip on changes a reply proposed, by the person who asked (AI-MANAGER.md, Confirming changes). */
  decideManagerActions(space: DriveSpace, chatId: string, messageId: string, choice: ManagerChoice, doIt: boolean): Promise<ManagerMessage> {
    return this.request("POST", chatsPath(space, `${encodeURIComponent(chatId)}/messages/${encodeURIComponent(messageId)}/${doIt ? "approve" : "decline"}`), choice);
  }

  previewInvite(token: string): Promise<InvitePreview> {
    return this.request("POST", "/invites/preview", { token });
  }

  acceptInvite(token: string): Promise<JoinedByInvite> {
    return this.request("POST", "/invites/accept", { token });
  }

  /** The name of an app asking to connect, for the approve screen. */
  connectingApp(clientId: string): Promise<{ name: string }> {
    return this.request("GET", `/connections/clients/${encodeURIComponent(clientId)}`);
  }

  /** Approves a connection; answers where to send the browser back to. */
  approveConnection(request: ConnectRequest): Promise<{ redirectTo: string }> {
    return this.request("POST", "/connections/approve", request);
  }

  listConnections(): Promise<ClaudeConnection[]> {
    return this.request("GET", "/connections");
  }

  /** Disconnects; its access stops at once. */
  removeConnection(connectionId: string): Promise<void> {
    return this.request("DELETE", `/connections/${encodeURIComponent(connectionId)}`);
  }

  /** Everything in the caller's own space, as JSON to keep (SECURITY.md, Your data). */
  exportAccount(): Promise<unknown> {
    return this.request("GET", "/account/export");
  }

  /** Deletes the caller's data and takes them off shared spaces; their sign-in is deleted after. */
  deleteAccount(): Promise<void> {
    return this.request("DELETE", "/account");
  }

  /** Joins whatever the caller's verified email was invited to; call after signing in. */
  claimEmailInvites(): Promise<ClaimedInvite[]> {
    return this.request("POST", "/invites/claim");
  }

  listWorkspaces(): Promise<Workspace[]> {
    return this.request("GET", "/workspaces");
  }

  createWorkspace(name: string): Promise<Workspace> {
    return this.request("POST", "/workspaces", { name });
  }

  renameWorkspace(id: string, name: string): Promise<Workspace> {
    return this.request("PUT", workspacePath(id), { name });
  }

  /** Only once it has no Projects. */
  deleteWorkspace(id: string): Promise<void> {
    return this.request("DELETE", workspacePath(id));
  }

  listPriorityLevels(): Promise<PriorityLevel[]> {
    return this.request("GET", "/priority-levels");
  }

  /** Adds a level at the bottom of the ladder. */
  createPriorityLevel(name: string): Promise<PriorityLevel> {
    return this.request("POST", "/priority-levels", { name });
  }

  /** Renames and reorders levels: each entry changes the fields it gives. */
  updatePriorityLevels(levels: (Pick<PriorityLevel, "id"> & Partial<Pick<PriorityLevel, "name" | "order">>)[]): Promise<PriorityLevel[]> {
    return this.request("PUT", "/priority-levels", levels);
  }

  /** The caller's own ladder level for a Workspace; null clears it (BUDGETS.md, Dashboards). */
  setWorkspaceLevel(id: string, priorityLevelId: string | null): Promise<Workspace> {
    return this.request("PUT", workspacePath(id, "/level"), { priorityLevelId });
  }

  // Team chat (CHAT.md): a Workspace's #general and its private chats.

  listChannels(workspaceId: string): Promise<ChatChannel[]> {
    return this.request("GET", `/workspaces/${encodeURIComponent(workspaceId)}/channels`);
  }

  /** The caller's private chats on a Workspace, latest first. */
  listPrivateChats(workspaceId: string): Promise<PrivateChat[]> {
    return this.request("GET", `/workspaces/${encodeURIComponent(workspaceId)}/private-chats`);
  }

  /** With one other person, opens your existing direct message if there is one. */
  startPrivateChat(workspaceId: string, userIds: string[]): Promise<PrivateChat> {
    return this.request("POST", `/workspaces/${encodeURIComponent(workspaceId)}/private-chats`, { userIds });
  }

  addToPrivateChat(chatId: string, userId: string): Promise<PrivateChat> {
    return this.request("POST", `/private-chats/${encodeURIComponent(chatId)}/people`, { userId });
  }

  leavePrivateChat(chatId: string): Promise<void> {
    return this.request("DELETE", `/private-chats/${encodeURIComponent(chatId)}/people/me`);
  }

  /** Up to 50 messages, oldest first: the newest, those after `after` or those before `before`. */
  chatMessages(conversation: ConversationRef, page: { after?: string; before?: string } = {}): Promise<ChatMessage[]> {
    return this.request("GET", `${conversationPath(conversation)}/messages${queryString(page)}`);
  }

  postChatMessage(conversation: ConversationRef, text: string): Promise<ChatMessage> {
    return this.request("POST", `${conversationPath(conversation)}/messages`, { text });
  }

  editChatMessage(conversation: ConversationRef, messageId: string, text: string): Promise<ChatMessage> {
    return this.request("PUT", `${conversationPath(conversation)}/messages/${encodeURIComponent(messageId)}`, { text });
  }

  deleteChatMessage(conversation: ConversationRef, messageId: string): Promise<void> {
    return this.request("DELETE", `${conversationPath(conversation)}/messages/${encodeURIComponent(messageId)}`);
  }

  /** Do it or Skip on changes a manager's report proposed, by the person it acted for. */
  decideChatReport(conversation: ConversationRef, messageId: string, choice: ManagerChoice, doIt: boolean): Promise<ChatMessage> {
    return this.request("POST", `${conversationPath(conversation)}/messages/${encodeURIComponent(messageId)}/${doIt ? "approve" : "decline"}`, choice);
  }

  /** Undoes everything one of the manager's reports did (CHAT.md); returns the report, marked undone. */
  undoChatReport(conversation: ConversationRef, messageId: string): Promise<ChatMessage> {
    return this.request("POST", `${conversationPath(conversation)}/messages/${encodeURIComponent(messageId)}/undo`);
  }

  /** Turns the AI on or off in a conversation (CHAT.md, The AI switch); the manager says so in the chat. */
  setChatAi(conversation: ConversationRef, on: boolean): Promise<void> {
    return this.request("PUT", `${conversationPath(conversation)}/ai`, { on });
  }

  /** How much of a chat notifies the caller (CHAT.md, Notifications). */
  setChatNotify(conversation: ConversationRef, level: NotifyLevel): Promise<void> {
    return this.request("PUT", `${conversationPath(conversation)}/notify`, { level });
  }

  /** The public key browsers subscribe to desktop notifications with; fails until the keys are set. */
  pushKey(): Promise<{ publicKey: string }> {
    return this.request("GET", "/push/key");
  }

  /** Notifies the caller on this browser: its push subscription, as PushSubscription.toJSON() gives it. */
  addPushDevice(subscription: unknown): Promise<{ id: string }> {
    return this.request("POST", "/push/devices", { subscription });
  }

  removePushDevice(deviceId: string): Promise<void> {
    return this.request("DELETE", `/push/devices/${encodeURIComponent(deviceId)}`);
  }

  markChatRead(conversation: ConversationRef, readThrough: string): Promise<void> {
    return this.request("PUT", `${conversationPath(conversation)}/read`, { readThrough });
  }

  /** Runs `listener` when a call finds the person's session has ended; returns a function that stops it. */
  onSessionEnded(listener: () => void): () => void {
    this.sessionEndedListeners.add(listener);
    return () => this.sessionEndedListeners.delete(listener);
  }

  /**
   * A call with the current token. One the API turns away (401) is sent
   * once more with a renewed token: the authorizer refused it before
   * anything ran, so even a write is safe to resend. If the session can't
   * be renewed, the call fails with SessionEndedError.
   */
  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    let token: string;
    try {
      token = await this.getAccessToken();
    } catch (error) {
      token = await this.renewedToken(error);
    }
    let response = await this.send(method, path, body, token);
    if (response.status === 401) {
      response = await this.send(method, path, body, await this.renewedToken());
      if (response.status === 401) this.endSession();
    }
    if (!response.ok) throw new ApiError(response.status, await errorMessageOf(response));
    return (response.status === 204 ? undefined : await response.json()) as T;
  }

  /** A fresh token, or SessionEndedError when the session can't be renewed; without a way to renew, `cause` (or the session ending) instead. */
  private async renewedToken(cause?: unknown): Promise<string> {
    if (!this.refreshAccessToken) {
      if (cause !== undefined) throw cause;
      return this.endSession();
    }
    this.refreshing ??= this.refreshAccessToken().finally(() => (this.refreshing = null));
    return (await this.refreshing) ?? this.endSession();
  }

  private endSession(): never {
    for (const listener of this.sessionEndedListeners) listener();
    throw new SessionEndedError();
  }

  /** Sends a call, trying a read again when the API was too busy for it. */
  private async send(method: string, path: string, body: unknown, token: string): Promise<Response> {
    const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
    if (body !== undefined) headers["Content-Type"] = "application/json";

    const send = () =>
      this.fetchImpl(`${this.baseUrl}${path}${path.includes("?") ? "&" : "?"}today=${this.today()}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    // A read the API was too busy for (a busy status, or a refused preflight,
    // which fetch reports as a network error) is tried again. Writes never
    // are, so nothing happens twice.
    const waits = method === "GET" ? this.retryDelaysMs : [];
    let response: Response | undefined;
    for (let attempt = 0; !response; attempt++) {
      const last = attempt >= waits.length;
      try {
        const answer = await send();
        if (last || !BUSY_STATUSES.has(answer.status)) response = answer;
      } catch (error) {
        if (last) throw error;
      }
      if (!response) await new Promise((resolve) => setTimeout(resolve, waits[attempt]));
    }
    return response;
  }
}

function projectPath(id: string, rest = ""): string {
  return `/projects/${encodeURIComponent(id)}${rest}`;
}

function workspacePath(id: string, rest = ""): string {
  return `/workspaces/${encodeURIComponent(id)}${rest}`;
}

function scopePath(scope: PeopleScope, rest: string): string {
  return scope.kind === "project" ? projectPath(scope.id, rest) : workspacePath(scope.id, rest);
}

/** A Drive's path, with `rest` (already encoded) after it. */
function drivePath(space: DriveSpace, rest?: string): string {
  return spacePath(space, "drive", rest);
}

/** A space's chats' path, with `rest` (already encoded) after it. */
/** A conversation in team chat: a Workspace's channel, or a private chat. */
export type ConversationRef = { kind: "channel"; workspaceId: string; channelId: string } | { kind: "private"; chatId: string };

function conversationPath(conversation: ConversationRef): string {
  return conversation.kind === "channel"
    ? `/workspaces/${encodeURIComponent(conversation.workspaceId)}/channels/${encodeURIComponent(conversation.channelId)}`
    : `/private-chats/${encodeURIComponent(conversation.chatId)}`;
}

function chatsPath(space: DriveSpace, rest?: string): string {
  return spacePath(space, "chats", rest);
}

function spacePath(space: DriveSpace, section: string, rest?: string): string {
  return `/${space.kind}s/${encodeURIComponent(space.id)}/${section}${rest ? `/${rest}` : ""}`;
}

function tasksPath(sharedProjectId: string | undefined, taskId?: string): string {
  const tasks = sharedProjectId ? projectPath(sharedProjectId, "/tasks") : "/tasks";
  return taskId ? `${tasks}/${encodeURIComponent(taskId)}` : tasks;
}

/** A query string from the filters that have a value. */
function queryString(filters: object): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (typeof value === "string" && value) params.set(key, value);
  }
  const query = params.toString();
  return query ? `?${query}` : "";
}

/**
 * API Gateway answers for itself, before the API runs, in its own words
 * ("Endpoint request timed out"). Those never reach the person.
 */
const GATEWAY_MESSAGES = new Set([
  "The incoming token has expired",
  "Unauthorized",
  "Forbidden",
  "Missing Authentication Token",
  "User is not authorized to access this resource",
  "Endpoint request timed out",
  "Internal server error",
  "Too Many Requests",
  "Limit Exceeded",
]);

const SOMETHING_WENT_WRONG = "Something went wrong. Try again in a minute.";

/** The API's own message for a failed call; API Gateway's, or none, become a plain sentence. */
async function errorMessageOf(response: Response): Promise<string> {
  const text = await response.text();
  let message: string | undefined;
  try {
    message = (JSON.parse(text) as { message?: string }).message;
  } catch {
    message = undefined;
  }
  if (!message || GATEWAY_MESSAGES.has(message) || message.startsWith("User is not authorized")) return SOMETHING_WENT_WRONG;
  return message;
}
