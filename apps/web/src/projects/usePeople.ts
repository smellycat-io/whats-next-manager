import { useCallback, useEffect, useState } from "react";
import type { PeopleScope } from "life-dashboard-api-client";
import type { AccessRequest, EmailInvite, InviteLink, InviteLinkRole, ProjectMember, ProjectRole } from "life-dashboard-shared-types";
import { api } from "../api";
import { messageOf } from "../errors";

export interface People {
  members: ProjectMember[];
  /** Only owners see invite links; empty for everyone else. */
  links: InviteLink[];
  /** Emails invited and not yet signed in; for those who manage people. */
  invites: EmailInvite[];
  /** On a Workspace, people asking to join a Project or desk (PERMISSIONS.md, Profiles); for those who manage people. */
  requests: AccessRequest[];
  /** Approves (adds it to their list) or declines a request. */
  decide: (request: AccessRequest, approve: boolean) => Promise<void>;
  error: string | null;
  changeRole: (userId: string, role: ProjectRole | "none") => Promise<void>;
  /** Resolves true once the person is off the Project. */
  remove: (userId: string) => Promise<boolean>;
  createLink: (role: InviteLinkRole, expiresAt?: string) => Promise<void>;
  revokeLink: (linkId: string) => Promise<void>;
  /** Resolves the invite, or null if it couldn't be made. For a Workspace, `limits` names the only Projects and desks they get. */
  invite: (email: string, role: ProjectRole, limits?: { projectIds: string[] | null; deskIds: string[] | null }) => Promise<EmailInvite | null>;
  /** On a Workspace: the only Projects someone gets, or null for all. */
  limitProjects: (userId: string, projectIds: string[] | null) => Promise<void>;
  /** On a Workspace: the only desks someone sees, or null for all. */
  limitDesks: (userId: string, deskIds: string[] | null) => Promise<void>;
  withdraw: (email: string) => Promise<void>;
}

/**
 * The people and invite links of a shared Project or a Workspace (or of
 * nothing, for a personal project), and the changes its panel can make to
 * them. `canManage` (Owners and Managers) loads the links and invites too. `onPeopleChanged` runs after a role
 * change or a removal, which can hand tasks to the backup person.
 */
export function usePeople(scope: PeopleScope | null, canManage: boolean, onPeopleChanged: () => Promise<void>): People {
  const [members, setMembers] = useState<ProjectMember[]>([]);
  const [links, setLinks] = useState<InviteLink[]>([]);
  const [invites, setInvites] = useState<EmailInvite[]>([]);
  const [requests, setRequests] = useState<AccessRequest[]>([]);
  const [error, setError] = useState<string | null>(null);

  // Kept stable across renders that pass an equal scope.
  const kind = scope?.kind;
  const id = scope?.id;

  const load = useCallback(async () => {
    if (!kind || !id) return;
    try {
      const [loadedMembers, loadedLinks, loadedInvites, loadedRequests] = await Promise.all([
        api.listMembers({ kind, id }),
        canManage ? api.listInviteLinks({ kind, id }) : Promise.resolve([]),
        canManage ? api.listEmailInvites({ kind, id }) : Promise.resolve([]),
        canManage && kind === "workspace" ? api.accessRequests(id) : Promise.resolve([]),
      ]);
      setMembers(loadedMembers);
      setLinks(loadedLinks);
      setInvites(loadedInvites);
      setRequests(loadedRequests);
      setError(null);
    } catch (loadError) {
      setError(`Couldn't load the people: ${messageOf(loadError)}`);
    }
  }, [kind, id, canManage]);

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
    invites,
    requests,
    error,
    decide: async (request, approve) => {
      // Approving adds a Project or desk to their list, which can change what their tasks show.
      if ((await run(() => api.decideAccessRequest(target().id, request, approve), approve ? "Couldn't approve it" : "Couldn't decline it")) && approve) await onPeopleChanged();
    },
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
    invite: async (email, role, limits = { projectIds: null, deskIds: null }) => {
      let made: EmailInvite | null = null;
      await run(async () => (made = await api.inviteByEmail(target(), email, role, limits.projectIds, limits.deskIds)), "Couldn't invite them");
      return made;
    },
    limitProjects: async (userId, projectIds) => {
      // Losing a Project can hand their tasks there to the backup person.
      if (await run(() => api.limitToProjects(target().id, userId, projectIds), "Couldn't change their Projects")) await onPeopleChanged();
    },
    limitDesks: async (userId, deskIds) => {
      if (await run(() => api.limitToDesks(target().id, userId, deskIds), "Couldn't change their desks")) await onPeopleChanged();
    },
    withdraw: async (email) => void (await run(() => api.withdrawEmailInvite(target(), email), "Couldn't withdraw the invite")),
  };
}
