import { describe, expect, it, vi } from "vitest";
import { ApiClient, ApiError } from "./index";

function clientAnswering(response: Response) {
  const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => response);
  const client = new ApiClient({
    baseUrl: "https://api.example.test/stage/",
    getAccessToken: async () => "token-1",
    fetch: fetchMock as unknown as typeof fetch,
  });
  return { client, fetchMock };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("ApiClient", () => {
  it("sends the access token and joins the base URL without a double slash", async () => {
    const { client, fetchMock } = clientAnswering(json([]));
    await client.listAreas();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.example.test/stage/areas");
    expect(init.headers).toEqual({ Authorization: "Bearer token-1" });
  });

  it("puts only the filters that are set in the query string", async () => {
    const { client, fetchMock } = clientAnswering(json([]));
    await client.listTasks({ status: "To Do", updatedSince: undefined });
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.example.test/stage/tasks?status=To+Do");
  });

  it("sends a shared Project's task calls to that Project's routes", async () => {
    const shared = clientAnswering(json({ id: "t1" }));
    await shared.client.updateTask("t1", { importance: 2 }, "p 1");
    expect(shared.fetchMock.mock.calls[0][0]).toBe("https://api.example.test/stage/projects/p%201/tasks/t1");

    const personal = clientAnswering(json({ id: "t1" }));
    await personal.client.updateTask("t1", { importance: 2 });
    expect(personal.fetchMock.mock.calls[0][0]).toBe("https://api.example.test/stage/tasks/t1");
  });

  it("sends a JSON body on writes", async () => {
    const { client, fetchMock } = clientAnswering(json({ id: "t1" }, 201));
    await client.createTask({ name: "Buy milk", source: "web" });
    const init = fetchMock.mock.calls[0][1];
    expect(init.method).toBe("POST");
    expect(init.body).toBe('{"name":"Buy milk","source":"web"}');
    expect(init.headers).toMatchObject({ "Content-Type": "application/json" });
  });

  it("raises the backend's error message with the status", async () => {
    const { client } = clientAnswering(json({ status: "error", message: "Task not found" }, 404));
    await expect(client.listTaskUpdates("missing")).rejects.toEqual(new ApiError(404, "Task not found"));
  });

  it("falls back to the raw body when the error isn't JSON", async () => {
    const { client } = clientAnswering(new Response("Bad gateway", { status: 502 }));
    await expect(client.listProjects()).rejects.toMatchObject({ status: 502, message: "Bad gateway" });
  });
});
