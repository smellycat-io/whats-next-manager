import { cognitoCode } from "./cognito-errors";

const TOO_MANY = "Too many tries for now. Wait a few minutes, then try again.";

/** What each Cognito failure means, in plain words for the person. */
const PLAIN: Record<string, string> = {
  NotAuthorizedException: "That email and password don't match.",
  UserNotFoundException: "No account uses that email.",
  UserNotConfirmedException: "Verify your account first, with the link we emailed you.",
  UsernameExistsException: "An account already uses that email. Sign in instead.",
  InvalidPasswordException: "Use at least 8 characters, with an uppercase letter, a lowercase letter and a number.",
  CodeMismatchException: "That link doesn't work any more. Ask for a new one below.",
  ExpiredCodeException: "That link has expired. Ask for a new one below.",
  LimitExceededException: TOO_MANY,
  TooManyRequestsException: TOO_MANY,
  TooManyFailedAttemptsException: TOO_MANY,
  NetworkError: "Couldn't reach What's Next. Check your connection and try again.",
};

/** For the second step of sign-in, where a mismatch is the authenticator app's code, not an emailed link. */
export const AUTHENTICATOR_CODE_ERRORS = { CodeMismatchException: "That code doesn't match. Enter the current one from your authenticator app." };

/**
 * A sign-in, sign-up or password failure in plain words, never Cognito's
 * own text. `overrides` word a code for one screen, such as a wrong
 * authenticator code; `fallback` is for anything else.
 */
export function authErrorText(error: unknown, overrides: Record<string, string> = {}, fallback = "Something went wrong. Try again in a minute."): string {
  const code = cognitoCode(error);
  // Cognito says too many wrong passwords with the same code as one wrong password.
  if (code === "NotAuthorizedException" && /attempts exceeded/i.test(error instanceof Error ? error.message : "")) return TOO_MANY;
  return (code && (overrides[code] ?? PLAIN[code])) || fallback;
}
