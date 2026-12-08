import { useState, type FormEvent } from "react";
import { authSession } from "../api";
import { messageOf } from "../errors";

interface SignInFormProps {
  onSignedIn: () => void;
  /** Offered when the person opened an invite link, who may have no account yet. */
  onSignUp?: () => void;
}

/** Email and password sign-in, or a link to set a password; calls onSignedIn once Cognito accepts them. */
export function SignInForm({ onSignedIn, onSignUp }: SignInFormProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSigningIn(true);
    setError(null);
    try {
      await authSession.signIn(email.trim(), password);
      onSignedIn();
    } catch (signInError) {
      setError(messageOf(signInError));
      setSigningIn(false);
    }
  }

  async function sendLink() {
    const address = email.trim();
    if (!address) {
      setError("Enter your email first.");
      return;
    }
    setError(null);
    try {
      await authSession.sendPasswordLink(address);
      setNotice(`Check ${address} for a link to set your password.`);
    } catch (sendError) {
      setError(messageOf(sendError));
    }
  }

  return (
    <main className="sign-in">
      <form onSubmit={submit}>
        <h1>What's Next</h1>
        {onSignUp && (
          <p className="muted">
            You were invited to a project. Sign in to join it, or{" "}
            <button type="button" className="link-button" onClick={onSignUp}>
              create an account
            </button>
            .
          </p>
        )}
        <label>
          Email
          <input type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required />
        </label>
        <label>
          Password
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </label>
        {error && <p className="status error">{error}</p>}
        {notice && <p className="status">{notice}</p>}
        <button type="submit" disabled={signingIn}>
          {signingIn ? "Signing in…" : "Sign in"}
        </button>
        <button type="button" className="link-button" onClick={() => void sendLink()}>
          New here or forgot your password? Email me a link
        </button>
      </form>
    </main>
  );
}
