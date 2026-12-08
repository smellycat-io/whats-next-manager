import { Request, Router } from "express";
import { requireProjectRole } from "../auth/project-access";
import { badRequest } from "../http/errors";
import { assertOneOf, bodyOf } from "../http/request-body";
import { changeRole, listMembers, removeMember } from "../lib/project-members";
import { PROJECT_ROLES, ProjectRole } from "../lib/project-roles";

/**
 * People on a shared Project — see COLLABORATION.md. Mounted at
 * /projects/:projectId/members inside projectsRouter, so the caller is
 * already authenticated. Adding people comes with invites.
 */
export const projectMembersRouter = Router({ mergeParams: true });

// The :projectId from the parent route, which merged params don't type.
const projectIdOf = (req: Request) => (req.params as { projectId: string }).projectId;

projectMembersRouter.get("/", async (req, res) => {
  await requireProjectRole(req, projectIdOf(req), "viewer");
  res.json(await listMembers(projectIdOf(req)));
});

projectMembersRouter.put("/:userId", async (req, res) => {
  await requireProjectRole(req, projectIdOf(req), "owner");
  const { role } = bodyOf<{ role: ProjectRole }>(req.body);
  if (!role) throw badRequest("role is required");
  assertOneOf(role, PROJECT_ROLES, "role");
  res.json(await changeRole(projectIdOf(req), req.params.userId, role));
});

// An owner removes someone, or anyone leaves on their own.
projectMembersRouter.delete("/:userId", async (req, res) => {
  const leaving = req.params.userId === req.userId;
  await requireProjectRole(req, projectIdOf(req), leaving ? "viewer" : "owner");
  await removeMember(projectIdOf(req), req.params.userId);
  res.status(204).send();
});
