import { useState } from "react";
import { messageOf } from "life-dashboard-api-client";
import { Heading } from "../layout/Heading";
import { desktopNotificationsOn, desktopNotificationsSupported, turnOffDesktopNotifications, turnOnDesktopNotifications } from "../notifications/desktop";

/** Turning desktop notifications on or off for this browser (CHAT.md, Notifications). */
export function DesktopNotifications() {
  const [on, setOn] = useState(desktopNotificationsOn);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function change(turnOn: boolean) {
    setBusy(true);
    setError(null);
    try {
      await (turnOn ? turnOnDesktopNotifications() : turnOffDesktopNotifications());
      setOn(turnOn);
    } catch (changeError) {
      setError(`Couldn't turn them ${turnOn ? "on" : "off"}: ${messageOf(changeError)}`);
    }
    setBusy(false);
  }

  return (
    <>
      <Heading level={2}>Desktop notifications</Heading>
      {!desktopNotificationsSupported() ? (
        <p className="hint">This browser can't show notifications.</p>
      ) : on ? (
        <>
          <p>On in this browser: private messages, @mentions and the manager's reports pop up, even with this tab closed. Each chat's header chooses what notifies.</p>
          <button type="button" className="outline-button" disabled={busy} onClick={() => void change(false)}>
            Turn off desktop notifications
          </button>
        </>
      ) : (
        <>
          <p>Get a notification for private messages, @mentions and the manager's reports, even with this tab closed.</p>
          <button type="button" className="outline-button" disabled={busy} onClick={() => void change(true)}>
            Turn on desktop notifications
          </button>
        </>
      )}
      {error && <p className="status error">{error}</p>}
    </>
  );
}
