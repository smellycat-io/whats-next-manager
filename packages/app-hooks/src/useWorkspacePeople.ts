import { useEffect, useState } from "react";
import type { ProjectMember } from "life-dashboard-shared-types";
import type { ApiClient } from "life-dashboard-api-client";

/** A Workspace's people, for an epic's owner (EPICS.md). */
export function useWorkspacePeople(api: ApiClient, workspaceId: string): ProjectMember[] {
  const [people, setPeople] = useState<ProjectMember[]>([]);
  useEffect(() => {
    let current = true;
    api.listMembers({ kind: "workspace", id: workspaceId }).then((members) => current && setPeople(members), () => undefined);
    return () => {
      current = false;
    };
  }, [api, workspaceId]);
  return people;
}
