import { useCallback, useEffect, useState } from "react";
import type { Epic, TaskUpdate } from "life-dashboard-shared-types";
import { type ApiClient, messageOf } from "life-dashboard-api-client";

export interface EpicComments {
  comments: TaskUpdate[];
  error: string | null;
  reload: () => void;
  add: (text: string) => Promise<unknown>;
  edit: (commentId: string, text: string) => Promise<unknown>;
  remove: (commentId: string) => Promise<unknown>;
}

/**
 * An epic turned from a task keeps that task's comments (EPICS.md, From a
 * task): its page shows them and people keep commenting there. Null for
 * an epic made as one.
 */
export function useEpicComments(api: ApiClient, epic: Pick<Epic, "id" | "workspaceId" | "fromTaskId"> | null): EpicComments | null {
  const [comments, setComments] = useState<TaskUpdate[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const workspaceId = epic?.workspaceId;
  const epicId = epic?.fromTaskId ? epic.id : null;

  useEffect(() => {
    let current = true;
    if (!workspaceId || !epicId) return;
    api.listEpicComments(workspaceId, epicId).then(
      (loaded) => {
        if (!current) return;
        setComments(loaded);
        setError(null);
      },
      (loadError) => current && setError(`Couldn't load the comments: ${messageOf(loadError)}`),
    );
    return () => {
      current = false;
    };
  }, [api, workspaceId, epicId, version]);

  const reload = useCallback(() => setVersion((each) => each + 1), []);
  if (!workspaceId || !epicId) return null;
  return {
    comments,
    error,
    reload,
    add: (text) => api.addEpicComment(workspaceId, epicId, text),
    edit: (commentId, text) => api.editEpicComment(workspaceId, epicId, commentId, text),
    remove: (commentId) => api.deleteEpicComment(workspaceId, epicId, commentId),
  };
}
