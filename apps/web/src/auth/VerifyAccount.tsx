import { useEffect, useState } from "react";
import { authSession } from "../api";
import { cognitoCode } from "life-dashboard-auth";
import { messageOf } from "life-dashboard-api-client";
import type { EmailLink } from "./email-link";
import { Heading } from "../layout/Heading";

interface VerifyAccountProps {
  link: EmailLink;
  /** Called once the account is verified, to go on to signing in. */
  onVerified: () => void;
  /** Leaves this screen without verifying. */
  onCancel: () => void;
}

/** Opened from a verify-account link: confirms the account, then hands over to sign-in. */
export function VerifyAccount({ link, onVerified, onCancel }: VerifyAccountProps) {
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    authSession.confirmSignUp(link.email, link.code).then(onVerified, (confirmError: unknown) => {
      // Opening the link a second time: the account is already verified.
      if (cognitoCode(confirmError) === "NotAuthorizedException") onVerified();
      else setError(messageOf(confirmError));
    });
    // Runs once per link; onVerified only moves on to sign-in.
  }, [link]);

  async function sendNewLink() {
    setError(null);
    try {
      await authSession.resendSignUpCode(link.email);
      setNotice(`A new link is on its way to ${link.email}.`);
    } catch (sendError) {
      setError(messageOf(sendError));
    }
  }

  return (
    <main className="sign-in">
      <div>
        <Heading level={1}>Verify your account</Heading>
        <p className="muted">{link.email}</p>
        {!error && !notice && <p className="muted">Verifying…</p>}
        {error && <p className="status error">{error}</p>}
        {notice && <p className="status">{notice}</p>}
        {error && (
          <button type="button" className="link-button" onClick={() => void sendNewLink()}>
            Email me a new link
          </button>
        )}
        <button type="button" className="link-button" onClick={onCancel}>
          Back to sign in
        </button>
      </div>
    </main>
  );
}
