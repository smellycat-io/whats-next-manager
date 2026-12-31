import { useEffect, useState } from "react";
import type { ProjectMember } from "life-dashboard-shared-types";
import { useServices } from "../services";

/** A Workspace's people, for an epic's owner (EPICS.md). */
export function useWorkspacePeople(workspaceId: string): ProjectMember[] {
  const { api } = useServices();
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
