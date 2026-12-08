import { useEffect, useState } from "react";
import type { InvitePreview, JoinedByInvite } from "life-dashboard-shared-types";
import { ApiError } from "life-dashboard-api-client";
import { api } from "../api";
import { messageOf } from "../errors";
import { ROLE_LABELS } from "./members";

interface JoinPageProps {
  token: string;
  /** Called with what was joined, or with nothing when the user goes back without joining. */
  onDone: (joined?: JoinedByInvite) => void;
}

/** What an invite link joins, a Project or a Workspace, shown before accepting (COLLABORATION.md, In the apps). */
export function JoinPage({ token, onDone }: JoinPageProps) {
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    api.previewInvite(token).then(setPreview, (previewError) => setError(problemWith(previewError)));
  }, [token]);

  async function join() {
    setJoining(true);
    try {
      onDone(await api.acceptInvite(token));
    } catch (joinError) {
      setError(problemWith(joinError));
      setJoining(false);
    }
  }

  return (
    <div className="join-page">
      <div className="join-card">
        {error ? (
          <p className="status error">{error}</p>
        ) : !preview ? (
          <p className="empty">Checking the invite…</p>
        ) : preview.currentRole ? (
          <p>
            You're already on <strong>{preview.name}</strong> as {ROLE_LABELS[preview.currentRole].toLowerCase()}.
          </p>
        ) : (
          <p>
            Join {preview.kind === "workspace" ? "the Workspace " : ""}
            <strong>{preview.name}</strong> as {ROLE_LABELS[preview.role].toLowerCase()}?
          </p>
        )}
        <div className="join-actions">
          {preview && !error && (
            <button type="submit" disabled={joining} onClick={() => void join()}>
              {preview.currentRole ? "Open it" : joining ? "Joining…" : "Join"}
            </button>
          )}
          <button type="button" className="quiet" onClick={() => onDone()}>
            {error ? "Go to my to-dos" : "Not now"}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Says what's wrong with an invite in plain terms. */
function problemWith(error: unknown): string {
  if (error instanceof ApiError && error.status === 404) return "This invite link doesn't work any more. Ask for a new one.";
  if (error instanceof ApiError && error.status === 410) return "This invite link has expired. Ask for a new one.";
  return `Couldn't open the invite: ${messageOf(error)}`;
}
