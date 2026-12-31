import { cognitoCode } from "./cognito-errors";

/** Seconds before "Send again" works, so a second tap doesn't send a second email at once. */
export const RESEND_WAIT_SECONDS = 15;

/** What the Forgot password screen shows after asking for a link. */
export interface PasswordLinkOutcome {
  sent: boolean;
  text: string;
}

/** Plain words for a bad email before anything is sent, or null when it looks fine. */
export function emailProblem(email: string): string | null {
  const address = email.trim();
  if (!address) return "Enter your email.";
  return looksLikeEmail(address) ? null : "Enter a full email address, like name@example.com.";
}

/** Something@domain.tld with no spaces; checked by hand, as a regex for it can backtrack on long input. */
function looksLikeEmail(address: string): boolean {
  const [local, domain, ...rest] = address.split("@");
  const dot = domain?.lastIndexOf(".") ?? -1;
  return rest.length === 0 && local.length > 0 && dot > 0 && dot < domain.length - 1 && !/\s/.test(address);
}

/**
 * Asks for a link that sets a new password, and says what happened in plain
 * words, never Cognito's own text. `confirmsAccounts` is whether the app's
 * Cognito client says when no account has the email: the web's does, the
 * phone's hides it (PreventUserExistenceErrors), so the phone can only say
 * a link goes out if there is an account.
 */
export async function requestPasswordLink(
  send: (email: string) => Promise<void>,
  email: string,
  confirmsAccounts: boolean,
): Promise<PasswordLinkOutcome> {
  const address = email.trim();
  try {
    await send(address);
  } catch (error) {
    return { sent: false, text: passwordLinkError(error) };
  }
  return {
    sent: true,
    text: confirmsAccounts ? `We sent a link to ${address}. It may take a minute.` : `If ${address} has an account, we sent it a link. It may take a minute.`,
  };
}

function passwordLinkError(error: unknown): string {
  switch (cognitoCode(error)) {
    case "UserNotFoundException":
      return "No account uses that email.";
    case "LimitExceededException":
    case "TooManyRequestsException":
      return "Too many tries for now. Wait a few minutes, then try again.";
    // An account whose email was never verified has nowhere to send the link.
    case "InvalidParameterException":
      return "That account isn't verified yet. Open the verify link we emailed when it was made.";
    case "NetworkError":
      return "Couldn't reach What's Next. Check your connection and try again.";
    default:
      return "Couldn't send the link. Try again in a minute.";
  }
}
