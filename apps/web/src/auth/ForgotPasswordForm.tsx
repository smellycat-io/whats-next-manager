import { useEffect, useState, type FormEvent } from "react";
import { RESEND_WAIT_SECONDS, emailProblem, requestPasswordLink, type PasswordLinkOutcome } from "life-dashboard-auth";
import { authSession } from "../api";
import { Heading } from "../layout/Heading";

interface ForgotPasswordFormProps {
  /** As typed on sign-in, if anything was. */
  initialEmail: string;
  onBack: () => void;
}

/**
 * Its own screen for a link that sets a new password, away from signing in.
 * The web's Cognito client says when no account has the email, so it does too.
 */
export function ForgotPasswordForm({ initialEmail, onBack }: ForgotPasswordFormProps) {
  const [email, setEmail] = useState(initialEmail);
  const [outcome, setOutcome] = useState<PasswordLinkOutcome | null>(null);
  const [sending, setSending] = useState(false);
  // After a link goes out, "Send again" waits a few seconds.
  const [waiting, setWaiting] = useState(false);
  const sentOnce = outcome?.sent === true;

  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setWaiting(false), RESEND_WAIT_SECONDS * 1000);
    return () => clearTimeout(timer);
  }, [waiting]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const problem = emailProblem(email);
    if (problem) {
      setOutcome({ sent: false, text: problem });
      return;
    }
    setSending(true);
    const result = await requestPasswordLink((address) => authSession.sendPasswordLink(address), email, true);
    setOutcome(result);
    setWaiting(result.sent);
    setSending(false);
  }

  return (
    <main className="forgot-password">
      <form onSubmit={submit} noValidate>
        <Heading level={1}>Forgot password</Heading>
        <p>Enter your email and we'll send you a link to set a new password.</p>
        <label>
          Email
          <input
            type="email"
            autoComplete="username"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              setOutcome(null);
            }}
            autoFocus
          />
        </label>
        {outcome && (
          <p className={outcome.sent ? "status" : "status error"} role="status">
            {outcome.text}
          </p>
        )}
        <button type="submit" disabled={sending || waiting}>
          {sending ? "Sending…" : sentOnce ? "Send again" : "Send reset link"}
        </button>
        <button type="button" className="link-button" onClick={onBack}>
          Back to sign in
        </button>
      </form>
    </main>
  );
}
