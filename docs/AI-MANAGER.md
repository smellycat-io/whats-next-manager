# Context Drive & AI Manager

Every **space** — a Workspace, a Project (personal or shared) or a life
Area — gets a **Drive** of context documents and an **AI manager** that
reads them. Meeting notes for PIN live in the PIN Workspace's Drive;
health notes in the Health Area's; a project's designs in that project's.
The manager answers questions about the space, summarizes, and turns
notes into tasks, with the space's documents and tasks as its context.

Status: steps 1 and 2 of the build order are built (folders, notes and
uploaded files, in the web app as each space's **Documents** view); the
rest is designed.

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
Workspace's own Drive plus each of its Projects' Drives and tasks; a
Project's manager sees only the Project's.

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

### Text the manager reads

Built with the manager (step 3), not before: nothing reads extracts until
then, and Claude reads PDFs and images itself, so extracts may only be
needed for Ollama. Each note, file and linked Google file gets a **text
extract**, made when it's first needed and kept with it until the item
changes: a note's own Markdown, a PDF's
text, a Word file's text, a Google Doc exported as text, a Sheet as CSV.
Images get a short description from a vision model (the space's model,
below). Files with no text (a ZIP, say) are listed by name only. Extracts
over a size cap are cut and marked as cut.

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
  summarizes, and proposes changes — new tasks from a meeting note's action
  items, deadlines, assignees on a shared Project, a new note. Proposals
  follow `AGENT.md`'s confirm-before-acting rule: it shows the change and
  writes nothing until confirmed, unless the user has turned on
  `agentAutoExecute`. On a shared Project, only someone who could make the
  change themselves (a member or owner) can confirm it.
- **Writes through the same endpoints as the app,** as the person
  confirming, so roles and the audit trail apply unchanged
  (`actionsTaken`, as in `AGENT.md`).
- **Relation to the Journal agent:** the same engine. The Journal agent is
  the manager of the user's whole life (every Area, no single space); a
  space's manager is that engine scoped to one space's context.

### Choosing the model: Claude or Ollama

Each space has a **model** setting, `claude` or `ollama`, chosen by the
space's owner (for an Area or personal project, the user). New spaces take
the user's default (`SETTINGS.managerModelDefault`, `claude` unless
changed).

- **Claude** runs in the backend (`POST /manager/.../messages` calls the
  Anthropic API from the Lambda, per `AGENT.md`). Replies stream back
  straight away, on any device. The documents it reads are sent to
  Anthropic's API.
- **Ollama** runs on the user's Mac through the agent worker
  (`AGENT-WORKERS.md`). The message is stored with `replyState: queued`;
  the worker claims it, runs the local model with the same context and
  tools (calling the API as a delegate), and writes the reply back. Nothing
  leaves the user's machines, but replies wait for the Mac to be on and
  are slow (CPU-only inference). The app shows "waiting for your Mac" until
  a worker claims it.
- On a shared space, Ollama means the **owner's** Mac answers everyone, so
  the setting says so. A space can switch models at any time; past
  messages keep the model that wrote them.
- Usage is logged as agent time entries (`AGENT-WORKERS.md`, Usage
  logging), against the space, so the token budget and per-user message
  caps (`AGENT.md`, Rate limiting) cover the manager too.

### Chats

A space can have many chats (conversations), each with a title the
manager suggests from its first message.

- On a **shared** space a new chat is **public**: everyone on the space can
  read it and add to it. Its starter can switch it to **private** (only
  they see it) and back. On an Area or personal project every chat is
  private, and there's no toggle.
- Each message records who sent it, so a public chat reads like a thread.
- A private chat's messages are never shown to anyone else or given to the
  manager in anyone else's chats.

## Google Drive

Linking needs the user to connect their Google account once (Settings →
Google). It uses the same backend-proxied token handling as Google
Calendar (`ARCHITECTURE.md`, Google Calendar token handling): the backend
exchanges the code, keeps the refresh token KMS-encrypted on the user's
record, and makes every Drive call itself.

- **Scope: `drive.file`**, with Google's file picker. The app can open only
  the files and folders the user picks, not their whole Drive. Broader
  read scopes (`drive.readonly`) are "restricted" and need Google's paid
  security assessment, so they're out.
- A linked item is read with its **linker's** token. On a shared space,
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
  exist and be within 50 MB) before the item is marked ready. Deleting an
  item, folder or space deletes its files from the bucket.
- **Notes** live in DynamoDB, up to 300 KB each (DynamoDB items cap at
  400 KB; the API takes JSON bodies up to 1 MB). **Extracts** do too while
  they're small; larger ones go to the bucket, with the item holding its
  key.
- **Chats** live in the space's partition.

## Data model

Drive items and chats sit in their space's partition: `USER#<id>` for an
Area or personal project, `PROJECT#<id>` or `WORKSPACE#<id>` for shared
ones. In a user's partition the space is part of the key, so one user's
Areas and projects keep separate Drives; a shared partition holds just one
Drive.

| PK | SK | type | attributes |
|---|---|---|---|
| `USER#<id>` | `DRIVE#<area\|project>:<spaceId>#<itemId>` | `DRIVE_ITEM` | kind (folder/note/file/link), name, parentId (null at the root), createdBy, createdAt, updatedBy, updatedAt; note: body or bodyKey; file: mimeType, size, uploadState (uploading/ready); link: googleFileId, googleMimeType, linkedBy, webViewLink; extract or extractKey, extractedAt, extractTruncated |
| `PROJECT#<id>`, `WORKSPACE#<id>` | `DRIVE#<itemId>` | `DRIVE_ITEM` | as above |
| space partition | `CHAT#<spaceKey>#<chatId>` | `MANAGER_CHAT` | title, startedBy, visibility (public/private), model, createdAt, lastMessageAt |
| space partition | `CHAT_MESSAGE#<chatId>#<timestamp>` | `MANAGER_MESSAGE` | role (user/manager), sentBy, text, model, replyState (queued/claimed/done/failed, Ollama only), actionsProposed, actionsTaken, usage |
| `USER#<id>` | `GOOGLE_ACCOUNT` | `GOOGLE_ACCOUNT` | refreshToken (KMS-encrypted), email, scopes, connectedAt |

- Chats follow the same pattern: `spaceKey` is `area:<id>` or
  `project:<id>` in a user's partition, and left out in a shared one.
- A space's model setting is `managerModel` on its record (`AREA`,
  `PROJECT`, a shared Project's or Workspace's `METADATA`).
- Deleting a space deletes its Drive items (built), their S3 objects and
  its chats. Sharing a personal project moves its Drive with it, and
  making it personal again moves it back, keeping item ids (built; chats
  will follow the same way).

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
- `GET|POST .../chats`, `PUT .../chats/:chatId` (title, visibility),
  `GET|POST .../chats/:chatId/messages`, `POST
  .../chats/:chatId/messages/:id/confirm` (carry out proposed actions).
- `PUT .../manager` — `{ model }`.
- `GET /google/connect` + `POST /google/connect` — the OAuth code
  exchange; `DELETE /google/connect` — disconnect.
- For the Mac worker: `POST /manager/claim`, `POST
  /manager/messages/:id/reply` — the Ollama queue, delegate-only, like the
  task queue.

## Infrastructure (needs sign-off when built)

Each of these touches IAM or adds resources, so each will come with its
`cdk diff` for approval first:

- The Drive S3 bucket, and the API Lambda's read, put and delete on it
  (built), with a CORS rule letting the web app's origins PUT to it and
  the bucket's origin in the web app's CSP `connect-src`.
- The Anthropic API key in Secrets Manager, readable by the API Lambda.
- Google: an OAuth client in a Google Cloud project with the Drive API and
  Picker enabled (set up by Elise in the Google Cloud console), its client
  secret in Secrets Manager.

## Build order

1. **Drive:** folders and notes on every space, API and web, with roles.
   No new infrastructure. **Built.**
2. **Files:** the S3 bucket, uploads, opening and downloading. **Built.**
3. **Manager on Claude:** text extracts, chats, public/private, reading tools, proposed
   actions with confirm, usage logging and caps.
4. **Manager on Ollama:** the model setting, the worker queue, and the Mac
   worker side in `second-brain` (`second-brain-work`).
5. **Google Drive links:** connecting Google, the picker, reading linked
   files.

## Open questions / not yet decided

- Which plan the manager belongs to. Drive on a shared Project is
  collaboration (free); the manager uses paid models, so probably the
  full-life plan, with a cap on the free plan.
- Whether the manager should also read the user's Journal entries when
  working in an Area.
- Whether the Ollama model is chosen per space (general vs coder) or always
  the general one.
- File-type limits beyond PDFs, images, Word and text.
