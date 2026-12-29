import { Request, Router } from "express";
import { requireRole } from "../auth/project-access";
import { bodyOf } from "../http/request-body";
import { askToJoin, decideAccessRequest, listAccessRequests, myAccess } from "../lib/access-requests";
import { audit } from "../lib/audit";
import type { Scope } from "../lib/scopes";

/**
 * A Workspace member's own access and asking to join (PERMISSIONS.md,
 * Profiles), mounted at /workspaces/:id. Anyone on the Workspace reads
 * their access and asks; owners and Managers (People: edit) see and decide
 * the requests.
 */
export function accessRequestsRouter(scopeOf: (req: Request) => Scope): Router {
  const router = Router({ mergeParams: true });

  router.get("/me", async (req, res) => {
    const scope = scopeOf(req);
    await requireRole(req, scope, "settings:view");
    res.json(await myAccess(scope.id, req.userId));
  });

  // { kind: "project" | "desk", id }
  router.post("/access-requests", async (req, res) => {
    const scope = scopeOf(req);
    await requireRole(req, scope, "settings:view");
    const { kind, id } = bodyOf<{ kind: unknown; id: unknown }>(req.body);
    const access = await askToJoin(scope.id, req.userId, kind, id);
    audit("people.access_requested", { by: req.userId, scope: `workspace:${scope.id}`, kind, id });
    res.status(201).json(access);
  });

  router.get("/access-requests", async (req, res) => {
    const scope = scopeOf(req);
    await requireRole(req, scope, "people:edit");
    res.json(await listAccessRequests(scope.id));
  });

  // { userId, kind, id }
  for (const decision of ["approve", "decline"] as const) {
    router.post(`/access-requests/${decision}`, async (req, res) => {
      const scope = scopeOf(req);
      await requireRole(req, scope, "people:edit");
      const body = bodyOf<{ userId?: unknown; kind?: unknown; id?: unknown }>(req.body);
      await decideAccessRequest(scope.id, body, decision === "approve");
      audit(decision === "approve" ? "people.access_approved" : "people.access_declined", { by: req.userId, scope: `workspace:${scope.id}`, userId: body.userId, kind: body.kind, id: body.id });
      res.status(204).send();
    });
  }

  return router;
}
