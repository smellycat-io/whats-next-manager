import { describe, expect, it, vi } from "vitest";
import { ApiClient, ApiError } from "./index";

/** A client whose fetch gives each answer in turn (the last one again after that); an Error is thrown, as a failed fetch is. */
function clientAnsweringEach(...answers: (Response | Error)[]) {
  let calls = 0;
  const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => {
    const answer = answers[Math.min(calls++, answers.length - 1)];
    if (answer instanceof Error) throw answer;
    return answer;
  });
  const client = new ApiClient({
    baseUrl: "https://api.example.test/stage/",
    getAccessToken: async () => "token-1",
    fetch: fetchMock as unknown as typeof fetch,
    retryDelaysMs: [0, 0],
    today: () => "2027-01-10",
  });
  return { client, fetchMock };
}

const clientAnswering = (response: Response) => clientAnsweringEach(response);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("ApiClient", () => {
  it("sends the person's own day with every call, reads and saves alike (LIST.md)", async () => {
    const { client, fetchMock } = clientAnsweringEach(json([]), json({}));
    await client.listMyTasks();
    await client.updateTask("t1", { status: "To Do" });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(["https://api.example.test/stage/tasks/mine?today=2027-01-10", "https://api.example.test/stage/tasks/t1?today=2027-01-10"]);
  });

  it("sends the access token and joins the base URL without a double slash", async () => {
    const { client, fetchMock } = clientAnswering(json([]));
    await client.listAreas();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.example.test/stage/areas?today=2027-01-10");
    expect(init.headers).toEqual({ Authorization: "Bearer token-1" });
  });

  it("puts only the filters that are set in the query string", async () => {
    const { client, fetchMock } = clientAnswering(json([]));
    await client.listTasks({ status: "To Do", updatedSince: undefined });
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.example.test/stage/tasks?status=To+Do&today=2027-01-10");
  });

  it("sends a shared Project's task calls to that Project's routes", async () => {
    const shared = clientAnswering(json({ id: "t1" }));
    await shared.client.updateTask("t1", { importance: 2 }, "p 1");
    expect(shared.fetchMock.mock.calls[0][0]).toBe("https://api.example.test/stage/projects/p%201/tasks/t1?today=2027-01-10");

    const personal = clientAnswering(json({ id: "t1" }));
    await personal.client.updateTask("t1", { importance: 2 });
    expect(personal.fetchMock.mock.calls[0][0]).toBe("https://api.example.test/stage/tasks/t1?today=2027-01-10");
  });

  it("sends a comment to its task's routes, encoding the comment's id", async () => {
    const { client, fetchMock } = clientAnswering(new Response(null, { status: 204 }));
    await client.deleteTaskComment("t1", "t1#2026-12-29T00:00:00Z#a1", "p1");
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.example.test/stage/projects/p1/tasks/t1/comments/t1%232026-12-29T00%3A00%3A00Z%23a1?today=2027-01-10");
    expect(fetchMock.mock.calls[0][1].method).toBe("DELETE");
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

  describe("when the API is too busy", () => {
    const busy = () => json({ message: "Internal server error" }, 500);

    it("tries a read again, and gives the answer that came through", async () => {
      const { client, fetchMock } = clientAnsweringEach(busy(), new TypeError("Failed to fetch"), json([{ id: "a1" }]));
      await expect(client.listAreas()).resolves.toEqual([{ id: "a1" }]);
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });

    it("gives up after two retries with the last error", async () => {
      const { client, fetchMock } = clientAnsweringEach(busy(), busy(), json({ message: "Still busy" }, 503));
      await expect(client.listAreas()).rejects.toEqual(new ApiError(503, "Still busy"));
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });

    it("passes a network error through after the retries", async () => {
      const { client } = clientAnsweringEach(new TypeError("Failed to fetch"));
      await expect(client.listAreas()).rejects.toThrow("Failed to fetch");
    });

    it("never tries a write again", async () => {
      const { client, fetchMock } = clientAnsweringEach(busy(), json({ id: "t1" }, 201));
      await expect(client.createTask({ name: "Buy milk", source: "web" })).rejects.toMatchObject({ status: 500 });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("doesn't retry an answer that isn't about being busy", async () => {
      const { client, fetchMock } = clientAnsweringEach(json({ message: "Task not found" }, 404));
      await expect(client.listTaskUpdates("missing")).rejects.toMatchObject({ status: 404 });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });
});
