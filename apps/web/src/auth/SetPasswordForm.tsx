import { useState, type FormEvent } from "react";
import { authSession } from "../api";
import { messageOf } from "../errors";
import type { PasswordLink } from "./password-link";

/** Opened from a set-password link: choose a password, then sign straight in. */
export function SetPasswordForm({ link, onSignedIn }: { link: PasswordLink; onSignedIn: () => void }) {
  const [password, setPassword] = useState("");
  const [repeated, setRepeated] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (password !== repeated) {
      setError("The two passwords don't match.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await authSession.setPassword(link.email, link.code, password);
      await authSession.signIn(link.email, password);
      onSignedIn();
    } catch (saveError) {
      setError(messageOf(saveError));
      setSaving(false);
    }
  }

  async function sendNewLink() {
    setError(null);
    try {
      await authSession.sendPasswordLink(link.email);
      setNotice(`A new link is on its way to ${link.email}.`);
    } catch (sendError) {
      setError(messageOf(sendError));
    }
  }

  return (
    <main className="sign-in">
      <form onSubmit={submit}>
        <h1>Set your password</h1>
        <p className="muted">{link.email}</p>
        <label>
          New password
          <input
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </label>
        <label>
          Same again
          <input
            type="password"
            autoComplete="new-password"
            value={repeated}
            onChange={(event) => setRepeated(event.target.value)}
            required
          />
        </label>
        <p className="muted">At least 8 characters, with upper and lower case letters and a number.</p>
        {error && (
          <p className="status error">
            {error}{" "}
            <button type="button" className="link-button" onClick={() => void sendNewLink()}>
              Email me a new link
            </button>
          </p>
        )}
        {notice && <p className="status">{notice}</p>}
        <button type="submit" disabled={saving}>
          {saving ? "Saving…" : "Set password and sign in"}
        </button>
      </form>
    </main>
  );
}
