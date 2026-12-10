import { requireInviteToSignUp, type PreSignUpEvent } from "./auth/invite-sign-up";

/** Cognito PreSignUp trigger entry point; TABLE_NAME is where invite links live. */
export async function handler(event: PreSignUpEvent): Promise<PreSignUpEvent> {
  return requireInviteToSignUp(event);
}
