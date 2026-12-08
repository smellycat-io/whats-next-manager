import { useCallback, useEffect, useState } from "react";
import type { InviteLink, InviteLinkRole, Project, ProjectMember, ProjectRole } from "life-dashboard-shared-types";
import { api } from "../api";
import { messageOf } from "../errors";

export interface ProjectPeople {
  members: ProjectMember[];
  /** Only owners see a Project's invite links; empty for everyone else. */
  links: InviteLink[];
  error: string | null;
  changeRole: (userId: string, role: ProjectRole) => Promise<void>;
  /** Resolves true once the person is off the Project. */
  remove: (userId: string) => Promise<boolean>;
  createLink: (role: InviteLinkRole, expiresAt?: string) => Promise<void>;
  revokeLink: (linkId: string) => Promise<void>;
}

/**
 * A shared Project's people and invite links, and the changes its panel
 * can make to them. `onPeopleChanged` runs after a role change or a
 * removal, which can hand tasks to the backup person.
 */
export function useProjectPeople(project: Project, onPeopleChanged: () => Promise<void>): ProjectPeople {
  const [members, setMembers] = useState<ProjectMember[]>([]);
  const [links, setLinks] = useState<InviteLink[]>([]);
  const [error, setError] = useState<string | null>(null);
  const isOwner = project.role === "owner";

  const load = useCallback(async () => {
    if (!project.shared) return;
    try {
      const [loadedMembers, loadedLinks] = await Promise.all([
        api.listMembers(project.id),
        isOwner ? api.listInviteLinks(project.id) : Promise.resolve([]),
      ]);
      setMembers(loadedMembers);
      setLinks(loadedLinks);
      setError(null);
    } catch (loadError) {
      setError(`Couldn't load the people on this project: ${messageOf(loadError)}`);
    }
  }, [project.id, project.shared, isOwner]);

  useEffect(() => {
    void load();
  }, [load]);

  /** Runs a change, then reloads, so the panel shows what the API now has (a hand-off can move tasks too). */
  const run = useCallback(
    async (action: () => Promise<unknown>, failure: string): Promise<boolean> => {
      try {
        await action();
        await load();
        return true;
      } catch (actionError) {
        setError(`${failure}: ${messageOf(actionError)}`);
        return false;
      }
    },
    [load],
  );

  return {
    members,
    links,
    error,
    changeRole: async (userId, role) => {
      if (await run(() => api.changeMemberRole(project.id, userId, role), "Couldn't change the role")) await onPeopleChanged();
    },
    remove: async (userId) => {
      const removed = await run(() => api.removeMember(project.id, userId), "Couldn't take them off the project");
      if (removed) await onPeopleChanged();
      return removed;
    },
    createLink: async (role, expiresAt) => void (await run(() => api.createInviteLink(project.id, { role, expiresAt }), "Couldn't make the link")),
    revokeLink: async (linkId) => void (await run(() => api.revokeInviteLink(project.id, linkId), "Couldn't turn off the link")),
  };
}
