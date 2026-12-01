import type {
  Area,
  AreaInput,
  PriorityLevel,
  Project,
  ProjectInput,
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

  createTask(fields: TaskInput & { name: string }): Promise<Task> {
    return this.request("POST", "/tasks", fields);
  }

  updateTask(id: string, fields: TaskInput): Promise<Task> {
    return this.request("PUT", `/tasks/${encodeURIComponent(id)}`, fields);
  }

  listTaskUpdates(taskId: string): Promise<TaskUpdate[]> {
    return this.request("GET", `/tasks/${encodeURIComponent(taskId)}/updates`);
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
