# Meetings: Google Meet, transcripts and Claude in the room

What's Next works with Google Meet instead of running its own video calls.
It knows when a Workspace meets, files each meeting's transcript in the
Workspace's Documents, and shows each project where it was discussed.
During a meeting, Claude listens, drafts changes to tasks and Projects,
and answers questions in text. Everyone reviews the drafts when the
meeting ends.

Status: designed, not built. Elise chose this route on 2026-12-15. Claude
answers in text in the meeting first; a bot that speaks in the call comes
later (Later, below).

## Google setup (Elise, once per Workspace)

- **A Google Workspace plan with recording and transcripts.** We believe
  that means Business Standard or higher. Gemini's "Take notes for me" is
  optional: when a meeting has its notes, they're imported too.
- **A Google Cloud project**, the one the Drive links in AI-MANAGER.md
  need, with the Meet API, Meet Media API, Workspace Events API, Calendar
  API and Drive API turned on. Its OAuth client is "Internal" to PIN's
  domain, which can mean no Google verification review.
- **Enrollment in the Meet Media API developer preview**, which Google
  approves. Until then, step 1 of the build order (after-meeting review)
  works without it.
- **A Workspace admin's approval**, so What's Next can see the domain's
  meetings, not only those of whoever connected. This is a one-time
  domain-wide grant. Without it, each person connects their own Google
  account and we see the meetings they host.

The Google connection is the multi-account one from ROADMAP.md, "Several
emails, one account". It's built once and used for Drive, Calendar and
Meet.

## Starting meetings (built)

Anyone on a Workspace (members and owners) can start a Google Meet from
its page, or from one of its Projects' pages, which tags the meeting to
that Project. Every meeting is made as **one Google account** for the
Workspace, such as a meetings address in PIN's Google Workspace, so all
recordings and transcripts land in that account's Drive, where the
import step picks them up.

- `GET /workspaces/:id/meetings`: `{ account, meetings }`, the connected
  address (null if none) and the 20 newest meetings, for everyone on the
  Workspace. `POST /workspaces/:id/meetings` `{ title?, projectId? }`: makes
  the Meet through the Meet API (`spaces.create`) and records it (members
  and owners; 409 when no account is connected).
- Meetings are **open**: anyone with the link joins without knocking.
  The meetings account is never in the call to let people in, and only the
  Workspace's people get the link.
- The OAuth client and each Workspace's account (its address and refresh
  token) are one JSON secret, `life-dashboard-google-meet-<env>`, read by
  the API Lambda and re-read every 5 minutes. `scripts/connect-google-meet.mjs
  <env> <workspaceId>` connects an account: the meetings account signs in
  to Google in a browser, and the script stores the result. The only scope
  it asks for is `meetings.space.created` (plus the account's address).
- The web app shows **Start a meeting** only once an account is connected.
  It opens the Meet in a new tab and shows its code, with Copy link.

## Which meetings count

- **Started from What's Next** (above). Still to come: from the chat, and
  scheduling one ahead with a Calendar invite for the project's people.
- **Made elsewhere.** Meetings on the Workspace's calendars whose invitees
  include people on the Workspace are picked up by a check every 15
  minutes (Calendar and Meet's conference records). Ones with no project
  tag are matched to a project by the manager from the title, invitees
  and transcript. A meeting it can't place goes to the Workspace as a
  whole.
- Open question: every PIN meeting, or only those with a What's Next
  project's people invited.

## During the meeting: Claude in the room (text)

- **The What's Next panel in Meet**, built with the Meet add-ons kit. It
  has two tabs:
  - **Changes:** the live draft list (new task, edit, done, new
    Project), each with the transcript line it came from. Anyone can
    edit or remove a draft, or add one by hand.
  - **Ask Claude:** people type a question, or say "Claude, …" out loud.
    Claude answers in the panel within a few seconds, with the Workspace's
    tasks, documents and earlier meetings as context. The answers are also
    saved in the meeting's notes.
- **Listening.** Through the Meet Media API, the Lambda behind the add-on
  starts a media session for the meeting. Everyone in the meeting should
  be told that the app is listening; if Meet doesn't show it, the panel
  and a chat line do. The audio goes to a live
  transcription service (Amazon Transcribe streaming, with speakers told
  apart and labeled from Meet's participant list). Nothing is recorded by
  us: only the text is kept.
- **Drafting.** Every 30 seconds, or right away when someone says
  "Claude", the manager (Claude Haiku) reads the new transcript lines with
  the drafts so far and the Workspace's context. It adds, changes or
  removes drafts with tools (`draft_task`, `draft_update`, `draft_done`,
  `draft_project`, `draft_note`), so "actually, give that to Dana" edits the
  existing draft. When it's addressed, it answers in the panel. It never
  speaks up uninvited in this first version.
- **Where it runs.** A media session lasts as long as the meeting, which
  is too long for a Lambda, so it runs as an ECS Fargate task started per
  meeting and stopped when the meeting ends. That's new infrastructure, as
  is the transcription service's permission; both come with a `cdk diff`
  for sign-off.

## When the meeting ends

1. **The review.** Everyone in the meeting who is on the Workspace sees
   the Changes list in the panel and in What's Next, under the meeting.
   They can accept all, accept one, edit or reject. Only accepted changes
   are made, as the person who accepted them. Who may accept: see Open
   questions. Drafts nobody reviews within 7 days expire. This review is
   the confirm step that AGENT.md asks for.
2. **The record.** When Google's transcript is ready (usually some
   minutes later), it replaces our live one in Documents › Meetings ›
   <month> › <date> <title>. That note holds the attendees, the
   transcript, Gemini's notes if any, Claude's Q&A and the list of
   accepted changes.
3. **Tagging.** The manager marks each stretch of the transcript that's
   about a project (a few lines, with the speaker and time). It also
   saves decisions and dates to that project's key dates, as the chat
   listener does.

## On each project dashboard: Discussed here

A timeline, newest first, of every place the project came up:

- meeting excerpts: the quote, who said it and when, and a link that
  opens the transcript at that line;
- `#general` messages the manager tied to the project;
- documents that mention it, with the matching passage.

It has a search box, and a filter by kind (meetings, chat, documents).

## Data model (new items)

| PK | SK | type | attributes |
|---|---|---|---|
| `WORKSPACE#<id>` | `MEETING#<meetingId>` | `MEETING` | title, meetCode, spaceName, conferenceRecord, startedAt, endedAt, projectIds, attendees, liveState (listening/ended), transcriptState (live/google/none), noteItemId |
| `WORKSPACE#<id>` | `MEETING_DRAFT#<meetingId>#<draftId>` | `MEETING_DRAFT` | kind (task/update/done/project/note), fields, sourceLine (speaker, time, text), status (draft/accepted/rejected/expired), decidedBy, resultId |
| `WORKSPACE#<id>` | `MENTION#<projectId>#<at>#<id>` | `MENTION` | source (meeting/chat/document), sourceId, quote, speaker, at, link |
| `WORKSPACE#<id>` | `GOOGLE_LINK` | `GOOGLE_LINK` | the connected Google domain, how meetings are seen (domain grant or per person), checkedThrough |

The live transcript lines sit in S3 next to the Drive files during the
meeting, not in DynamoDB.

## Build order

1. **The Google connection**, multi-account and shared with Drive and
   Calendar.
2. **After-meeting import:** the 15-minute check, transcripts and Gemini
   notes into Documents, the manager's draft changes from the transcript,
   and the review screen in What's Next. No preview API and no new AWS
   resources (it runs on the existing Lambdas).
3. **Discussed here** on project dashboards, and Start a meeting.
4. **The Meet panel** (add-on): the Changes list and Ask Claude by typing.
5. **Live listening** through the Media API: Transcribe streaming,
   drafting every 30 seconds, and "Claude, …" answered in the panel. This
   needs the preview enrollment and the Fargate task (sign-off).

## Later

- **Claude speaking in the call:** a bot that joins as a participant and
  answers out loud (text to speech through Amazon Polly), possibly
  chiming in uninvited when something conflicts with a deadline. This
  depends on whether the Media API can send audio by then. If it can't,
  it's a bot that runs a browser on a server, which is more fragile.
- **Our own video calls** (Amazon Chime SDK), if Meet stops being enough.
  Transcripts would land in the same place, so nothing above changes.

## To check in Google's documentation before step 5

These come from memory, not from Google's current Meet Media API pages,
which couldn't be read on 2026-12-15:

- that the Media API is receive-only (so Claude can't speak through it);
- whether it's still a developer preview and how enrollment works;
- its requirements: who must start the session, whether the app must be
  a Meet add-on, limits on which meetings and participants it works with,
  and how participants are told;
- that it gives raw audio, not captions, so a separate speech-to-text
  service is needed.

## Open questions for Elise

1. PIN's Google Workspace plan, and who its admin is.
2. Every PIN meeting, or only meetings with a project's people invited?
3. Who can accept the drafted changes at the end: anyone in the meeting
   who is on the Workspace, the project's members, or only whoever started
   the meeting?
4. Does PIN use Gemini's "Take notes for me" today?
