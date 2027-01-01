import { useEffect, useState, type FormEvent } from "react";
import type { OwnKey } from "life-dashboard-shared-types";
import { messageOf } from "life-dashboard-api-client";
import { api } from "../api";
import { ConfirmButton } from "../projects/ConfirmButton";
import { Heading } from "../layout/Heading";

/**
 * The person's own Anthropic API key (PRICING.md, Pro with your own key):
 * their Claude replies run on it, uncounted. Only its last 4 characters
 * ever come back.
 */
export function OwnKeySetting() {
  const [saved, setSaved] = useState<OwnKey | null>(null);
  const [key, setKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.getOwnKey().then(setSaved, (loadError) => setError(messageOf(loadError)));
  }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSaving(true);
    try {
      setSaved(await api.saveOwnKey(key));
      setKey("");
    } catch (saveError) {
      setError(messageOf(saveError));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    setError(null);
    try {
      setSaved(await api.removeOwnKey());
    } catch (removeError) {
      setError(messageOf(removeError));
    }
  }

  return (
    <>
      <Heading level={2}>Your own Anthropic API key</Heading>
      <p>With your own key, the manager on Claude runs on it, and your replies and AI jobs aren't counted. Anthropic bills you for what it uses.</p>
      {saved === null && !error && <p className="empty">Loading…</p>}
      {saved?.last4 && (
        <>
          <p>Saved: the key ending in {saved.last4}.</p>
          <ConfirmButton confirmLabel="Remove it" onConfirm={() => void remove()}>
            Remove
          </ConfirmButton>
        </>
      )}
      {saved && !saved.last4 && (
        <form onSubmit={save} className="own-key">
          <label>
            API key
            <input type="password" autoComplete="off" spellCheck={false} placeholder="sk-ant-…" value={key} onChange={(event) => setKey(event.target.value)} required />
          </label>
          <button type="submit" disabled={saving || key.trim() === ""}>
            {saving ? "Checking…" : "Save"}
          </button>
        </form>
      )}
      {error && <p className="status error">{error}</p>}
    </>
  );
}
