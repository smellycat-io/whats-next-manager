import { usableInviteLink } from "../lib/invite-links";

/**
 * The fields of Cognito's PreSignUp trigger event this module reads (see
 * the Cognito developer guide, "Pre sign-up Lambda trigger"). Typed here
 * rather than pulling in @types/aws-lambda for one shape.
 */
export interface PreSignUpEvent {
  triggerSource: string;
  request: {
    /** What the client passed as ClientMetadata to SignUp. */
    clientMetadata?: Record<string, string>;
  };
}

// Accounts an admin creates (the emailed set-password invite) need no link.
const ADMIN_CREATE_USER = "PreSignUp_AdminCreateUser";
export const INVITE_NEEDED = "Signing up needs a working invite link";

/**
 * Lets someone sign themselves up only with a working invite link
 * (COLLABORATION.md, Signing up): the web app passes the link's token as
 * `inviteToken` in ClientMetadata. Every other self sign-up is refused.
 * Joining the Project still happens after sign-in, through /invites/accept.
 */
export async function requireInviteToSignUp<T extends PreSignUpEvent>(event: T): Promise<T> {
  if (event.triggerSource === ADMIN_CREATE_USER) return event;
  try {
    await usableInviteLink(event.request.clientMetadata?.inviteToken);
  } catch {
    // Cognito shows this to the client as "PreSignUp failed with error …".
    throw new Error(INVITE_NEEDED);
  }
  return event;
}
