import type { Project } from "life-dashboard-shared-types";
import { api } from "../api";
import { hashFor } from "../tasks/filter";
import { Heading } from "../layout/Heading";
import { ConfirmButton } from "./ConfirmButton";

interface ChangeKindSectionProps {
  project: Project;
  busy: boolean;
  /** Runs the change, showing a failure; then `after` with what it made. */
  act: (action: () => Promise<unknown>, failure: string, after: (result: unknown) => Promise<void> | void) => void;
  onMoved: () => Promise<void>;
  onClose: () => void;
}

/**
 * Changing a project's kind (SPACES.md, Changing a space's kind): its owner
 * can make a project in no Workspace a Workspace, which holds it as its
 * first Project. The confirm says what moves and who comes along.
 */
export function ChangeKindSection({ project, busy, act, onMoved, onClose }: ChangeKindSectionProps) {
  if (project.workspaceId || (project.shared && project.role !== "owner")) return null;
  const makeWorkspace = () =>
    act(() => api.makeProjectAWorkspace(project.id), "Couldn't make it a Workspace", async (workspace) => {
      await onMoved();
      onClose();
      window.location.hash = hashFor({ kind: "workspace", id: (workspace as { id: string }).id });
    });
  return (
    <section className="panel-section" aria-label="Change its kind">
      <Heading level={3}>Change its kind</Heading>
      <ConfirmButton disabled={busy} confirmLabel={`Make ${project.name} a Workspace`} onConfirm={makeWorkspace}>
        Make it a Workspace
      </ConfirmButton>
      <p className="hint">
        A Workspace called {project.name} is made with you as its owner. This project moves into it as its first Project, with its tasks,
        documents and manager chats{project.shared ? ", and everyone on it joins the Workspace with the role they have here" : ""}.
        {project.areaIds.length > 0 && " The Workspace is filed under the same Area."}
      </p>
    </section>
  );
}
