import { useState, type FormEvent } from "react";
import { messageOf } from "../errors";

interface SetPasswordFormProps {
  email: string;
  /** A line above the form, saying why a password is needed. */
  intro?: string;
  /** Sets the password and signs in. */
  save: (password: string) => Promise<void>;
  onSignedIn: () => void;
  /** Offered after a failure, when a fresh set-password link might help. */
  sendNewLink?: () => Promise<void>;
}

/** Choose a password, then sign straight in: from a set-password link, or after signing in with a temporary password. */
export function SetPasswordForm({ email, intro, save, onSignedIn, sendNewLink }: SetPasswordFormProps) {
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
      await save(password);
      onSignedIn();
    } catch (saveError) {
      setError(messageOf(saveError));
      setSaving(false);
    }
  }

  async function requestNewLink(send: () => Promise<void>) {
    setError(null);
    try {
      await send();
      setNotice(`A new link is on its way to ${email}.`);
    } catch (sendError) {
      setError(messageOf(sendError));
    }
  }

  return (
    <main className="sign-in">
      <form onSubmit={submit}>
        <h1>Set your password</h1>
        <p className="muted">{email}</p>
        {intro && <p className="muted">{intro}</p>}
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
            {sendNewLink && (
              <button type="button" className="link-button" onClick={() => void requestNewLink(sendNewLink)}>
                Email me a new link
              </button>
            )}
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
