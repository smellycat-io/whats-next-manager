import { withPasswordLink, type CustomMessageEvent } from "./auth/password-link";

/** Cognito CustomMessage trigger entry point; WEB_ORIGIN is the hosted web app's https origin. */
export async function handler(event: CustomMessageEvent): Promise<CustomMessageEvent> {
  return withPasswordLink(event, process.env.WEB_ORIGIN ?? "");
}
