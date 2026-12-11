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

export const PASSWORD_LINK_SUBJECT = "Set your What's Next password";
export const VERIFY_LINK_SUBJECT = "Verify your What's Next account";

interface LinkEmail {
  /** The web app screen the link opens. */
  page: "set-password" | "verify";
  subject: string;
  action: string;
  linkText: string;
  validity: string;
}

const SET_PASSWORD: LinkEmail = {
  page: "set-password",
  subject: PASSWORD_LINK_SUBJECT,
  action: "set your What's Next password",
  linkText: "Set my password",
  validity: "It works for one hour.",
};
const VERIFY: LinkEmail = {
  page: "verify",
  subject: VERIFY_LINK_SUBJECT,
  action: "verify your What's Next account",
  linkText: "Verify my account",
  validity: "It works for 24 hours.",
};

/** Which Cognito code emails become links; every other message keeps Cognito's default. */
const LINK_EMAILS: Record<string, LinkEmail> = {
  CustomMessage_ForgotPassword: SET_PASSWORD,
  CustomMessage_SignUp: VERIFY,
  CustomMessage_ResendCode: VERIFY,
};

/** The web app link that opens a screen for this email and code. */
function emailLink(webOrigin: string, page: LinkEmail["page"], email: string, code: string): string {
  // In the fragment, so the email and code never reach CloudFront's logs.
  return `${webOrigin}/#${page}?email=${encodeURIComponent(email)}&code=${code}`;
}

/**
 * Turns Cognito's code emails into links into the web app: the
 * forgot-password code into a set-password link, and the sign-up code into
 * a verify-account link (ARCHITECTURE.md, Sign-in).
 */
export function withEmailLinks(event: CustomMessageEvent, webOrigin: string): CustomMessageEvent {
  const email = LINK_EMAILS[event.triggerSource];
  if (!email) return event;
  // Cognito replaces codeParameter with the real code after this returns,
  // and rejects a message that doesn't contain it.
  const link = emailLink(webOrigin, email.page, event.request.userAttributes.email, event.request.codeParameter);
  event.response.emailSubject = email.subject;
  event.response.emailMessage =
    `<p>Use this link to ${email.action}:</p>` +
    `<p><a href="${link}">${email.linkText}</a></p>` +
    `<p>${email.validity} If you didn't ask for it, you can ignore this email.</p>`;
  return event;
}
