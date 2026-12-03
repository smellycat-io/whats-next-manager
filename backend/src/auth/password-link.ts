/**
 * The fields of Cognito's CustomMessage trigger event this module reads and
 * writes (see the Cognito developer guide, "Custom message Lambda trigger").
 * Typed here rather than pulling in @types/aws-lambda for one shape.
 */
export interface CustomMessageEvent {
  triggerSource: string;
  request: {
    userAttributes: Record<string, string>;
    /** The placeholder Cognito swaps for the code after the trigger returns. */
    codeParameter: string;
  };
  response: {
    emailSubject?: string | null;
    emailMessage?: string | null;
    smsMessage?: string | null;
  };
}

const FORGOT_PASSWORD = "CustomMessage_ForgotPassword";
export const PASSWORD_LINK_SUBJECT = "Set your What's Next password";

/** The web app link that opens the set-password screen for this email and code. */
function passwordLink(webOrigin: string, email: string, code: string): string {
  // In the fragment, so the email and code never reach CloudFront's logs.
  return `${webOrigin}/#set-password?email=${encodeURIComponent(email)}&code=${code}`;
}

/**
 * Turns Cognito's forgot-password code email into a link that sets a new
 * password; every other message keeps Cognito's default. This is also how
 * new users get in (see "Inviting a user" in ARCHITECTURE.md), so nobody is
 * sent a temporary password.
 */
export function withPasswordLink(event: CustomMessageEvent, webOrigin: string): CustomMessageEvent {
  if (event.triggerSource !== FORGOT_PASSWORD) return event;
  // Cognito replaces codeParameter with the real code after this returns,
  // and rejects a message that doesn't contain it.
  const link = passwordLink(webOrigin, event.request.userAttributes.email, event.request.codeParameter);
  event.response.emailSubject = PASSWORD_LINK_SUBJECT;
  event.response.emailMessage =
    `<p>Use this link to set your What's Next password:</p>` +
    `<p><a href="${link}">Set my password</a></p>` +
    `<p>It works for one hour. If you didn't ask for it, you can ignore this email.</p>`;
  return event;
}
