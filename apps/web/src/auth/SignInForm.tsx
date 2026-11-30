import { useState, type FormEvent } from "react";
import { authSession } from "../api";
import { messageOf } from "../errors";

/** Email and password sign-in; calls onSignedIn once Cognito accepts them. */
export function SignInForm({ onSignedIn }: { onSignedIn: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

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

  return (
    <main className="sign-in">
      <form onSubmit={submit}>
        <h1>What's Next</h1>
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
        <button type="submit" disabled={signingIn}>
          {signingIn ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </main>
  );
}
