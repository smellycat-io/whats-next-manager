import { randomUUID } from "crypto";
import { Request, Router } from "express";
import { EPIC_STATUSES, type EpicInput, type WorkspaceEpics } from "life-dashboard-shared-types";
import { requireRole } from "../auth/project-access";
import { type TableItem, deleteItem, getItem, putItem, queryByPk, updateItem } from "../db/client";
import { sortKeys } from "../db/keys";
import { badRequest, notFound } from "../http/errors";
import { assertOneOf, bodyOf } from "../http/request-body";
import { changeEpicOrder, getEpic, tasksOfEpic, toEpic } from "../lib/epics";
import { listMembers } from "../lib/members";
import type { Scope } from "../lib/scopes";
import { spaceFrom } from "../lib/spaces";
import { listWorkspaceProjects } from "../lib/workspaces";

const NAME_MAX = 120;
const DESCRIPTION_MAX = 300;
/** No place or epic holds more than this; keeps an order well inside one item. */
const MAX_ORDERED = 2000;

/** Checks a list of ids for an order. */
function orderOf(value: unknown, field: string): string[] {
  if (!Array.isArray(value) || value.some((id) => typeof id !== "string") || value.length > MAX_ORDERED) throw badRequest(`${field} must be a list of ids`);
  return [...new Set(value as string[])];
}

/** One trimmed line, or null for none. */
function oneLine(value: unknown, field: string, max: number): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") throw badRequest(`${field} must be text`);
  const text = value.replace(/\s+/g, " ").trim();
  if (text.length > max) throw badRequest(`${field} must be at most ${max} characters`);
  return text || null;
}

/**
 * A Workspace's epics (EPICS.md): `EPIC#<id>` items in its partition and
 * `EPIC_ORDER#<place>` for the shared order of a place's epics. Everyone
 * on the Workspace sees those of the Projects they can reach; Owners and
 * Managers make, change, reorder, close and delete them.
 */
export function epicsRouter(scopeOf: (req: Request) => Scope): Router {
  const router = Router({ mergeParams: true });

  /** The Workspace's Projects the caller can reach. */
  const reachableProjects = async (scope: Scope, userId: string) => new Set((await listWorkspaceProjects(scope.id, userId)).map((project) => project.id));

  /** Checks an epic's owner, Project and desk belong to the Workspace (the Project one the caller can reach). */
  async function assertFits(scope: Scope, userId: string, fields: { ownerUserId: unknown; projectId: string | null; deskId: unknown }): Promise<void> {
    const { ownerUserId, projectId, deskId } = fields;
    if (typeof ownerUserId !== "string" || !(await listMembers(scope)).some((member) => member.userId === ownerUserId)) throw badRequest("ownerUserId must be someone on the Workspace");
    if (projectId !== null && (typeof projectId !== "string" || !(await reachableProjects(scope, userId)).has(projectId))) throw badRequest("projectId must be one of the Workspace's Projects");
    if (deskId === null || deskId === undefined) return;
    if (typeof deskId !== "string") throw badRequest("deskId must be a desk's id");
    const workspace = spaceFrom({ kind: "workspace", id: scope.id, ownerId: null });
    if (await getItem(workspace.pk, workspace.desks.for(deskId))) return;
    const project = projectId && spaceFrom({ kind: "project", id: projectId, ownerId: null });
    if (project && (await getItem(project.pk, project.desks.for(deskId)))) return;
    throw badRequest("deskId must be a desk of the Workspace or of the epic's Project");
  }

  async function epicOrThrow(scope: Scope, userId: string, epicId: string): Promise<TableItem> {
    const epic = await getEpic(scope.id, epicId);
    if (!epic || (epic.projectId && !(await reachableProjects(scope, userId)).has(epic.projectId as string))) throw notFound("Epic");
    return epic;
  }

  router.get("/", async (req, res) => {
    const scope = scopeOf(req);
    await requireRole(req, scope, "epics:view");
    const [items, orderItems, reachable] = await Promise.all([queryByPk(scope.pk, sortKeys.epic.prefix), queryByPk(scope.pk, sortKeys.epicOrder.prefix), reachableProjects(scope, req.userId)]);
    const body: WorkspaceEpics = {
      epics: items.filter((item) => !item.projectId || reachable.has(item.projectId as string)).map((item) => toEpic(scope.id, item)),
      orders: Object.fromEntries(orderItems.map((item) => [sortKeys.epicOrder.idOf(item), (item.epicIds as string[] | undefined) ?? []])),
    };
    res.json(body);
  });

  // { name, description?, ownerUserId, projectId?, deskId? }
  router.post("/", async (req, res) => {
    const scope = scopeOf(req);
    await requireRole(req, scope, "epics:edit");
    const body = bodyOf<EpicInput>(req.body);
    const name = oneLine(body.name, "name", NAME_MAX);
    if (!name) throw badRequest("name is required");
    const projectId = body.projectId ?? null;
    await assertFits(scope, req.userId, { ownerUserId: body.ownerUserId, projectId, deskId: body.deskId });
    const now = new Date().toISOString();
    const item: TableItem = {
      pk: scope.pk,
      sk: sortKeys.epic.for(randomUUID()),
      type: "EPIC",
      name,
      description: oneLine(body.description, "description", DESCRIPTION_MAX) ?? undefined,
      ownerUserId: body.ownerUserId,
      projectId: projectId ?? undefined,
      deskId: body.deskId ?? undefined,
      status: "Open",
      taskIds: [],
      createdBy: req.userId,
      createdAt: now,
      updatedAt: now,
    };
    await putItem(item);
    res.status(201).json(toEpic(scope.id, item));
  });

  // Any of { name, description, ownerUserId, projectId, deskId, status }; null clears the optional ones.
  router.patch("/:epicId", async (req, res) => {
    const scope = scopeOf(req);
    await requireRole(req, scope, "epics:edit");
    const epic = await epicOrThrow(scope, req.userId, req.params.epicId);
    const body = bodyOf<EpicInput>(req.body);
    assertOneOf(body.status, EPIC_STATUSES, "status");
    const updates: Record<string, unknown> = { updatedAt: new Date().toISOString() };
    if (body.name !== undefined) {
      const name = oneLine(body.name, "name", NAME_MAX);
      if (!name) throw badRequest("name can't be blank");
      updates.name = name;
    }
    if (body.description !== undefined) updates.description = oneLine(body.description, "description", DESCRIPTION_MAX);
    const projectId = body.projectId !== undefined ? body.projectId : ((epic.projectId as string | undefined) ?? null);
    if (body.ownerUserId !== undefined || body.projectId !== undefined || body.deskId !== undefined) {
      await assertFits(scope, req.userId, { ownerUserId: body.ownerUserId !== undefined ? body.ownerUserId : epic.ownerUserId, projectId, deskId: body.deskId !== undefined ? body.deskId : epic.deskId });
      Object.assign(updates, Object.fromEntries((["ownerUserId", "projectId", "deskId"] as const).filter((field) => body[field] !== undefined).map((field) => [field, body[field]])));
    }
    // An epic in a Project holds only that Project's tasks.
    if (projectId && body.projectId !== undefined && (await tasksOfEpic(scope.id, req.params.epicId)).some((task) => task.projectId !== projectId)) {
      throw badRequest("Some of its tasks are in another Project; take them out of the epic first");
    }
    if (body.status !== undefined && body.status !== epic.status) updates.closedAt = body.status === "Closed" ? updates.updatedAt : null;
    if (body.status !== undefined) updates.status = body.status;
    res.json(toEpic(scope.id, (await updateItem(scope.pk, epic.sk, updates))!));
  });

  // Its tasks stay in their Projects, in no epic (EPICS.md, Deleting).
  router.delete("/:epicId", async (req, res) => {
    const scope = scopeOf(req);
    await requireRole(req, scope, "epics:edit");
    const epic = await epicOrThrow(scope, req.userId, req.params.epicId);
    const tasks = await tasksOfEpic(scope.id, req.params.epicId);
    await Promise.all(tasks.map((task) => updateItem(task.pk, task.sk, { epicId: null, updatedAt: new Date().toISOString() })));
    await deleteItem(scope.pk, epic.sk);
    res.json({ tasksLeft: tasks.length });
  });

  // { taskIds }: the epic's tasks in their shared order. Tasks put in it since
  // the person's copy was loaded keep their place after those.
  router.put("/:epicId/order", async (req, res) => {
    const scope = scopeOf(req);
    await requireRole(req, scope, "epics:edit");
    await epicOrThrow(scope, req.userId, req.params.epicId);
    const ordered = orderOf(bodyOf<{ taskIds?: unknown }>(req.body).taskIds, "taskIds");
    const saved = await changeEpicOrder(scope.id, req.params.epicId, (current) => [...ordered, ...current.filter((id) => !ordered.includes(id))]);
    if (!saved) throw notFound("Epic");
    res.json(toEpic(scope.id, saved));
  });

  // { epicIds }: the shared order of a place's epics: "project:<id>", "desk:<id>" or "workspace".
  router.put("/orders/:place", async (req, res) => {
    const scope = scopeOf(req);
    await requireRole(req, scope, "epics:edit");
    const { place } = req.params;
    if (!/^(workspace|(project|desk):[\w-]{1,100})$/.test(place)) throw badRequest("place must be workspace, project:<id> or desk:<id>");
    const epicIds = orderOf(bodyOf<{ epicIds?: unknown }>(req.body).epicIds, "epicIds");
    await putItem({ pk: scope.pk, sk: sortKeys.epicOrder.for(place), type: "EPIC_ORDER", epicIds, updatedAt: new Date().toISOString() });
    res.json({ place, epicIds });
  });

  return router;
}
