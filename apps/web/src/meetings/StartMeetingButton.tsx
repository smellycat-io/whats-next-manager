import { useEffect, useState } from "react";
import type { Meeting } from "life-dashboard-shared-types";
import { messageOf } from "life-dashboard-api-client";
import { api } from "../api";

interface StartMeetingButtonProps {
  workspaceId: string;
  /** Tags the meeting to this Project of the Workspace. */
  projectId?: string;
}

/**
 * Starts a Google Meet as the Workspace's connected Google account and opens
 * it in a new tab (MEETINGS.md). Hidden until an account is connected.
 */
export function StartMeetingButton({ workspaceId, projectId }: StartMeetingButtonProps) {
  const [account, setAccount] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [meeting, setMeeting] = useState<Meeting | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    api
      .listMeetings(workspaceId)
      .then((loaded) => current && setAccount(loaded.account))
      .catch(() => current && setAccount(null));
    return () => {
      current = false;
    };
  }, [workspaceId]);

  if (!account) return null;

  async function start() {
    // Opened now, while the click still counts, so the browser doesn't block it.
    const tab = window.open("", "_blank");
    setStarting(true);
    setError(null);
    try {
      const started = await api.startMeeting(workspaceId, projectId ? { projectId } : {});
      setMeeting(started);
      if (tab) tab.location.href = started.meetingUri;
    } catch (startError) {
      tab?.close();
      setError(`Couldn't start the meeting: ${messageOf(startError)}`);
    } finally {
      setStarting(false);
    }
  }

  return (
    <div className="start-meeting">
      <button type="button" onClick={() => void start()} disabled={starting} title={`Made as ${account}`}>
        {starting ? "Starting…" : "Start a meeting"}
      </button>
      {meeting && (
        <span className="hint">
          <a href={meeting.meetingUri} target="_blank" rel="noreferrer">
            {meeting.meetingCode}
          </a>{" "}
          <button type="button" className="quiet" onClick={() => void navigator.clipboard.writeText(meeting.meetingUri)}>
            Copy link
          </button>
        </span>
      )}
      {error && <span className="status error">{error}</span>}
    </div>
  );
}
