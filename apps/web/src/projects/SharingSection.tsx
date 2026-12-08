import type { Project } from "life-dashboard-shared-types";
import { ConfirmButton } from "./ConfirmButton";

interface SharingSectionProps {
  project: Project;
  /** Whether anyone besides the user is on the shared Project. */
  othersOnIt: boolean;
  /** Whether the user is on it directly, rather than only through its Workspace. */
  onItDirectly: boolean;
  busy: boolean;
  onShare: () => void;
  onLeave: () => void;
  onMakePersonal: () => void;
}

/** Sharing a personal project, and leaving or un-sharing a shared one (COLLABORATION.md). */
export function SharingSection({ project, othersOnIt, onItDirectly, busy, onShare, onLeave, onMakePersonal }: SharingSectionProps) {
  if (!project.shared) {
    return (
      <section className="panel-section" aria-label="Sharing">
        <h3>Sharing</h3>
        <p className="hint">
          Share it to invite people. Its tasks keep their priority; their ladder level then comes from your Areas for it, and only
          you see those.
        </p>
        <button type="button" disabled={busy} onClick={onShare}>
          Share this project
        </button>
      </section>
    );
  }
  return (
    <section className="panel-section" aria-label="Sharing">
      <h3>Sharing</h3>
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
