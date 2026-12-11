import { useState, type FormEvent } from "react";
import { authSession } from "../api";
import { messageOf } from "../errors";
import { hasTemporaryPassword, isUnconfirmed } from "./cognito-errors";
import { SetPasswordForm } from "./SetPasswordForm";

interface SignInFormProps {
  onSignedIn: () => void;
  onSignUp: () => void;
  /** Opened from an invite link, so the person may have no account yet. */
  invited?: boolean;
  /** Filled in and shown on arrival, as after verifying an account. */
  initialEmail?: string;
  initialNotice?: string;
}

/** Email and password sign-in, or a link to set a password; calls onSignedIn once Cognito accepts them. */
export function SignInForm({ onSignedIn, onSignUp, invited, initialEmail = "", initialNotice }: SignInFormProps) {
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  // Signed in with the right password before opening the verify link.
  const [unverified, setUnverified] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [notice, setNotice] = useState<string | null>(initialNotice ?? null);
  const [setNewPassword, setSetNewPassword] = useState<((password: string) => Promise<void>) | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSigningIn(true);
    setError(null);
    setUnverified(false);
    try {
      const result = await authSession.signIn(email.trim(), password);
      if (result.kind === "newPasswordRequired") {
        // A function in state has to be wrapped, or React calls it as an updater.
        setSetNewPassword(() => result.setNewPassword);
        return;
      }
      onSignedIn();
    } catch (signInError) {
      setUnverified(isUnconfirmed(signInError));
      setError(isUnconfirmed(signInError) ? "Verify your account first, with the link we emailed you." : messageOf(signInError));
      setSigningIn(false);
    }
  }

  async function sendVerifyLink() {
    const address = email.trim();
    setError(null);
    setUnverified(false);
    try {
      await authSession.resendSignUpCode(address);
      setNotice(`Check ${address} for a link to verify your account.`);
    } catch (sendError) {
      setError(messageOf(sendError));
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
      setError(
        hasTemporaryPassword(sendError)
          ? "Your account still has the temporary password from your invite email. Sign in with it to choose your own."
          : messageOf(sendError),
      );
    }
  }

  if (setNewPassword) {
    return (
      <SetPasswordForm
        email={email.trim()}
        intro="That was a temporary password. Choose your own to finish signing in."
        save={setNewPassword}
        onSignedIn={onSignedIn}
      />
    );
  }

  return (
    <main className="sign-in">
      <form onSubmit={submit}>
        <h1>What's Next</h1>
        {invited && <p className="muted">You were invited to a project. Sign in to join it, or create an account.</p>}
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
        {unverified && (
          <button type="button" className="link-button" onClick={() => void sendVerifyLink()}>
            Email me a new verify link
          </button>
        )}
        {notice && <p className="status">{notice}</p>}
        <button type="submit" disabled={signingIn}>
          {signingIn ? "Signing in…" : "Sign in"}
        </button>
        <button type="button" className="link-button" onClick={onSignUp}>
          New here? Create an account
        </button>
        <button type="button" className="link-button" onClick={() => void sendLink()}>
          Forgot your password? Email me a link
        </button>
      </form>
    </main>
  );
}
