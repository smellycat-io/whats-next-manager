import { withEmailLinks, type CustomMessageEvent } from "./auth/email-links";

/** Cognito CustomMessage trigger entry point; WEB_ORIGIN is the hosted web app's https origin. */
export async function handler(event: CustomMessageEvent): Promise<CustomMessageEvent> {
  return withEmailLinks(event, process.env.WEB_ORIGIN ?? "");
}
