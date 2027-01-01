import { useEffect, useState } from "react";
import type { ConnectRequest } from "life-dashboard-shared-types";
import { messageOf } from "life-dashboard-api-client";
import { api } from "../api";
import { deniedRedirect } from "./connect-link";

/**
 * Asks the signed-in person whether an app (their Claude) may use What's
 * Next as them, then sends the browser back to it (AGENT.md, Claude connector).
 */
export function ConnectPage({ request, onCancel }: { request: ConnectRequest; onCancel: () => void }) {
  const [name, setName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [allowing, setAllowing] = useState(false);
  const returnsTo = new URL(request.redirectUri).host;

  useEffect(() => {
    api.connectingApp(request.clientId).then(({ name: appName }) => setName(appName), (loadError) => setError(`This connection link doesn't work: ${messageOf(loadError)}`));
  }, [request.clientId]);

  async function allow() {
    setAllowing(true);
    try {
      window.location.assign((await api.approveConnection(request)).redirectTo);
    } catch (allowError) {
      setError(`Couldn't connect: ${messageOf(allowError)}`);
      setAllowing(false);
    }
  }

  return (
    <div className="join-page">
      <div className="join-card">
        {error ? (
          <p className="status error">{error}</p>
        ) : !name ? (
          <p className="empty">Checking…</p>
        ) : (
          <>
            <p>
              Let <strong>{name}</strong> ({returnsTo}) use What's Next as you?
            </p>
            <p className="hint">
              It can see and change everything you can: your Areas and projects, and the Workspaces and Projects you're on, with your role in each. You can disconnect it any time under Connect Claude.
            </p>
          </>
        )}
        <div className="join-actions">
          {name && !error && (
            <button type="submit" disabled={allowing} onClick={() => void allow()}>
              {allowing ? "Connecting…" : "Allow"}
            </button>
          )}
          <button type="button" className="quiet" onClick={() => (error ? onCancel() : window.location.assign(deniedRedirect(request)))}>
            {error ? "Go to my to-dos" : "Don't allow"}
          </button>
        </div>
      </div>
    </div>
  );
}
