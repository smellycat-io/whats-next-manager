# Team chat

A Slack-style chat for each Workspace. Everyone on the Workspace talks in its
main channel, and two or more people can talk in private chats. The AI
manager reads the main channel: when people talk about new work, it makes
the Project, adds its tasks, and saves what it learns to the Workspace's
Documents so later answers have that context. It doesn't wait to be asked.

Status: step 1 built (#general and private chats, API and web, with
polling); the rest designed. Elise asked for it on 2026-12-15; her
notes on the Dec 17 wireframes settled the open questions (Decided, below).

## Conversations

- **Main channel.** Every Workspace has one, `#general`, made with the
  Workspace. Everyone on the Workspace reads it, and its members and owners
  post in it. Viewers only read.
- **Private chats.** Two or more people on the same Workspace, viewers
  included. Only they
  see them, and the AI manager reads one only while its AI switch is on
  (below). Anyone in a private chat
  can add someone from the Workspace, and anyone can leave. A two-person
  chat is a direct message. Starting a DM with someone you already have a
  DM with opens the existing one.
- **Messages.** Plain text with links and @mentions of people on the
  Workspace, up to 4,000 characters. The sender can edit or delete their
  own messages, and an edited message shows "edited". Threads, reactions
  and attachments come later; attachments would go to the Workspace's
  Documents.
- **Unread.** Each person has a read mark per conversation. The sidebar
  shows bold names and a count for unread @mentions and DMs.

## The manager in the main channel

- **When it runs.** It runs after a lull: 2 minutes with no new messages
  in `#general`, after at least one new message. It reads the messages
  since its last pass, plus the 30 before them for context. Messages from
  private chats are never included.
- **What it can do.** It uses three tools. Each change waits for the
  person it's acting for (who asked, or else who spoke last) to confirm
  it (AI-MANAGER.md, Confirming changes):
  - `create_project` makes a Workspace Project for new work none of the
    existing Projects covers. The person who brought it up is the owner.
  - `create_task` adds a task to a Project, with an assignee when the
    chat names one who is on the Project.
  - `save_context` adds to a note in the Workspace's Documents: decisions,
    dates, who's doing what, client details. It writes into "Chat notes",
    one note a month, so the manager's other chats have this context.
- **Saying what it would do.** After a pass that suggests anything, the
  manager posts one message in `#general`, mentioning the person it's
  for, for example: "I'd make **Website redo** with 3 tasks (Pick a
  theme, …) and note the March 3 launch date." That person sees **Do it**
  and **Skip** on each change, and **Do all** when several wait; everyone
  else sees whose OK it's waiting for. Once something is done, the
  message has an **Undo** button. For 24 hours from the last confirm, any
  member can use it to remove what that pass made (tasks, Project and
  note text) unless someone has changed it since. (Until 2026-12-21 the
  changes were made first, with Undo only.)
- **Asking it.** Mention `@manager` in `#general` and it answers there
  right away, with the Workspace's context, like a public manager chat.
  The Manager view's chats stay as they are and are the place to talk to
  the manager privately.
- **Cost.** It uses Claude (Haiku) and works the same as the Manager view.
  Passes and @manager answers are capped per Workspace at 200 a UTC day.
  Past the cap it stops listening until the next day, and posts once to
  say so. A Workspace set to Ollama hands each pass to its owner's Mac, as
  manager replies already do.

## The AI switch

Every conversation has an AI switch in its header (decided Dec 18).

- `#general` starts **on**. Its owners and managers (settings:edit) can
  turn it off, since it changes the chat for everyone.
- A private chat starts **off**. Anyone in it can turn it on or off.
- Turning it on posts "AI has joined the chat. Your chats aren't private…"
  from the manager, and the apps show a notice under the header for as
  long as it's on. Turning it off posts "AI has left the chat."
- While it's on, the manager listens after a lull and answers `@manager`
  there, as in `#general`, with the same report, Undo and daily cap.
- It reads only what's said after it joined: its read mark starts at the
  notice, and the earlier messages it reads for context stop there too.
- Stored as `aiOn` on the channel's item or the private chat's
  `METADATA`; `PUT .../ai { on }` on a channel or private chat sets it.
  Channels and private chats in the lists carry `ai`.

## Delivery

- **Now:** polling, which needs no new infrastructure. An open
  conversation asks for new messages every 3 seconds. The sidebar's
  unread counts refresh every 30 seconds and when the app comes back into
  focus.
- **Later:** an API Gateway WebSocket API, so messages arrive instantly
  and the polling stops. This adds infrastructure (`cdk diff` for
  sign-off).
- **Phone notifications:** see Notifications below.

## Notifications

Chats should notify the way Slack does, on the phone and the desktop: a
message arrives as a notification even when the app is closed, and
clicking or tapping it opens that chat.

- **What notifies.** By default, every private-chat message, every
  @mention, and the manager's reports in `#general`. Other `#general`
  messages don't notify unless the person turns them on for that channel.
  Your own messages never notify you, and a chat you have open on screen
  doesn't notify either.
- **How it looks.** The title is the sender and the chat ("Sam" or "Sam in
  #general"), and the body is the message text, cut to 150 characters. The
  app icon's badge shows unread private messages plus unread @mentions.
  Messages in the same chat are grouped together. Tapping one opens that
  chat at the message.
- **Settings**, per person, in the phone's settings screen: notifications
  on or off, and for each chat: all messages, @mentions only, or muted
  (Slack's three levels). Quiet hours come later.
- **On the desktop.** The web app uses the browser's Web Push (a service
  worker and the Push API), so notifications arrive even with its tab
  closed, in Chrome, Edge, Firefox and Safari. It asks for permission
  after a button press ("Turn on desktop notifications"), never on page
  load. Installed as an app (Chrome or Edge "Install", or Safari "Add to
  Dock"), it gets its own window and a dock or taskbar badge with the
  unread count, like Slack's desktop app. In a plain tab, the tab title
  shows the count, for example "(3) What's Next". When the person is
  active on one device, the others hold their notifications for 30
  seconds and drop them if the message gets read there (Slack does the
  same).
- **Sending.** When a message is saved, the API works out who to notify
  and sends the notifications in batches, after the reply has already gone
  back to the sender: to Expo's push service for phones, and to each
  browser's push service for desktops. A device that its push service
  reports as gone is removed. Each device is a
  `PUSH_TOKEN#<id>` item in the person's partition (kind expo or web,
  the Expo token or the browser's subscription, platform, addedAt,
  lastActiveAt), so a phone, a tablet and a laptop all get notified.
  This replaces the single `SETTINGS.expoPushToken` in COLLABORATION.md,
  and that design's pushes for task assignment use the same items. Each
  app registers its device after sign-in and removes it at sign-out.
- **What it needs first.** Phone notifications need the app's own build,
  so they come with the first real install and don't run in Expo Go:
  - an Expo account, for EAS Build and the push service (free);
  - for iPhone, the Apple Developer Program ($99 a year), for the push
    key and TestFlight;
  - for Android, a Firebase project (free) for its push credentials.

  Elise has to set up each of these accounts herself. The desktop needs
  none of them, so it can ship first. It needs one new secret, the Web
  Push signing key (VAPID), in Secrets Manager, read by the API Lambda.
  That's new infrastructure, with a `cdk diff` for sign-off. The Lambda
  calls the push services over HTTPS.

## Data model

| PK | SK | type | attributes |
|---|---|---|---|
| `WORKSPACE#<id>` | `CHANNEL#<channelId>` | `CHANNEL` | name, createdAt, aiOn, listenedThrough (the last message the manager read) |
| `WORKSPACE#<id>` | `CHANNEL_MESSAGE#<channelId>#<messageId>` | `CHAT_MESSAGE` | sentBy (user id, or `manager`), text, mentions, createdAt, editedAt, deleted, report (the manager's: actions, undoUntil, undone) |
| `WORKSPACE#<id>` | `CHAT_MANAGER_DAY#<yyyy-mm-dd>` | `CHAT_MANAGER_DAY` | used (passes and @manager answers that UTC day), toldThem (the cap message is posted) |
| `CHAT_WAITING` | `CONVERSATION#<workspaceId>#<general or chatId>` | `CHAT_WAITING` | workspaceId, chatId, lastMessageAt: a conversation with the AI on has messages the manager hasn't read; the sweep finds every one in one query and takes it off once it's quiet |
| `WORKSPACE#<id>` | `PRIVATE_CHAT#<chatId>` | `PRIVATE_CHAT_REF` | so deleting the Workspace finds its private chats |
| `PRIVATE_CHAT#<id>` | `METADATA` | `PRIVATE_CHAT` | workspaceId, memberIds, createdBy, createdAt, lastMessageAt, aiOn, listenedThrough |
| `PRIVATE_CHAT#<id>` | `MESSAGE#<messageId>` | `CHAT_MESSAGE` | sentBy, text, mentions, createdAt, editedAt, deleted |
| `USER#<id>` | `PRIVATE_CHAT#<chatId>` | `PRIVATE_CHAT_LINK` | workspaceId: so a person can list their private chats (the apps name them from the Workspace's people) |
| `USER#<id>` | `PUSH_TOKEN#<deviceId>` | `PUSH_TOKEN` | kind (`web`), subscription (endpoint and keys), addedAt; the id is a hash of the endpoint |
| `USER#<id>` | `CHAT_NOTIFY#<conversationId>` | `CHAT_NOTIFY` | level (all, mentions, muted), only once the person changes it |
| `USER#<id>` | `CHAT_READ#<conversationId>` | `CHAT_READ` | readThrough (a message id); a channel's conversation id is `workspace:<workspaceId>:<channelId>`, a private chat's is its id |

- A message's id is `<createdAt>_<uuid>`, so ids sort by time and a page
  of messages is one range query (`backend/src/lib/conversations.ts`).
- `#general` is made the first time anyone opens the Workspace's chat.
- Posting a message moves the sender's read mark to it.

- A private chat has its own partition so that everyone in it reads the
  same messages, and leaving a Workspace takes the person out of its
  private chats.
- Deleting a Workspace deletes its channels, its messages and its private
  chats.

## API endpoints

- `GET /workspaces/:id/channels`: the channels, with each one's unread
  count for the caller.
- `GET /workspaces/:id/channels/:channelId/messages?after=<sk>&before=<sk>`:
  up to 50 messages, newest last. `after` is used for polling and `before`
  for scrolling back.
- `POST .../messages` `{ text }`. `PUT .../messages/:messageId` `{ text }`
  (sender only). `DELETE .../messages/:messageId` (sender, or a Workspace
  owner).
- `PUT /workspaces/:id/channels/general/ai` `{ on }` (settings:edit) and
  `PUT /private-chats/:chatId/ai` `{ on }` (anyone in it): the AI switch.
- `POST .../messages/:messageId/approve` and `/decline` on #general or a
  private chat, with `{ index }` or `{ all: true }`: Do it or Skip on a
  report's changes (only the person it acted for).
- `POST .../messages/:messageId/undo` on #general or a private chat: undoes
  everything one manager report did, newest first (anyone who can post,
  for 24 hours). What someone changed since stays, and the error names it.
- `PUT .../read` `{ readThrough }`.
- `PUT .../notify` `{ level }`: what notifies the caller in that chat.
- `GET /push/key`, `POST /push/devices` `{ subscription }` (returns
  `{ id }`), `DELETE /push/devices/:id`: the caller's own devices; not for
  delegate tokens.
- `GET /workspaces/:id/private-chats`, `POST /workspaces/:id/private-chats`
  `{ userIds }` (returns the existing DM for one other person), and the
  same messages, read, add-person (`POST .../people { userId }`) and
  leave (`DELETE .../people/me`) routes under `/private-chats/:chatId`.

## In the apps

- **Web:** each Workspace in the sidebar gets a **Chat** entry (`#chat/<workspaceId>`),
  bold while anything's unread, with a count of unread private messages
  and @mentions. Its page lists `#general` and the private chats beside
  the open one (`#chat/<workspaceId>/<chatId>`), with unread names in
  bold. Owners can delete anyone's message in `#general`. The
  page shows the conversation with a message box at the bottom. Enter
  sends and Shift+Enter adds a new line. Messages are grouped by sender
  and day.
- **Phone:** a **Chat** tab next to To-dos, listing `#general` and the
  private chats for each Workspace, with the same conversation screen. The
  keyboard pushes the box up on both iPhone and Android.

- **Dashboards** (Dec 17 wireframes): Home has a **Chat** card listing
  conversations with something new across Workspaces, and a Chat view
  listing all of them. A Workspace's dashboard shows its latest three
  `#general` messages ("PMI · 3 new"). A project in a Workspace shows only
  the `#general` messages that name it as a whole word (`mentionsName`).
  Each card has Open chat and Reply in #general, and reading a preview
  doesn't mark anything read. **Chat** sits in the view switch between
  Questions and Budget; on a Workspace or its project it opens the
  Workspace's `#general`. The unread counts are loaded once for the app
  and shared through `TeamChatsContext`. Undo on a manager report comes
  with step 3.

## Build order

1. **Channels and private chats**, in the API and on the web, with polling.
   This needs no new infrastructure. **Built.**
2. **Phone** Chat tab. **Built.** The list, the conversation and its
   polling are shared with the web through `packages/team-chat`
   (`useConversation`, `useWorkspaceChats`); each app passes a small host
   saying when it's on screen. On the phone, long-press a message to edit
   or delete it.
3. **Manager listening** in `#general`: the lull trigger, the three tools,
   the report message with Undo, and `@manager`. **Built**
   (`backend/src/manager/listener.ts`):
   - Posting in `#general` puts a `CHAT_WAITING` item. A scheduled rule
     (EventBridge, every 2 minutes) runs `ManagerReply` with
     `{ kind: "chat_sweep" }`, which takes the channels quiet for 2
     minutes and runs each one's pass in the same invocation, so the
     function never needs to invoke itself.
   - A pass reads up to 100 messages since `listenedThrough`, with the 30
     before them marked as context only, on Haiku with `add_project`,
     `add_task` and `save_context`. The changes are made as the person
     who spoke last (or who asked, for `@manager`), so their role decides
     what's allowed. "NOTHING" means no message.
   - `save_context` appends a dated line to "Chat notes, <Month Year>" at
     the top of the Workspace's Documents, making it the first time. Undo
     takes the line back out only while the note is unchanged.
   - `@manager` invokes `ManagerReply` with `{ kind: "chat_answer" }` at
     once; the answer always posts, with a report when it changed things.
   - A Workspace on Ollama doesn't listen yet: its Mac worker can't take
     these passes, and `@manager` says so.
4. **Notifications** (above): first on the desktop, which only needs the
   VAPID secret; then on the phone, which needs the app's own build and
   the three accounts. **Desktop built:**
   - Account has "Turn on desktop notifications", which asks the browser's
     permission, subscribes with the public key from `GET /push/key` and
     saves the device (`POST /push/devices`). Turning it off, or signing
     out, removes it.
   - Posting a message invokes `ManagerReply` with `{ kind: "chat_notify" }`
     (`backend/src/notify/chat-notifications.ts`): everyone in the chat but
     the sender, at their notify level, on each of their devices. A device
     its push service reports gone is removed. The manager's reports and
     @manager answers notify the same way (an answer mentions who asked).
   - Titles: "Sam" in a DM, "Sam, to you and Bo" in a group, "Sam in PIN
     #general". Clicking opens the chat; `public/sw.js` skips showing one
     for the chat already on screen.
   - Each chat's header has the notify choice (all messages, @mentions only,
     muted), stored as `CHAT_NOTIFY#<conversationId>` in the person's
     partition; listings carry `notify`.
   - The tab title shows the unread count, "(3) What's Next", and an
     installed app badges its icon.
   - The keys are set with `scripts/set-web-push-keys.sh <env>`. Until
     then `GET /push/key` is not found and nothing is sent.
   - Not yet: holding notifications for 30 seconds while the person is
     active on another device.
5. **WebSockets**, which also need infrastructure sign-off.

## Decided (Dec 17 wireframe notes)

1. **Suggested, then confirmed.** The manager suggests Projects and tasks
   in `#general` and the person it's for confirms each, with Undo after
   (decided Dec 21; it used to make them first, with Undo only).
2. **Private chats are people only, unless they ask.** The manager reads
   one only after someone in it turns on its AI switch (decided Dec 18).
   Private chats with the manager stay in the Manager view.
3. **One `#general` per Workspace** to start. More channels come later.
4. **Workspaces only.** No personal chat.
5. **Web first, then the phone.**
