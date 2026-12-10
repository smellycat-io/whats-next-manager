import { useState, type FormEvent } from "react";
import { authSession } from "../api";
import { messageOf } from "../errors";

interface SignUpFormProps {
  /** The invite link's token; signing up is only allowed with one. */
  inviteToken: string;
  onSignedIn: () => void;
  /** Back to signing in with an existing account. */
  onCancel: () => void;
}

/**
 * Creates an account for someone who opened an invite link: email and
 * password, then the code Cognito emails, then they're signed in and the
 * join screen takes over.
 */
export function SignUpForm({ inviteToken, onSignedIn, onCancel }: SignUpFormProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  // Once the account exists, the form asks for the emailed code.
  const [awaitingCode, setAwaitingCode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (actionError) {
      setError(messageOf(actionError));
    } finally {
      setBusy(false);
    }
  }

  const address = email.trim();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      if (!awaitingCode) {
        await authSession.signUp(address, password, inviteToken);
        setAwaitingCode(true);
        return;
      }
      await authSession.confirmSignUp(address, code.trim());
      await authSession.signIn(address, password);
      onSignedIn();
    });
  };

  const resend = () =>
    void run(async () => {
      await authSession.resendSignUpCode(address);
      setNotice(`Sent a new code to ${address}.`);
    });

  return (
    <main className="sign-in">
      <form onSubmit={submit}>
        <h1>Create your account</h1>
        {awaitingCode ? (
          <>
            <p className="muted">We emailed a code to {address}. Enter it to finish.</p>
            <label>
              Code
              <input autoFocus inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(event) => setCode(event.target.value)} required />
            </label>
          </>
        ) : (
          <>
            <p className="muted">You were invited to a project. Make an account to join it.</p>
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
          </>
        )}
        {error && <p className="status error">{error}</p>}
        {notice && <p className="status">{notice}</p>}
        <button type="submit" disabled={busy}>
          {busy ? "One moment…" : awaitingCode ? "Finish" : "Create account"}
        </button>
        {awaitingCode ? (
          <button type="button" className="link-button" disabled={busy} onClick={resend}>
            Send a new code
          </button>
        ) : (
          <button type="button" className="link-button" onClick={onCancel}>
            I already have an account
          </button>
        )}
      </form>
    </main>
  );
}
