import { CHAT_MANAGER_ID } from "life-dashboard-shared-types";
import { memberName } from "life-dashboard-task-rules";
import { devicesOf, removeDevice } from "../lib/push-devices";
import { type PushMessage, sendWebPush } from "./web-push";

/** How much of a message or comment a notification shows. */
export const PREVIEW_CHARS = 150;

export const preview = (text: string) => (text.length > PREVIEW_CHARS ? `${text.slice(0, PREVIEW_CHARS - 1)}…` : text);

/**
 * Sends a notification to every device someone turned notifications on
 * for, forgetting one its push service says is gone. One device failing
 * doesn't stop the rest.
 */
export async function pushToPerson(userId: string, message: PushMessage): Promise<void> {
  await Promise.all(
    (await devicesOf(userId)).map(async (device) => {
      try {
        if (!(await sendWebPush(device, message))) await removeDevice(userId, device.id);
      } catch (error) {
        console.error("Sending a notification failed", error);
      }
    }),
  );
}

/** How a notification names someone among a Project's people: the manager, a person, or "Someone" once they've left. */
export function nameAmong(people: { userId: string; email: unknown; displayName: unknown }[]): (userId: string) => string {
  return (userId) => {
    if (userId === CHAT_MANAGER_ID) return "Manager";
    const person = people.find((candidate) => candidate.userId === userId);
    return person ? memberName({ email: (person.email as string | null) ?? null, displayName: (person.displayName as string | null) ?? null }) : "Someone";
  };
}
