import { randomUUID } from "node:crypto";
import { TableItem, putItem, queryByPk, workspacePk } from "../db/client";
import { sortKeys } from "../db/keys";
import type { MeetSpace } from "../google/meet";

/** How many of a Workspace's meetings its list shows, newest first. */
const LISTED = 20;

export interface Meeting {
  id: string;
  title: string;
  meetingUri: string;
  meetingCode: string;
  projectId: string | null;
  startedBy: string;
  createdAt: string;
}

export function toMeeting(item: TableItem): Meeting {
  return {
    id: item.meetingId as string,
    title: item.title as string,
    meetingUri: item.meetingUri as string,
    meetingCode: item.meetingCode as string,
    projectId: (item.projectId as string | undefined) ?? null,
    startedBy: item.startedBy as string,
    createdAt: item.createdAt as string,
  };
}

/** Records a meeting made for a Workspace (MEETINGS.md, Data model). */
export async function recordMeeting(workspaceId: string, space: MeetSpace, fields: { title: string; projectId: string | null; startedBy: string }): Promise<Meeting> {
  const meetingId = randomUUID();
  const createdAt = new Date().toISOString();
  const item: TableItem = {
    pk: workspacePk(workspaceId),
    // Sorted by when it was made, so the newest come last in a query.
    sk: sortKeys.meeting.for(`${createdAt}#${meetingId}`),
    type: "MEETING",
    meetingId,
    title: fields.title,
    spaceName: space.name,
    meetingUri: space.meetingUri,
    meetingCode: space.meetingCode,
    projectId: fields.projectId ?? undefined,
    startedBy: fields.startedBy,
    createdAt,
  };
  await putItem(item);
  return toMeeting(item);
}

export async function listMeetings(workspaceId: string): Promise<Meeting[]> {
  const items = await queryByPk(workspacePk(workspaceId), sortKeys.meeting.prefix);
  return items.slice(-LISTED).reverse().map(toMeeting);
}
