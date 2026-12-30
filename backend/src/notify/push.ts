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
