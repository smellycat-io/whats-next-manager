import { useState } from "react";
import type { Project, Workspace } from "life-dashboard-shared-types";
import { ConfirmButton } from "./ConfirmButton";
import { Heading } from "../layout/Heading";

interface SharingSectionProps {
  project: Project;
  /** Whether anyone besides the user is on the shared Project. */
  othersOnIt: boolean;
  /** Whether the user is on it directly, rather than only through its Workspace. */
  onItDirectly: boolean;
  busy: boolean;
  /** The Workspaces it could be shared into. */
  workspaces: Workspace[];
  /** Shares it, into a Workspace if one is chosen. */
  onShare: (workspaceId?: string) => void;
  onLeave: () => void;
  onMakePersonal: () => void;
}

/** Sharing a personal project, and leaving or un-sharing a shared one (COLLABORATION.md). */
export function SharingSection({ project, othersOnIt, onItDirectly, busy, workspaces, onShare, onLeave, onMakePersonal }: SharingSectionProps) {
  const [workspaceId, setWorkspaceId] = useState("");
  if (!project.shared) {
    return (
      <section className="panel-section" aria-label="Sharing">
        <Heading level={3}>Sharing</Heading>
        <p className="hint">
          Share it to invite people. Its tasks keep their priority; their ladder level then comes from your Areas for it, and only
          you see those.
        </p>
        {workspaces.length > 0 && (
          <select aria-label="Share into" value={workspaceId} onChange={(event) => setWorkspaceId(event.target.value)}>
            <option value="">Just with people I invite</option>
            {workspaces.map((workspace) => (
              <option key={workspace.id} value={workspace.id}>
                With everyone in {workspace.name}
              </option>
            ))}
          </select>
        )}
        <button type="button" disabled={busy} onClick={() => onShare(workspaceId || undefined)}>
          Share this project
        </button>
      </section>
    );
  }
  return (
    <section className="panel-section" aria-label="Sharing">
      <Heading level={3}>Sharing</Heading>
      {!onItDirectly ? (
        <p className="hint">You reach this project through its Workspace.</p>
      ) : project.workspaceId || othersOnIt || project.role !== "owner" ? (
        <ConfirmButton disabled={busy} confirmLabel="Leave for good" onConfirm={onLeave}>
          Leave this project
        </ConfirmButton>
      ) : (
        <>
          <p className="hint">You're the only one on it, so you can make it personal again.</p>
          <ConfirmButton disabled={busy} confirmLabel="Make it personal" onConfirm={onMakePersonal}>
            Make personal again
          </ConfirmButton>
        </>
      )}
    </section>
  );
}
