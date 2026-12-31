# Context Drive & AI Manager

Every **space** — a Workspace, a Project (personal or shared) or a life
Area — gets a **Drive** of context documents and an **AI manager** that
reads them. Meeting notes for PIN live in the PIN Workspace's Drive;
health notes in the Health Area's; a project's designs in that project's.
The manager answers questions about the space, summarizes, and turns
notes into tasks, with the space's documents and tasks as its context.

Status: steps 1 to 4 of the build order are built: folders, notes and
uploaded files (each space's **Documents** view), and the manager on
Ollama and Claude (each space's **Manager** view), which makes changes
itself and files whatever is dropped into it. Google Drive links are
designed.

## Spaces

| Space | Drive belongs to | Who can see it |
|---|---|---|
| Area | the user | only them (Areas are personal; household sharing is in `ROADMAP.md`) |
| Personal project | the user | only them |
| Shared Project | the Project | everyone on it, directly or through its Workspace |
| Workspace | the Workspace | everyone on it |

Roles follow `COLLABORATION.md`: viewers read documents and chats; members
add, edit, move and delete documents and use the manager; owners also
change the space's manager settings. A Workspace's manager sees the
Workspace's own Drive and its Projects' tasks (not yet their Drives); a
Project's manager sees only the Project's. Agents acting for the user
(delegated access) can't use the manager, since it spends money.

## The Drive

Shaped like Google Drive: folders that hold folders and items, with four
kinds of item.

- **Folder.** Has a name and a parent folder (none at the root).
- **Note.** A document written in the app, in Markdown: meeting notes,
  health notes, briefs. Edited in place, with the last editor and time.
- **File.** An upload of any type up to 50 MB (PDFs, images, design
  exports, Word files), stored privately in S3 (see Storage). Opening one
  shows it in a new browser tab when it's a PNG, JPEG, GIF, WebP, PDF or
  plain text, and downloads it otherwise (SVG and HTML can carry scripts,
  so they always download).
- **Google Drive link.** A file or folder in the user's own Google Drive,
  picked with Google's file picker and shown with its name, icon and an
  "Open in Google Drive" link. The manager can read a linked Google Doc,
  Sheet, Slides or PDF through the backend (see Google Drive).

Moving an item changes its parent; deleting a folder deletes what's in it,
after a two-click confirm. Names don't need to be unique (Google Drive's
rule), and sorting is folders first, then by name. Saving a note writes
the whole note, so when two people edit one at once the last save wins.

### What the manager reads

- **Notes:** their Markdown.
- **PDFs (up to 20 MB) and PNG, JPEG, GIF and WebP images (up to 5 MB):**
  sent to Claude as they are; Claude reads them itself.
- **Word files (.docx):** their text, pulled out with mammoth the first
  time the manager opens one and kept on the item as `extract`, cut to
  300 KB and marked `extractTruncated` if longer. `search_documents` also
  matches extracts.
- **Text files** (text/*, JSON, XML, CSV): their text, up to 200,000
  characters.
- **Anything else** (a ZIP, say): its name only.

Still designed, for later steps: extracts of PDFs and image descriptions
for Ollama (step 4), and Google Docs as text and Sheets as CSV (step 5).

## The AI manager

One manager per space, used in a chat panel on the space's page.

- **Reads:** the space's Drive (titles of everything, plus the extracts it
  opens), its tasks and their progress logs, and for a Workspace its
  Projects'. It doesn't get every document on every message: it gets the
  Drive's outline (folder tree, names, dates) and reads documents through
  a `read_document` tool when they're relevant, so a big Drive doesn't
  mean a big bill. A `search_documents` tool matches words in names and
  extracts.
- **Does:** answers questions ("what did we agree with MAF last week?"),
  summarizes, and suggests changes, which wait for the person who asked
  to confirm each one (below, Confirming changes). Its changing tools:
  `add_task` (name, description, deadline, importance; an assignee on a
  shared space; the Project, on a Workspace; the tracker row it carries
  out), `update_task` (below, Changing tasks), `add_note` (name,
  Markdown body, folder), `add_project` (on a
  Workspace; returns its id, so the same reply can fill it), and the
  tracker tools (TRACKER.md): `read_tracker`, `add_tracker_rows`,
  `update_tracker_rows` and `import_tracker` (an empty tracker only, from
  an .xlsx in Documents). Each runs with the asker's role: on a Workspace,
  a Project's tasks and tracker need them to be a member of that Project.
  A call missing a required field goes back to the model as a tool error
  to fix. A change the app refuses when it's confirmed is named to the
  person and stays waiting.
- **Says which task it adds.** An `add_task` line in the reply names the
  task, who it's for (the assignee's name) or that a shared task is
  unassigned, and its deadline: "Add task: Send the brief (due
  2027-01-10, for Sam Lee)". The assignee is checked when it's proposed,
  so an email not on the Project goes back to the model at once; on a
  Workspace a task with no `project_id` does too. Its instructions, in
  its own chats, team chat and task comments, ask it to say the same in
  its words (`NAME_NEW_TASKS`).
- **Records what it suggests and does** on the reply, as it goes
  (`actions`), so the chat lists every change: **Do it** and **Skip**
  while it waits, **Undo** once it's made. Undo deletes a task, note or
  added tracker row; puts an updated row's cells or a changed task's
  fields back; and deletes a
  Project it made, but only while nothing's been put in it. An import
  can't be undone. Members and owners undo, and on a Workspace's Project,
  only its members. Replies from before this keep their unconfirmed
  `proposals`, shown as not added.
- **Changing tasks** (decided 2026-12-29): `update_task` changes a task
  that's already there, by the id the context lists: everything the task
  panel can (name, description, deadline, importance, status (Done marks
  it done), the Lead (`assignee_email`) and everyone Involved
  (`involved_emails`, replacing the list) by email on a shared space,
  someone invited who hasn't joined included, estimated and actual
  cost or cost unknown, desk, program, and what it waits on); null clears
  a field. It can't delete a task. `waits_on` (the app's "Waits on",
  `blockedByTaskIds`) is a list of other tasks where it lives, each by
  name or id, and replaces the whole list ([] clears it). A name matches
  an open task's name in any case, or else part of one; no match, or
  several, goes back to the model with the candidates, so it asks the
  person which one they mean. The proposal names the tasks it will wait
  on, and keeps their ids, so Do it sets exactly those. The proposal names the task as it is now and the change
  in words ("Change task: Walk daily (due 2027-02-01, marked done)"); a
  wrong id goes back to the model at once. `read_task` shows a task in
  full first (fields, description, its epic's name (EPICS.md), what it
  waits on, every comment, latest progress), and
  the manager reads it before changing or answering about a task;
  @manager in a task's comments gets an answer there (COLLABORATION.md,
  Task comments). It runs through the app's own
  update (`lib/task-update.ts`), so the same checks apply; costs take the
  budget's edit. Undo puts back what those fields were, but only while
  nobody has changed them since. #general has it too. The Claude
  connector keeps its own `update_task`, which works from My tasks.
- **Confirming changes** (decided 2026-12-21; this replaces "no confirm
  step" from 2026-12-16). Every change the manager suggests, in every
  space (Home, Areas, personal and shared spaces, Manager chats, dumps,
  Ollama replies, `#general` and private chats), waits on the reply until
  the person who asked decides. They see **Do it** and **Skip** on each,
  and **Do all N** and **Skip all** when several wait. Everyone else
  sees "Waiting for <name>'s OK". Only that person can decide, and the
  change runs then, as them, with their role, so a change their role
  doesn't allow is refused. Nothing can be decided while the reply is
  still being written. A proposal stores its tool call (`tool`). A new
  Project or folder is promised its id (`plannedId`), so the same reply
  can file into it; Do all runs the proposals in order, so those work.
  A refused one stays waiting and is named in the error; the rest still
  go ahead. Deadline matching only ever suggests (DEADLINES.md). Your own
  Claude, through the connector, is the exception: it asks you before
  each tool call itself, so its changes run when you allow them there.
  API: `POST <chats>/:chatId/messages/:id/approve` and `/decline`, with
  `{ index }` or `{ all: true }`.
- **Writes through the same functions as the app,** as the person who
  asked, so roles and the audit trail apply unchanged.
- **Relation to the Journal agent:** the same engine. The Journal agent is
  the manager of the user's whole life (every Area, no single space); a
  space's manager is that engine scoped to one space's context.

### Dropping things in

The Manager's box takes files as well as text: **Attach**, or drag them
onto it. They're saved to the space's Documents first (top level), then
the question names them, and the manager reads them with `read_document`
(Word and .xlsx files as text, PDFs and images as they are). A paste too
long for a message (over 20,000 characters) is saved as a note, "Pasted
notes <date>", and attached the same way. A question can be just
attachments; its chat is then titled "Attached <names>".

Given meeting notes, transcripts or a tracker spreadsheet, the manager
files them (its instructions, `manager/conversation.ts`): reads every
attachment and puts each in a folder by what it is (`add_folder`,
`move_document`), reusing folders the space already has. Meeting notes go
in "Meeting notes". Several files of one kind share a folder named for
it; files alike in kind but about different things get the kind's folder
with one folder inside it for each ("Projects" › "Website", "Gala").
Each folder made and each move can be undone; a folder only once it's
empty. Then it picks or makes the Project; reads its tracker, importing an
attached spreadsheet into an empty one; updates and adds rows following
TRACKER.md's conventions; adds tasks for action items that belong to
people on the space; and ends with what it changed and anything that
looked wrong.

### Unzipping

A .zip in Documents reads as a list of what's in it, and `unzip_file`
unzips it into a new folder named after it (beside the zip, or in a
folder given), keeping the zip's own folders. Each file gets its type from
its extension and is then read like any other. Mac and Windows junk
(`__MACOSX`, `._*`, `.DS_Store`, `Thumbs.db`, `desktop.ini`) is skipped,
and the zip stays. Undo deletes the folder with everything in it.
Limits, so a zip bomb can't fill a Drive: up to 500 files and 200 MB
unzipped, each file within the 50 MB cap, and inflating stops at the size
the zip claims. Password-protected and Zip64 zips are refused with a
reason the manager passes on. It needs Documents edit, and it runs only in
the `ManagerReply` function, which can write to the files bucket; with
the local model (Ollama) it isn't offered, because the worker's tool calls
run in the API's short function.

A dump (anything attached, or a message over 2,000 characters) runs on
Sonnet 5.5 with up to 30 rounds of tool calls; other questions run on
Haiku 5.5 with up to 8 (`manager/model.ts`). Roughly $0.20 to $0.60 for a
two-hour meeting's notes and transcript.

### Choosing the model: Claude or Ollama

Each space has a **model** setting, `claude` or `ollama`, chosen by the
space's owners (for an Area or personal project, the user), in the Manager
view. It's `claude` until changed, the commercial default: it answers
anyone, any time, in seconds, at about a tenth of a cent a typical reply on
Haiku. `ollama` is for an owner who wants a space kept on their own Mac.
Built.

- **Claude** runs in AWS (built). Asking stores the question and an
  unfinished reply (`replyState: queued`), then invokes the
  `ManagerReply` Lambda asynchronously, so a long answer never meets API
  Gateway's 29-second limit. That Lambda runs the model with its tools
  (streamed, up to 15 minutes), saving what it's done and a heartbeat
  after each round, and writes the reply. The app checks
  every 2 seconds until the reply is done. A reply still unfinished after
  5 minutes shows as failed. The documents it reads are sent to
  Anthropic's API. Questions use Haiku 5.5, chosen for cost
  (`AGENT.md`); dumps use Sonnet 5.5 (Dropping things in). Both are set in
  `backend/src/manager/model.ts`.
- **Ollama** runs on a Mac through the agent worker (`second-brain-work`
  in `second-brain`; `AGENT-WORKERS.md`). The reply is stored with
  `replyState: queued` and a `MANAGER_QUEUE#<messageId>` entry goes into
  the answering user's partition. The worker, acting as that user,
  claims it (`POST /manager/claim`), which returns the instructions, the
  space's context, the chat so far and the tools in Ollama's shape. It
  runs the local model with thinking off and a 16K context, calls the
  tools through `POST /manager/messages/:id/tools`, sends a heartbeat every
  2 minutes, and posts the answer. Nothing leaves the user's machines, but
  replies wait for the Mac to be on and are slow (CPU-only inference). The
  app shows "Waiting for the Mac to pick this up" until it's claimed, for
  as long as that takes; once claimed, a reply with no heartbeat for 10
  minutes shows as failed. The local model reads notes, Word and text
  files, and images (it's a vision model); PDFs only by name for now.
- On a shared space, Ollama means one owner's Mac answers everyone: the
  owner who chose Ollama (or, for a space set some other way, the space's
  creator while they're an owner, or else any owner). The Manager view says whose Mac.
  A space can switch models at any time; past messages keep the model
  that wrote them.
- Each reply records its token usage on the message (`usage`). Each
  person gets 50 Claude replies a UTC day across every space; past that
  the API answers 429. Ollama replies cost nothing and aren't capped. The count is kept on a `MANAGER_USAGE#<date>` item.
- Dumps on Claude also draw from a monthly pool of AI jobs (`PRICING.md`,
  AI jobs; `backend/src/lib/ai-jobs.ts`). Each attached file is one job,
  and a paste over 2,000 characters with no files is one. A reply that
  read over 150,000 input tokens (input, cache reads and writes, over
  every round) counts once more. Asking is refused with a 429, "That's
  this month's AI jobs", when the files would go past the month's 30
  (`MONTHLY_AI_JOBS`, for every account until plans exist). The reply
  records `jobsUsed`, and the Manager view shows the jobs left.
- **Own key** (`PRICING.md`, Pro with your own key). A person can save
  their own Anthropic API key under Account. It's checked once with a
  free model lookup, then kept KMS-encrypted on their `SETTINGS` item
  (`backend/src/lib/own-key.ts`); the app only ever shows its last 4
  characters. When the person asking has a key, the question records
  `paidBy: "own-key"` on its reply and isn't counted toward the daily cap
  or the jobs pool, and the reply runs on their key. On a shared space the
  asker's key pays, never the owner's. A key Anthropic refuses mid-run, or
  one removed before the reply ran, fails the reply with "Your API key was
  refused. Check it in Settings." It never falls back to SmellyCat iO's
  key.
  Logging usage as agent time entries (`AGENT-WORKERS.md`) is still to
  come.

### Chats

A space can have many chats (conversations), each titled from its first
message (its first 60 characters). One question waits for its reply
before the next is taken.

- On a **shared** space a new chat is **public**: everyone on the space can
  read it and add to it. Its starter can switch it to **private** (only
  they see it) and back. On an Area or personal project every chat is
  private, and there's no toggle.
- Each message records who sent it, so a public chat reads like a thread;
  on a shared space the manager sees each question as `<email>: <text>`.
- Only the starter can rename, make private or public, or delete a chat.
- A chat moves with its project when the project is shared or made
  personal again. A private chat stays private when shared; in a personal
  space every chat is private.
- A private chat's messages are never shown to anyone else or given to the
  manager in anyone else's chats.

## Google Drive

Linking needs the user to connect a Google account once (Settings →
Google). A person can connect several (ROADMAP.md, Several emails, one
account), and the picker asks which to link from. It uses the same backend-proxied token handling as Google
Calendar (`ARCHITECTURE.md`, Google Calendar token handling): the backend
exchanges the code, keeps the refresh token KMS-encrypted on the user's
record, and makes every Drive call itself.

- **Scope: `drive.file`**, with Google's file picker. The app can open only
  the files and folders the user picks, not their whole Drive. Broader
  read scopes (`drive.readonly`) are "restricted" and need Google's paid
  security assessment, so they're out.
- A linked item is read with the token of the **connected account it was
  linked from**. On a shared space,
  everyone sees the link and its extract; opening it in Google Drive uses
  each person's own Google permissions.
- Linked items are re-read when the manager opens them if Google reports a
  newer version, so extracts don't go stale.

## Storage

- **Files** go to a private S3 bucket (`FilesBucket`: block public
  access, SSE-S3, TLS only, versioning off). The browser uploads and
  downloads straight to S3 through presigned URLs from the API (15 minutes
  to upload, 5 to open), so files never pass through the Lambda. Key:
  `drive/<itemId>`; ids are unique, so a file keeps its key when its Drive
  moves between partitions. An upload is checked once it lands (it must
  exist and be within 50 MB) before the item is marked ready. Files the
  manager unzips are the exception: `ManagerReply` writes them itself
  (`s3:PutObject` on the bucket). Deleting an
  item, folder or space deletes its files from the bucket.
- **Notes** live in DynamoDB, up to 300 KB each (DynamoDB items cap at
  400 KB; the API takes JSON bodies up to 1 MB). **Extracts** do too while
  they're small; larger ones go to the bucket, with the item holding its
  key.
- **Chats** live in the space's partition.
- **The Claude API key** lives in Secrets Manager
  (`life-dashboard-anthropic-<env>`), readable only by the
  `ManagerReply` Lambda. Its value is set by hand:
  `aws secretsmanager put-secret-value --secret-id
  life-dashboard-anthropic-<env> --secret-string <key>`.
- **People's own Anthropic keys** live KMS-encrypted on their `SETTINGS`
  item, under the shared token key (`TokenEncryptionKey`), with the user's
  id and the key's purpose as the encryption context
  (`backend/src/lib/token-crypto.ts`). The API function encrypts them;
  `ManagerReply` may only decrypt.

## Data model

Drive items and chats sit in their space's partition: `USER#<id>` for an
Area or personal project, `PROJECT#<id>` or `WORKSPACE#<id>` for shared
ones. In a user's partition the space is part of the key, so one user's
Areas and projects keep separate Drives; a shared partition holds just one
Drive.

| PK | SK | type | attributes |
|---|---|---|---|
| `USER#<id>` | `DRIVE#<area\|project>:<spaceId>#<itemId>` | `DRIVE_ITEM` | kind (folder/note/file/link), name, parentId (null at the root), createdBy, createdAt, updatedBy, updatedAt; note: body or bodyKey; file: mimeType, size, uploadState (uploading/ready); link: googleFileId, googleMimeType, linkedBy, googleAccount (the address it was linked from), webViewLink; extract or extractKey, extractedAt, extractTruncated |
| `PROJECT#<id>`, `WORKSPACE#<id>` | `DRIVE#<itemId>` | `DRIVE_ITEM` | as above |
| space partition | `CHAT#<spaceKey>#<chatId>` | `MANAGER_CHAT` | title, startedBy, visibility (public/private), createdAt, lastMessageAt |
| space partition | `CHAT_MESSAGE#<chatId>#<timestamp>#<messageId>` | `MANAGER_MESSAGE` | chatId, messageId, role (user/manager), sentBy, text, engine (ollama/claude), model, replyState (queued/working/done/failed, on replies), jobsUsed (AI jobs a reply counted), askedBy, paidBy (own-key, on replies run on the asker's own key), claimedBy, heartbeatAt, attachments (on questions: id, name), actions (kind task/note/project/tracker_row/tracker_import, fields, status done/undone, resultId, confirmedBy, previous cells for a row update; older replies: proposals), usage |
| `USER#<id>` | `MANAGER_QUEUE#<messageId>` | `MANAGER_QUEUE` | job (space, chatId, replySk), queuedAt: an Ollama reply for this user's Mac |
| `USER#<id>` | `MANAGER_USAGE#<date>` | `MANAGER_USAGE` | replies (that UTC day's count) |
| `USER#<id>` | `MANAGER_JOBS#<yyyy-mm>` | `MANAGER_JOBS` | jobs (that UTC month's AI jobs) |
| `USER#<id>` | `GOOGLE_ACCOUNT#<address>` | `GOOGLE_ACCOUNT` | refreshToken (KMS-encrypted), scopes, connectedAt; one per connected Google account |

- Chats follow the same pattern: `spaceKey` is `area:<id>` or
  `project:<id>` in a user's partition, and left out in a shared one
  (`CHAT#<chatId>`). Message keys don't name the space, since chat ids are
  unique, so they keep their keys when a chat moves.
- A space's model setting is `managerEngine` on its record (`AREA`,
  `PROJECT`, a shared Project's or Workspace's `METADATA`), with
  `managerAnsweredBy` on a shared one.
- Deleting a space deletes its Drive items, their S3 objects and its
  chats. Sharing a personal project moves its Drive and chats with it,
  and making it personal again moves them back, keeping ids. Built.

## API endpoints

Under each space: `/areas/:id`, `/projects/:id`, `/workspaces/:id`.

- `GET .../drive` — every item, without note bodies (the client builds
  the tree); `GET .../drive/:itemId` — one item, a note with its `body`;
  `POST .../drive` — `{ kind, name, parentId?, body? }` (built: folder
  and note; link comes with step 5); `PUT .../drive/:itemId` — `{ name?,
  parentId? (null = top), body? }`; `DELETE .../drive/:itemId` — a folder
  with everything in it. Viewers read; members and owners change. Built.
- `POST .../drive/uploads` — `{ name, mimeType, size, parentId }` →
  `{ item, uploadUrl }`: the item, marked uploading, and a presigned PUT
  URL (send the same `Content-Type`). Then `POST
  .../drive/:itemId/uploaded` marks it ready, or answers 409 if the file
  hasn't arrived. Built.
- `GET .../drive/:itemId/download` — `{ url }`, a presigned GET URL.
  Viewers too. Built.
- `GET .../chats` — the chats the caller can see, latest first. `POST
  .../chats` — `{ text?, attachmentIds? }` (one or both; attachments are
  Documents items) → `{ chat, messages }`, the question and the
  unfinished reply. `PUT .../chats/:chatId` — `{ title?, visibility? }`;
  `DELETE .../chats/:chatId`. `GET .../chats/:chatId/messages`; `POST
  .../chats/:chatId/messages` — `{ text?, attachmentIds? }` → the question
  and the unfinished reply (409 while a reply is unfinished). `POST
  .../chats/:chatId/messages/:messageId/undo` — `{ index }` undoes that
  action and returns the reply with it marked undone (409 if it can't be).
  Viewers read; members and owners ask and undo. Built.
- `GET /manager/jobs` — `{ month, used, limit }`, the caller's AI jobs
  this month. Not for agents acting for the user. Built.
- `GET .../manager` — `{ engine, answeredBy }`, to everyone on the space;
  `PUT .../manager` — `{ engine }`, owners only. Built.
- `GET /google/connect` + `POST /google/connect` — the OAuth code
  exchange; `DELETE /google/connect` — disconnect.
- For the Mac worker, as a delegate (POST only), each naming its
  `workerId`: `POST /manager/claim` — the oldest queued reply, or 204;
  `POST /manager/messages/:id/tools` — `{ name, input }` → `{ content,
  images, isError }`; `POST /manager/messages/:id/heartbeat`; `POST
  /manager/messages/:id/reply` — `{ text, model, usage?, failed? }`. Built.
  Deadline matching (`DEADLINES.md`, Matching) the same way: `POST
  /manager/matches/claim` — `{ matchId, system, prompt, schema }` or 204;
  `POST /manager/matches/:matchId` — `{ links, maybe }` (the refs it
  found, JSON in `schema`'s shape) or `{ failed: true }`. Built.

## Infrastructure (needs sign-off when built)

Each of these touches IAM or adds resources, so each will come with its
`cdk diff` for approval first:

- The Drive S3 bucket, and the API Lambda's read, put and delete on it
  (built), with a CORS rule letting the web app's origins PUT to it and
  the bucket's origin in the web app's CSP `connect-src`.
- The Anthropic API key in Secrets Manager, and the `ManagerReply`
  Lambda that reads it (table read/write, files bucket read), which the
  API Lambda may invoke.
- `ManagerReply`'s `kms:Decrypt` on the shared token key, for people's own
  Anthropic keys (PRICING.md).
- Google: an OAuth client in a Google Cloud project with the Drive API and
  Picker enabled (set up by Elise in the Google Cloud console), its client
  secret in Secrets Manager.

## Build order

1. **Drive:** folders and notes on every space, API and web, with roles.
   No new infrastructure. **Built.**
2. **Files:** the S3 bucket, uploads, opening and downloading. **Built.**
3. **Manager on Claude:** text extracts, chats, public/private, reading tools, proposed
   actions with confirm, usage logging and caps. **Built** (usage as time
   entries still to come).
4. **Manager on Ollama:** the model setting, the worker queue, and the Mac
   worker side in `second-brain` (`second-brain-work`). **Built.**
5. **Google Drive links:** connecting Google, the picker, reading linked
   files.

## Open questions / not yet decided

- Which plan the manager belongs to: proposed in `PRICING.md` (Pro, with a
  trial on Free; Ollama and the Claude connector are free).
- Whether the manager should also read the user's Journal entries when
  working in an Area.
- Whether the Ollama model is chosen per space (general vs coder); it's
  always the general one for now.
- Reading PDFs on Ollama (a text extract, or page images for the vision
  model).
- File-type limits beyond PDFs, images, Word and text.
- Carrying on after an unzip: `unzip_file` waits for Do it like every
  change, so the manager can't read what's inside until then, and its
  reply ends there; confirming doesn't start it again. Either it picks up
  after Do it, or it reads files inside a zip without unzipping. Not yet
  decided. (The Claude connector's unzip runs at once and carries on.)
