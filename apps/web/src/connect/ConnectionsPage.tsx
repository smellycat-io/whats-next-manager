import { useEffect, useState } from "react";
import type { ClaudeConnection } from "life-dashboard-shared-types";
import { messageOf } from "life-dashboard-api-client";
import { api } from "../api";
import { ConfirmButton } from "../projects/ConfirmButton";
import { Heading } from "../layout/Heading";

/** How to connect your own Claude, and the connections you've made, to remove (AGENT.md, Claude connector). */
export function ConnectionsPage() {
  const [connections, setConnections] = useState<ClaudeConnection[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const url = `${window.location.origin}/mcp`;

  useEffect(() => {
    api.listConnections().then(setConnections, (loadError) => setError(`Couldn't load your connections: ${messageOf(loadError)}`));
  }, []);

  async function remove(connectionId: string) {
    try {
      await api.removeConnection(connectionId);
      setConnections((all) => all?.filter((connection) => connection.id !== connectionId) ?? null);
    } catch (removeError) {
      setError(`Couldn't disconnect it: ${messageOf(removeError)}`);
    }
  }

  return (
    <section className="connections" aria-label="Connect Claude">
      <Heading level={1}>Connect Claude</Heading>
      <p>Use What's Next from your own Claude, on the web, desktop or phone: ask it what's due, add tasks, file meeting notes into a tracker, log time.</p>
      <ol>
        <li>
          In Claude, open <strong>Plugins</strong> and add a <strong>custom connector</strong>.
        </li>
        <li>
          Name it What's Next, and paste this URL:{" "}
          <code>{url}</code>{" "}
          <button
            type="button"
            className="quiet"
            onClick={() => {
              void navigator.clipboard.writeText(url);
              setCopied(true);
            }}
          >
            {copied ? "Copied" : "Copy"}
          </button>
        </li>
        <li>Click Connect, then Allow here. Claude acts as you, with your role in each space, and every change shows up here right away.</li>
      </ol>
      <Heading level={2}>Your connections</Heading>
      {error && <p className="status error">{error}</p>}
      {connections === null ? (
        <p className="empty">Loading…</p>
      ) : connections.length === 0 ? (
        <p className="empty">Nothing connected yet.</p>
      ) : (
        <ul className="invite-links connection-list">
          {connections.map((connection) => (
            <li key={connection.id}>
              <span>
                {connection.clientName}
                <span className="hint">
                  {" "}
                  · connected {new Date(connection.createdAt).toLocaleDateString()}
                  {connection.lastUsedAt ? ` · last used ${new Date(connection.lastUsedAt).toLocaleDateString()}` : ""}
                </span>
              </span>
              <ConfirmButton confirmLabel="Disconnect" onConfirm={() => void remove(connection.id)}>
                Disconnect
              </ConfirmButton>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
