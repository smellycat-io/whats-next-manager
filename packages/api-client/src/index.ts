import type {
  Area,
  AreaInput,
  InviteLink,
  InviteLinkRole,
  InvitePreview,
  PriorityLevel,
  Project,
  ProjectInput,
  ProjectMember,
  ProjectRole,
  ProjectUpdate,
  Task,
  TaskInput,
  TaskStatus,
  TaskUpdate,
} from "life-dashboard-shared-types";

/** A non-2xx response, carrying the backend's `{ message }` when it sent one. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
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
  fetch?: typeof fetch;
}

/** Typed calls to the What's Next API, one method per endpoint a client uses. */
export class ApiClient {
  private readonly baseUrl: string;
  private readonly getAccessToken: () => Promise<string>;
  private readonly fetchImpl: typeof fetch;

  constructor(options: ApiClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.getAccessToken = options.getAccessToken;
    // Bound so a bare `fetch` keeps its window receiver in the browser.
    this.fetchImpl = options.fetch ?? fetch.bind(globalThis);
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

  listTaskUpdates(taskId: string, sharedProjectId?: string): Promise<TaskUpdate[]> {
    return this.request("GET", `${tasksPath(sharedProjectId, taskId)}/updates`);
  }

  /** Every task in a shared Project. */
  listProjectTasks(projectId: string): Promise<Task[]> {
    return this.request("GET", tasksPath(projectId));
  }

  /**
   * The shared tasks that reach the user across their Projects, each on
   * their own ladder. `today` is their local date, `YYYY-MM-DD`.
   */
  listMyTasks(today: string): Promise<Task[]> {
    return this.request("GET", `/tasks/mine?today=${today}`);
  }

  listAreas(): Promise<Area[]> {
    return this.request("GET", "/areas");
  }

  createArea(fields: AreaInput): Promise<Area> {
    return this.request("POST", "/areas", fields);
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

  /** Moves a personal project into its own space and makes it shared. */
  shareProject(id: string): Promise<Project> {
    return this.request("POST", projectPath(id, "/share"));
  }

  /** Makes a shared Project personal again, once its owner is the only one on it. */
  unshareProject(id: string): Promise<Project> {
    return this.request("POST", projectPath(id, "/unshare"));
  }

  listMembers(projectId: string): Promise<ProjectMember[]> {
    return this.request("GET", projectPath(projectId, "/members"));
  }

  changeMemberRole(projectId: string, userId: string, role: ProjectRole): Promise<ProjectMember> {
    return this.request("PUT", projectPath(projectId, `/members/${encodeURIComponent(userId)}`), { role });
  }

  /** An owner removing someone, or the caller leaving. */
  removeMember(projectId: string, userId: string): Promise<void> {
    return this.request("DELETE", projectPath(projectId, `/members/${encodeURIComponent(userId)}`));
  }

  listInviteLinks(projectId: string): Promise<InviteLink[]> {
    return this.request("GET", projectPath(projectId, "/invite-links"));
  }

  createInviteLink(projectId: string, fields: { role: InviteLinkRole; expiresAt?: string }): Promise<InviteLink> {
    return this.request("POST", projectPath(projectId, "/invite-links"), fields);
  }

  revokeInviteLink(projectId: string, linkId: string): Promise<void> {
    return this.request("DELETE", projectPath(projectId, `/invite-links/${encodeURIComponent(linkId)}`));
  }

  previewInvite(token: string): Promise<InvitePreview> {
    return this.request("POST", "/invites/preview", { token });
  }

  acceptInvite(token: string): Promise<Project> {
    return this.request("POST", "/invites/accept", { token });
  }

  listPriorityLevels(): Promise<PriorityLevel[]> {
    return this.request("GET", "/priority-levels");
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = { Authorization: `Bearer ${await this.getAccessToken()}` };
    if (body !== undefined) headers["Content-Type"] = "application/json";

    const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) throw new ApiError(response.status, await errorMessageOf(response));
    return (response.status === 204 ? undefined : await response.json()) as T;
  }
}

function projectPath(id: string, rest = ""): string {
  return `/projects/${encodeURIComponent(id)}${rest}`;
}

function tasksPath(sharedProjectId: string | undefined, taskId?: string): string {
  const tasks = sharedProjectId ? projectPath(sharedProjectId, "/tasks") : "/tasks";
  return taskId ? `${tasks}/${encodeURIComponent(taskId)}` : tasks;
}

function queryString(filters: TaskFilters): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value) params.set(key, value);
  }
  const query = params.toString();
  return query ? `?${query}` : "";
}

async function errorMessageOf(response: Response): Promise<string> {
  const text = await response.text();
  try {
    return (JSON.parse(text) as { message?: string }).message ?? text;
  } catch {
    return text || response.statusText;
  }
}
