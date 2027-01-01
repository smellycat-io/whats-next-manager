import { useState, type FormEvent } from "react";
import { authErrorText } from "life-dashboard-auth";
import { authSession } from "../api";
import { Heading } from "../layout/Heading";

interface SignUpFormProps {
  /** Opened from an invite link, whose join screen follows signing in. */
  invited: boolean;
  /** Back to signing in with an existing account. */
  onCancel: () => void;
}

/**
 * Anyone can make an account: email and password, then the verify link
 * Cognito emails, which opens the app and confirms the account.
 */
export function SignUpForm({ invited, onCancel }: SignUpFormProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  // Once the account exists, the form says to open the emailed link.
  const [created, setCreated] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (actionError) {
      setError(authErrorText(actionError, { InvalidParameterException: "Enter a full email address, like name@example.com." }));
    } finally {
      setBusy(false);
    }
  }

  const address = email.trim();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      await authSession.signUp(address, password);
      setCreated(true);
    });
  };

  const resend = () =>
    void run(async () => {
      await authSession.resendSignUpCode(address);
      setNotice(`Sent a new link to ${address}.`);
    });

  if (created) {
    return (
      <main className="sign-in">
        <div>
          <Heading level={1}>Check your email</Heading>
          <p className="muted">We sent a link to {address}. Open it to verify your account, then sign in.</p>
          {error && <p className="status error">{error}</p>}
          {notice && <p className="status">{notice}</p>}
          <button type="button" className="link-button" disabled={busy} onClick={resend}>
            Send a new link
          </button>
          <button type="button" className="link-button" onClick={onCancel}>
            Back to sign in
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="sign-in">
      <form onSubmit={submit}>
        <Heading level={1}>Create your account</Heading>
        {invited && <p className="muted">You were invited to a project. Make an account to join it.</p>}
        <label>
          Email
          <input type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required />
        </label>
        <label>
          Password
          <input
            type="password"
            autoComplete="new-password"
            minLength={8}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </label>
        <p className="muted">At least 8 characters, with upper and lower case letters and a number.</p>
        {error && <p className="status error">{error}</p>}
        <button type="submit" disabled={busy}>
          {busy ? "One moment…" : "Create account"}
        </button>
        <button type="button" className="link-button" onClick={onCancel}>
          I already have an account
        </button>
      </form>
    </main>
  );
}
