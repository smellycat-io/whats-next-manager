import { useCallback, useEffect, useState } from "react";
import type { PeopleScope } from "life-dashboard-api-client";
import type { InviteLink, InviteLinkRole, ProjectMember, ProjectRole } from "life-dashboard-shared-types";
import { api } from "../api";
import { messageOf } from "../errors";

export interface People {
  members: ProjectMember[];
  /** Only owners see invite links; empty for everyone else. */
  links: InviteLink[];
  error: string | null;
  changeRole: (userId: string, role: ProjectRole) => Promise<void>;
  /** Resolves true once the person is off the Project. */
  remove: (userId: string) => Promise<boolean>;
  createLink: (role: InviteLinkRole, expiresAt?: string) => Promise<void>;
  revokeLink: (linkId: string) => Promise<void>;
}

/**
 * The people and invite links of a shared Project or a Workspace (or of
 * nothing, for a personal project), and the changes its panel can make to
 * them. `isOwner` loads the links too. `onPeopleChanged` runs after a role
 * change or a removal, which can hand tasks to the backup person.
 */
export function usePeople(scope: PeopleScope | null, isOwner: boolean, onPeopleChanged: () => Promise<void>): People {
  const [members, setMembers] = useState<ProjectMember[]>([]);
  const [links, setLinks] = useState<InviteLink[]>([]);
  const [error, setError] = useState<string | null>(null);

  // Kept stable across renders that pass an equal scope.
  const kind = scope?.kind;
  const id = scope?.id;

  const load = useCallback(async () => {
    if (!kind || !id) return;
    try {
      const [loadedMembers, loadedLinks] = await Promise.all([
        api.listMembers({ kind, id }),
        isOwner ? api.listInviteLinks({ kind, id }) : Promise.resolve([]),
      ]);
      setMembers(loadedMembers);
      setLinks(loadedLinks);
      setError(null);
    } catch (loadError) {
      setError(`Couldn't load the people: ${messageOf(loadError)}`);
    }
  }, [kind, id, isOwner]);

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

  // Only called once loaded, so a scope is there.
  const target = (): PeopleScope => ({ kind: kind as PeopleScope["kind"], id: id as string });

  return {
    members,
    links,
    error,
    changeRole: async (userId, role) => {
      if (await run(() => api.changeMemberRole(target(), userId, role), "Couldn't change the role")) await onPeopleChanged();
    },
    remove: async (userId) => {
      const removed = await run(() => api.removeMember(target(), userId), "Couldn't take them off");
      if (removed) await onPeopleChanged();
      return removed;
    },
    createLink: async (role, expiresAt) => void (await run(() => api.createInviteLink(target(), { role, expiresAt }), "Couldn't make the link")),
    revokeLink: async (linkId) => void (await run(() => api.revokeInviteLink(target(), linkId), "Couldn't turn off the link")),
  };
}
