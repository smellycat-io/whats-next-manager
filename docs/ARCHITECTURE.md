# Architecture

This app is a personal life-design dashboard (schedule, budget, goals,
journal) built as its own standalone stack — no shared infrastructure with
PIN or any other project.

**Product context:** intended for eventual App Store release to multiple
users, with more complex features added over time — not just a personal
single-user tool. This includes real team collaboration (see
`COLLABORATION.md`): shared Projects and company Workspaces, free, with
the full-life features as a paid plan (see Plans below).
This shapes decisions elsewhere in this doc (e.g., Cognito is a real
multi-tenant user pool from the start, not a single-user placeholder;
infra-as-code choice below accounts for long-term growth).

For the DynamoDB schema and API endpoint list, see `DATA-MODEL.md`. For the
Journal tab's AI agent design, see `AGENT.md`. For each Workspace's, Project's and Area's context Drive and AI manager, see `AI-MANAGER.md`. For shared Projects and
Workspaces, see `COLLABORATION.md`. For time tracking, contracts and
invoicing, see `CLIENTS-INVOICING.md`. For external agent workers that use
the API as a task queue, see `AGENT-WORKERS.md`. This doc covers the stack, deploy flow, and
each tab's behavioral design.

## Plans

Everything is free except the AI manager (see `PRICING.md`, proposed
2026-12-18, not built):

- **Free.** The whole app, with unlimited people: Projects, Workspaces,
  the Priority Ladder and Areas, every tab, Clients & Invoicing, Documents,
  the Claude connector and the manager on Ollama. The manager on Claude is
  a one-time trial.
- **Pro with your own key.** The manager on Claude, run on the person's
  own Anthropic API key, uncounted.
- **Pro.** The manager on Claude, paid for by SmellyCat iO, with a daily
  question limit and a monthly pool of AI jobs (file drops, gap checks,
  reports).

Inviting someone never costs them anything. Not yet implemented: the plans
and billing. Until they exist every account has every feature.

## Navigation

**Web sidebar**, top to bottom:
1. **Home** — the person's dashboard (`HOME.md`)
2. **All to-dos** — every task, in List and Kanban
3. **Budget** — budgets across every space the person can see, scoped by
   chips (`BUDGETS.md`, Budget page)
4. **Areas**, **Workspaces** (each with its Projects nested under it) and
   **Projects**, each opening that space's page
5. **Connections** and **Account** at the foot

Each Workspace also gets a **Chat** entry under it, its team chat
(`CHAT.md`). Calendar joins the sidebar, after Budget, once its page exists.
The sidebar scrolls on its own, beside the page; on a narrow screen it's a
drawer that does the same.

**Space pages.** A Workspace's and a Project's page has views: Dashboard,
List, Kanban, Tracker, Documents and Manager. The Dashboard (`BUDGETS.md`,
Dashboards) has the same cards on Home, a Workspace and a Project.

**Phone bottom tabs** (`apps/mobile`):
1. **Home** — the dashboards as one scrolling screen; the sprint and the
   open questions swipe between their lists, with arrows as well
2. **To-dos** — swipe lists of tasks
3. **Chat** — each Workspace's `#general` and private chats, with a badge
   for unread private messages and @mentions (`CHAT.md`)
4. **Budget** — the Budget page's totals and lines

A Calendar tab joins once its screen exists.

**Planned for the full-life plan** (not built): Daily (today's plan, see
Daily tab logic below), Calendar (see Calendar tab logic below), Goals
and Journal (see Journal tab structure below and `AGENT.md`).

## Navigation (hamburger menu)

A second navigation surface, separate from the bottom tabs, for
less-frequent/management-style screens rather than daily-use ones:

- **Settings** — `SETTINGS` entity (autoSlotTasks, agentAutoExecute, push
  token, etc. — see `DATA-MODEL.md`)
- **Profile** — user account details
- **Clients & Invoicing** — time tracking against paid work roles and
  invoice generation — see `CLIENTS-INVOICING.md` for the full design.
  Time *logging* itself happens contextually from the To-Dos tab; this
  menu section is for managing Clients and producing invoices from time
  already logged.

## Daily tab logic

The Daily tab is the app's landing screen and its most complex piece. It
merges three sources into one prioritized view, rather than just displaying
the calendar:

1. **Google Calendar events** — read via the backend's `/calendar/*`
   endpoints (backend-proxied OAuth — see Google Calendar token handling
   below), primary calendar (calendar ID 20), cached client-side and
   refreshed periodically rather than polled continuously
2. **Open tasks** from the To-Dos tab that have no specific time assigned
3. **Focus-block definitions** — the weekly schedule, structured as data
   (time range + type tag) rather than static display text, so tasks can be
   matched against it programmatically

**Slotting logic:**
- An unscheduled task is matched to the next open block whose
  `areaIds` overlaps with the task's effective Area tags (its own
  direct tags, or its project's, following the same resolution order used
  for priority). No name-matching involved — both sides reference actual
  Area records directly (see `DATA-MODEL.md`). A task tagged with
  multiple Areas may match more than one block — matched against
  whichever open block appears first.
- Within a block, priority determines *display order*, not placement — the
  highest-priority matching task shows first; others roll to the next
  available matching block (today or the next day it recurs)
- If no matching block is open today (blocks full or no type match), behavior
  depends on a user setting:
  - **Confirm placement** (default) — a prompt appears asking where to place
    the task, with a checkbox: "Don't ask again, just auto-slot tasks"
  - **Auto-slot** — task is placed in the best-available block automatically,
    no prompt
  - This preference is stored per-user and toggleable in Settings at any time

## Calendar tab logic

Full-scope view, complementary to Daily (which is today-only and merged for
action):

- **Month/week toggle.** Month view shows density per day (visual indicator
  of how full it is); week view shows actual time blocks.
- **Tap a day** → expands into that day's merged view — same Google
  Calendar + focus-block + task logic used on the Daily tab, just for a
  non-today date.
- **Both Google Calendar events and slotted tasks render together**,
  visually distinguished (e.g., solid blocks for hard calendar commitments,
  outlined blocks for flexible tasks) so it's clear what's fixed vs. movable.
- **Recurring focus blocks** (the weekly rhythm) render automatically without
  needing to be recreated per week — they're generated from the focus block
  definitions, not stored as individual repeated events.
- **Write access:** the app can create and edit Google Calendar events
  directly, not just read them. This requires the OAuth scope for
  read/write (`calendar.events`), not just read-only access — a broader
  permission grant than the Daily tab alone would need, so this should be
  requested up front during calendar connection rather than added later.

## Google Calendar token handling

**Decision: backend-proxied**, not client-direct. The client never talks
to the Google Calendar API directly or holds a token itself.

- Client runs the OAuth flow (Expo AuthSession or similar) and gets an
  authorization code
- Client sends that code to the backend, which exchanges it for access +
  refresh tokens
- Backend stores the refresh token **KMS-encrypted directly on the user's
  DynamoDB record** (not AWS Secrets Manager — see rationale below) and
  handles access-token refresh itself
- Every Calendar read/write — from the Daily tab, Calendar tab, or the
  Journal agent — goes through the backend's `/calendar/*` endpoints

This was effectively forced by the Journal agent's design: the agent runs
server-side and needs to act on the calendar via tool-calling, which only
works if the backend holds the token.

**Why KMS-encrypted field over Secrets Manager, given multi-user scaling
plans:** Secrets Manager charges per secret (~$0.40/month) — at 10,000
users that's ~$4,000/month just to store tokens. A single shared KMS key
costs $1/month total (not per user), plus $0.03 per 10,000 encrypt/decrypt
requests (first 20,000/month free) — at 10,000 users with realistic usage,
that's roughly $10/month total, not per user. Same reasoning applies to
Plaid tokens once that phase begins (see `ARCHITECTURE.md` Budget tab
logic and `DATA-MODEL.md`).

## Task → Calendar sync

Tasks aren't just displayed alongside Google Calendar events (as in the
Daily/Calendar merged view above) — a task with a real date/time attached
gets an **actual calendar event created for it**:

- Triggered when a task receives a **deadline**, or is **slotted into a
  specific time block** (via Daily tab auto-slot or Weekly Sprint drag)
- The task stores `linkedCalendarEventId` once its event is created
- If the task's deadline/time changes, the linked event is updated to match
- If the task is completed or deleted, the linked event is deleted
- Backlog tasks with no deadline/time never generate a calendar event —
  only tasks that have actually landed on the calendar do

## To-Dos tab structure

**One unified system** — Areas → Projects → Tasks → Subtasks. What
were originally designed as separate "Simple Lists" (groceries, packing
lists) are fully unified into this hierarchy now: a quick list is just a
Project, its items are ordinary Tasks with the full feature set available
(priority, Area tags, deadline, status, subtasks) but left blank when
not needed — no separate entity, no restricted task shape, no
`isSimpleList` flag. See `DATA-MODEL.md` for the underlying schema note.

- **Area** — a domain the user organizes work and life into. Every Area
  has a **kind**, which decides how its work is billed (see
  `CLIENTS-INVOICING.md`):
  - **Life Area** — personal life (e.g., Personal, Family). Never billed.
  - **Work Area** — paid work (e.g., PIN). Billable through contracts.
  - **Project Area** — a hybrid between life and work (e.g., What's
    Next): not billable now, but might be packaged and sold later, so its
    cost is tracked separately.

  Each Area has a **default priority level** (references the Priority
  Ladder) — e.g., Family → Love/Belonging, What's Next →
  Esteem/Self-Actualization.
- **Project** — lives inside one or more Areas (many-to-many — e.g., a
  side-hustle project can be tagged under both "Family" and "Security" at
  once, since it can serve more than one purpose). A quick list (groceries,
  packing) is simply a Project a user chooses to keep lightweight — same
  entity, no special case.
- **Task** — lives inside a project, **or stands alone with no project**
  (e.g., everyday to-dos like "call the vet" that don't belong to any
  initiative). Tasks can also be **independently multi-tagged with Areas**, bypassing the project's tags entirely when set directly on the
  task — this is the same mechanism that lets a standalone task (with no
  project at all) still carry Area tags and inherit a default priority
  level.
- **Default priority resolution:** a task's effective priority level
  defaults to the highest-urgency level among whichever Area tags
  apply to it — its own direct tags if set, otherwise its project's tags
  (e.g., Family→Love/Belonging + Security→Safety resolves to Safety, since
  that's higher on the ladder). Always manually overridable per task,
  regardless of inheritance.
- **Importance (1–10)** — a task's optional priority *within its
  project*, 1 is highest and 10 lowest. It orders tasks that share a ladder level (as a
  project's tasks usually do) and never lifts a task past a higher
  ladder level, so a project's or Area's place relative to others is
  untouched. Shown in the apps as "Priority" (P1–P10), set with a slider
  that has P1 at its right end; the ladder level is shown separately.
- **Importance is guessed when no one gives it.** A task added without
  an importance (from the app, the phone or an agent) gets one guessed in
  the background by Haiku, from its name, details and deadline and how
  the open tasks in its project are ranked
  (`backend/src/manager/importance.ts`, run by the manager's reply
  function). It's skipped if someone ranks the task first, and can be
  changed like any other. The AI manager gives its best guess itself.
- **Sprint deadlines come before importance.** Wherever importance
  orders tasks, a task due within the sprint window (the next 14 days,
  or already overdue) comes first, earliest deadline first. The rest
  follow by importance, then deadline. Like importance, this never lifts
  a task past a higher ladder level. Shared Projects order their tasks
  the same way, with no ladder (see `COLLABORATION.md`).
- **Start date and blockers** — a task can have an optional start date
  and a list of other tasks it waits on. Until the start date comes and
  every blocker is done (a deleted blocker no longer counts), the task is
  *waiting*: the apps dim it and say what it waits on, and agent workers
  can't claim it. Waiting doesn't change its sort order or status. The
  API refuses a blocker that already waits on the task, directly or
  through other tasks, since neither could then start.
- **Subtask** — nested under a task, and works like a small to-do: a
  name, its own status (`Backlog / To Do / In Progress / Done`, no
  `Unsorted`), its own optional deadline, and its own optional 1–10
  importance, which orders it among its task's subtasks only. It has no
  Areas or project of its own.

**Priority Ladder screen** — a dedicated screen, separate from the task
views themselves:
- Shows the user's priority levels stacked top (highest) to bottom (lowest)
- Seeded by default with Maslow's five levels (Physiological → Safety →
  Love/Belonging → Esteem → Self-Actualization)
- Fully editable: add, rename, delete, and reorder levels via drag-and-drop
- Every task references a level on this ladder — the ladder's order *is*
  the default sort order

**Deadline-conflict prompt:** when a task's deadline is today or has
passed, and it sits below higher-priority tasks in the sort order, a prompt
appears: *"[Task] is due today — move it above today's other priorities?"*
- **Confirm** → task is bumped to the top of today's view for that
  day/session only; its priority level is not changed
- **Dismiss** → a deadline picker opens immediately; the task cannot be
  dismissed without setting a new deadline — no silent snoozing allowed

## Reordering by hand

Rows in a List (within their project box) and cards within a Kanban
column can be dragged into the person's own order, on web and phone.

- **Each person's own.** An order is the list's task ids, top first,
  stored as its own item in the person's partition (`TASK_ORDER#<list
  key>`, the list's filter key, via `GET /task-orders` and `PUT
  /task-orders/:listKey`), so reordering never changes what a teammate
  sees. Web and phone share it.
- **The rule** (task-rules `ordering.ts`, `withManualOrder` and
  `placeTask`): tasks with a place keep that order among themselves, in
  the slots they hold in the default order; tasks without one, new ones
  included, keep their default place. After a drag every task in the list
  has a place, so the order sticks as dragged.
- **Where it applies** (`followsManualOrder`): the default sort only.
  Group by person and the other sorts (Deadline, Newest, Oldest) show
  their own order, and rows don't drag there.
- Dragging never changes a task's priority (P1 to P10).
- One drag hook per app: `useDragReorder` on the web (List rows, Kanban
  cards, Priority Ladder levels) and on the phone (long-press, then move).

## Dates

Start dates and deadlines on the web are picked from the app's own
calendar (`DateField`, month layout in task-rules `date-picker.ts`), not
the browser's, so they look the same in every browser: today is ringed,
the date that's set is filled, and a key under the month says which is
which. Today and Clear buttons sit beside the key. The phone doesn't edit
these dates in a calendar.

## The person's own day

A sprint ends at the person's midnight, never the server's (`LIST.md`):
in Salt Lake City the UTC day changes at 5 pm. `api-client` sends the
device's day as `?today=YYYY-MM-DD` with every call, reads and saves
alike, and the API reads it for the whole request (`http/local-day.ts`,
`callerDay`). The manager uses the day of the person asking: a chat
question or a comment keeps the day it was sent, and a Do it is a
request of its own. A caller that can't send one, such as the Claude
connector, gets the UTC day.

## Done and Undo

- **Undo.** As soon as a task is marked done (its circle, a card dropped
  in Done, or the task panel's status), an open question is answered
  (`LIST.md`), or a task is turned into an epic (`EPICS.md`), a short message at the foot of the window says what
  happened ("Done: <task>", "Added to the sprint: <task>") with **Undo**,
  on web and phone, for 8 seconds or until another change replaces it
  (`UNDO_DONE_MS`). Undo sends back what the change took away: the status
  it had, reopened (which clears `completedAt`), or the place it was in.
  Taking a change back offers no Undo of its own. It follows the
  manager's Undo: keep what the task had before the change and send it
  back through the same update. Each app's one `useTasks` keeps the offer
  (`undoOfferFor` in task-rules `completion.ts`), and one `UndoMessage`
  shows it: in the web's app shell and the phone's main screen, so every
  screen that changes a task gets it.
- **What was done lately** shows at the bottom of each List (web and
  phone), newest first, the latest five and then Show all, each with its
  Lead, the day and **Reopen**. A Workspace and its Projects show Done
  this sprint; Areas, Home, My tasks and Projects outside a Workspace
  show the last 14 days (`doneLately`). Days are the device's own, by
  `completedAt`. Every "Done <date>" chip uses the device's day too
  (`finishedOn`).

## To-Dos view switcher

Three interchangeable views over the same underlying task data — since
Simple Lists are now just lightweight Projects (see above), all view
switching applies uniformly to every list/project, quick or structured:

- **List** — open tasks, in a box per group with its count. Above it
  (web; `task-views.ts`):
  - **Sort by**: Priority (P1 first, inside each Priority Ladder level,
    then soonest deadline), Deadline (soonest first), Deadline (furthest
    out first), Newest first, Oldest first. No deadline sorts last.
  - **Group by**: Project, Person or no grouping. Tasks with none go in
    "Not filed yet" or "Nobody yet", last; personal tasks are "You". A
    Workspace Project's List groups by Sprint by default, with its
    sections in the team's order and no Sort by (`LIST.md`).
  - **Show** (on a Workspace): all of it, or one of its Projects. Desks
    and programs join it once desks exist.

  Each row: a done circle (not for a shared Project's viewer), the name,
  where it lives ("MAF · Trust formation · Sam"), a deadline chip on
  every row (red overdue, yellow today, "No deadline"), its people's
  initials (the Lead first, "–" for no Lead) and a priority picker, P1 to
  P10 or none, which sets `importance`. Done tasks show under the List and
  in Kanban (see Done and Undo).

  **Working through a list.** The open task's row stays marked, and while
  a task is open List and Kanban hold their order (`heldOrder` in
  task-rules, `useHeldOrder` on the web): editing or reprioritizing it, or
  a refresh, doesn't move rows or the scroll under you. Closing the task,
  or changing the page, sort, Show or search, sorts again. On the phone a
  task opens over its list, which keeps its scroll and page, and the row
  last opened stays marked when you go back.
- **WorkBoard** (Kanban in the code and web address) — status-based columns (`Unsorted / Backlog / To Do / In
  Progress / Done`). `Unsorted` holds tasks dropped in from the phone (or
  later, email) that haven't been sorted into an Area and project yet;
  the dispatcher in `AGENT-WORKERS.md` moves them out. Requires a `status` field on tasks, separate from `completed`
  (moving a card to "Done" sets `completed: true` automatically). Drag
  between columns; a card dropped in To Do is in To Do, its priority
  unchanged. Cards are the List's rows, sorted by the same Sort, with the
  same Show. On the phone, Kanban is a view of To-dos beside List: one
  column at a time, picked from status chips (so it doesn't fight the
  swipe between lists); long-press a card to move it within its column or
  onto another column's chip. Done holds tasks finished in the last
  two weeks (by `completedAt`), with **Archive · N older** under it. A
  Workspace Project's Kanban shows this sprint only: no Backlog column,
  Done from the sprint's first day with everything before it in the
  archive, the team's order, an Unsorted column with all the Project's
  open Unsorted tasks wherever they are, and the sprint's open questions
  and backlog under the columns, without those Unsorted ones (`LIST.md`).
  The archive lists the rest, most recently finished first, each with
  **Reopen**. How long it keeps them is each person's own setting
  (Account › Tasks: 1 month, 3 months, 6 months by default, 1 year or
  forever, `archiveKeeps`), covering every space they're in. Tasks past
  it are listed apart and can still be reopened. Decided (Dec 18):
  nothing is deleted on its own. Each archived task has **Delete**, which
  asks first ("Delete for good", or "Delete for everyone" on a shared
  task) and removes it with its progress log (`DELETE /tasks/:id`, needs
  `tasks:edit`). Deleting automatically, once everyone on a shared task
  is past their own period, would need a scheduled job and waits for a
  later decision.
- **Weekly Sprint** — days-of-week as columns instead of status; tasks
  committed to "this week" get dragged onto a specific day (same underlying
  concept as Daily tab slotting, visualized as a board). Undated/backlog
  tasks sit in an "unscheduled" column at the edge.

## Budget tab logic

What's built is the Budget page and its budget lines (`BUDGETS.md`). The
rest of this section is the earlier, unbuilt design for personal budgets
from transactions.

**Current phase: manual entry.** Plaid's Transactions product is a
recurring per-account subscription fee (not a one-time cost), so bank
connection is deferred until it's worth paying for — either once this app
has more than one user, or once manual entry becomes enough of a burden to
justify the cost.

**Manual entry flow (current):**
- User enters transactions directly: date, description, amount, category
- Same category structure as the Plaid-based design below — nothing about
  the categorization model changes when Plaid is eventually added, only how
  transactions arrive

**Budget cards** — the main screen is a set of **user-customizable cards**,
not a fixed set of tiers. Defaults: Income, Necessities, Subscriptions,
Lifestyle, Business, Gap to Comfy. Each card (except Business and Gap to
Comfy, which have special logic below) sums transactions from its assigned
categories against an optional target.

- Tapping a card **navigates to a separate detail screen** for that card
  (not an inline expansion) — the detail screen shows the full category
  breakdown, plus an "Add transaction" action pre-filtered to that card
- Main Budget screen also has its own "Add transaction" action for quick
  entry without picking a card first (category chosen at entry time)
- Cards can be added, removed, renamed, retargeted, and reordered — either
  directly by the user, or via the Journal tab agent (see `AGENT.md`)

**Business card — self-funding logic:** shows business cost (summed from
Business-tagged transactions) against **actual revenue**, not an assumed
target. Revenue is computed by linking to a Goal on the Goals tab (e.g.,
"PIN paying members" × price-per-member) — so as that counter moves, the
Business card's revenue figure updates automatically. Until revenue ≥ cost,
the card shows the business as not yet self-funding, rather than implying
otherwise.

**Gap to Comfy card:** unchanged — Comfy target minus Income, shown as a
standalone card.

Budget cards and Goals can also be created/edited by the general agent on
the Journal tab — see `AGENT.md`.

**Live charge notifications:** handled entirely outside this app — most
banks, including SoFi, offer built-in push notifications for transactions
in their own app. No integration needed; this should be turned on directly
in the banking app now rather than waiting on Plaid.

**Future phase: Plaid integration (not yet built).** Documented here so the
data model doesn't need to change when it's added later:
- Plaid Link on the client for the connection flow
- Backend exchanges the resulting public token for an access token
  (`POST /plaid/exchange`), storing only a reference to it (see
  `DATA-MODEL.md` — raw tokens never sit in DynamoDB)
- An EventBridge-scheduled Lambda syncs new transactions periodically
- Categorization flow (applies whether transactions arrive manually or via
  Plaid):
  1. A transaction gets a category, mapped from Plaid's rough category via
     `CATEGORY.plaidCategoryMap` when auto-synced, or chosen directly on
     manual entry
  2. Any transaction can be manually recategorized — this is the same
     correction done by hand with the August statement (rent hiding inside
     a Venmo payment, a one-time Venmo excluded, a mattress purchase
     flagged as non-recurring)
  3. Transactions with no confident category match are flagged for the user
     to sort, rather than silently mis-bucketed

## Goals tab structure

Two goal types:
- **Tally goals** — no target, count up over time (camping trips, concerts,
  bar nights). Card shows a running count with a tap-to-increment button.
- **Target goals** — a specific number to reach (PIN paying members → 13,
  or an agent-created goal like "save $1,137 toward comfy"). Card shows a
  progress bar toward the target.

**Area and Priority Ladder integration** — same mechanism as Tasks:
- Every goal can be tagged with one or more Areas (many-to-many, same
  as Projects/Tasks)
- Every goal has an effective priority level, defaulting from its tagged
  Area(s) using the same highest-urgency-wins resolution used
  elsewhere, manually overridable per goal

**Screen organization:** grouped by type — a **Tally** section and a
**Target** section — with goals sorted by Priority Ladder position within
each group.

## Journal tab structure

Two things side by side in this tab:
- **Free-text entries** — dated reflection notes (`JOURNAL_ENTRY`), as
  originally designed, unchanged
- **The agent chat** — a general-purpose AI portal that can create, edit,
  or delete Tasks, Projects, Budget cards, Goals, and Google Calendar
  events on request. Full agent design, tool access, and open questions
  are in `AGENT.md`.

## Words on screen

Four words people see are plain words, kept in one list, task-rules
`words.ts` (`WORDS`), that web, phone, notifications, API messages and the
manager all read. Changing a word is one edit there. The code, saved data,
the API and web addresses keep the old names.

| In the code | On screen |
| --- | --- |
| epic, epics | mini-project, mini-projects |
| sprint backlog | If we can get to it |
| quarter backlog | Sometime this quarter; another quarter, Sometime in Q2 |
| Kanban | WorkBoard |

Sentences name a place in quotes where it reads better: Moved to "If we
can get to it". The manager replies with these words and still
understands the old ones when someone types them (`SCREEN_WORDS` in the
manager's instructions). `WORDS` is `PLAIN_WORDS` today; a second set
(the Agile words) can sit beside it later, with a setting to choose.

## Repo structure — npm workspaces monorepo

Two separate UI codebases share one data layer, structured as a light
npm workspaces monorepo (built into npm — no Turborepo/Nx needed):

```
packages/
  shared-types/   — TypeScript types matching every entity in DATA-MODEL.md
  api-client/     — typed functions for every endpoint, used by both apps
  auth/           — Cognito sign-in (SRP), password links, and tokens
  task-rules/     — how tasks are ordered, looked up and described
  app-hooks/      — React data hooks both apps share (deadlines, epics,
                    sprint goals, desks, trackers, a task's log); each
                    takes the app's ApiClient
  team-chat/      — React hooks for Workspace chat, shared the same way
  brand-text/     — splits heading text at its apostrophes, for the brand's styling
apps/
  mobile/         — Expo (React Native + TypeScript)
  web/            — Vite + React SPA
backend/          — unchanged, own separate deployment
infra/            — unchanged, own separate deployment
```

The packages hold everything the two UIs have in common and nothing that
draws a screen: the data layer, sign-in, and the task rules both apps
must agree on (list order, sprint deadlines, what a task waits on, agent
states). This keeps that logic DRY (matching `CLAUDE.md`) while letting
mobile and web be genuinely independent UI codebases, each free to use
whatever navigation/layout pattern fits its platform.

The packages ship TypeScript source (`main` points at `src/index.ts`)
rather than a compiled `dist/`: each app's bundler (Vite, Metro)
compiles them along with the app, so there's no build step to keep in
sync. `api-client` takes a `getAccessToken` function, and `auth`'s
`AuthSession` takes the platform's app client id and an optional token
store (the browser's localStorage when left out), so each app keeps its
own tokens.

## Client — Mobile (`apps/mobile`)

- **Expo (React Native + TypeScript)** — single codebase for iOS/Android
- **AsyncStorage** for offline-first local cache — schedule/budget/goals
  should be viewable with no network, then sync when back online
- **React Context/hooks** for state management — no Redux/Zustand needed at
  this size; revisit only if state complexity grows significantly
- No shared component library yet — build reusable components locally
  (buttons, cards, rows) per the DRY/composition rules in `CLAUDE.md`
- Uses the `packages/` from the monorepo rather than
  duplicating type definitions or endpoint calls
- **First release: the front desk.** Sign in, add a task, see the open
  to-dos, and open one to change its status and read its progress log,
  on iPhone and Android through Expo Go (`apps/mobile/README.md`); no
  store build yet. The list is the web app's List view laid out for a phone: open
  tasks grouped by project in the same order (`task-rules`), each with
  its badges and a circle that marks it Done in one tap, pull to
  reload, and a reload every 15 seconds and on
  return to the app (COLLABORATION.md, Seeing each other's changes). A task's screen shows its status as choices, where
  it's filed, its ladder level, priority, start date, what it waits on,
  deadline, agent state, subtasks (read-only), and the progress log,
  re-read every 10 seconds while an agent is on it. A viewer of a shared
  Project can't change its tasks. The other tabs and the rest of the
  task fields come later.
- **Adding a task** is a single line at the top of the list
  (`source: phone`). It always goes to `Unsorted` for the dispatcher to
  file, which also queues it if its name has `#agent`
  (`AGENT-WORKERS.md`); choosing an Area or project is left to the web
  app.
- **Tasks shown:** the user's personal tasks plus the shared tasks that
  reach them (`GET /tasks/mine`), like the web app's "All to-dos".
- **Sign-in** is the app's own email/password form using SRP against
  the mobile app client. "Forgot password?" opens its own Forgot password
  screen (see the web's Set a password below).
  Creating and verifying an account happens in the web app, since the
  emailed links open it.
- **Token storage: AsyncStorage**, under an `auth:` prefix, so a
  session survives restarts for the refresh token's 30 days.
  amazon-cognito-identity-js reads its storage synchronously, so the
  saved tokens are read into memory at startup and every change is
  written to both. Cognito's own React Native random-number source
  falls back to `Math.random` in development and needs native modules
  Expo Go lacks otherwise, so `apps/mobile/metro.config.js` swaps that
  one file for `expo-crypto`'s secure generator, since SRP sign-in needs
  secure randomness.
- **Config:** the API URL, user pool id and mobile client id come from
  `EXPO_PUBLIC_` variables in `apps/mobile/.env`, inlined when the app
  is bundled. A missing one shows an error naming it.
- **One React for the repo:** Expo pins an exact `react` version, so
  the web app uses the same one. Two copies in the workspace would give
  React Native's renderer a different React from the app's.

## Client — Web (`apps/web`)

**Decision: a separate codebase from mobile**, not a shared Expo Web
build — desktop UX (sidebar nav, wider layouts, mouse-native
drag-and-drop for the Kanban view) is different enough from mobile to be
worth its own UI, given how much this app is expected to keep growing.

- **Vite + React (TypeScript)**, plain SPA — no server-rendering framework
  (Next.js) needed, since this is an authenticated app with no public
  pages requiring SEO. A static bundle keeps hosting simple.
- **Hosting: S3 + CloudFront** — the same static-hosting pattern already
  used on other projects, not a new pattern to learn. A private bucket,
  read by CloudFront through origin access control
  (`web-hosting-construct.ts`). CI builds `apps/web` before `cdk deploy`,
  and the stack uploads `dist/`: content-hashed files under `assets/` are
  cached for a year, `index.html` and `config.json` are revalidated on
  every load.
- **Custom domain:** prod is served at **whatsnext.locker** (primary) and
  www.whatsnext.locker, as well as its CloudFront address; stage has only
  its CloudFront address (`DOMAIN_BY_ENV` in `life-dashboard-stack.ts`).
  DNS stays at Namecheap: an ALIAS record for `@` and a CNAME for `www`
  point at the distribution. The ACM certificate (us-east-1) was requested
  by hand and validated with CNAMEs at Namecheap, since CDK can only
  validate certificates through Route 53; the stack imports it by ARN.
  Every name the site is served at is allowed by the API's CORS and the
  files bucket's upload rule, and emailed links use the primary name.
- **Runtime config:** the app reads its API URL, user pool id and web
  client id from `/config.json` at startup, which the stack writes from
  its own outputs on deploy. One build works against any environment, and
  a missing or broken config shows an error rather than a blank page. The
  dev server serves `apps/web/config.local.json` at that path.
- Uses the same `packages/` as mobile — the
  UI layer is separate, the data layer isn't
- Navigation/layout is desktop-appropriate from the start (not a
  responsive reflow of the mobile tab bar) — sidebar or top nav instead of
  bottom tabs, wider multi-column layouts where it helps (e.g., Kanban)
- **First release: To-Dos plus agent progress**, not parity with mobile.
  Sign in, add a task, browse tasks in the List and Kanban views, and
  open a task to change its status, start date, deadline, 1–10 priority, the tasks it waits on, and subtasks
  and to read its progress log (`TASK_UPDATE`s from the
  dispatcher and agent workers — see `AGENT-WORKERS.md`). The other tabs
  come later.
- **Sidebar** lists "All to-dos", then every Area, then every project,
  each by name. Choosing an Area or project narrows the List and Kanban
  views to its tasks (an Area's include those filed through their
  project) and titles the page with its name. The choice lives in the URL
  fragment (`#area/<id>`, `#project/<id>`), so entries are plain links
  and Back works. A "+" beside the Areas and Projects headings opens a
  small form to add one (an Area takes a name, kind and default priority
  level; a project takes a name and, optionally, its Area), and the page
  then shows the new one. A project's page has a "Project settings"
  button that opens its panel in place of a task's (COLLABORATION.md,
  In the apps). "My tasks" sits under "All to-dos" once the user is on a
  shared Project, and shared Projects carry a dot in the sidebar.
  Workspaces get their own sidebar section, each with its Projects
  nested under it; the Projects section lists the rest.
- **On a narrow screen** (720 px wide or less, as on a phone) the sidebar
  becomes a menu: a top bar with a ☰ button opens it over the page,
  and swiping it left, tapping outside it, choosing a page (even the
  current one) or pressing Escape closes it.
- **Adding a task** starts from a "+ Add to-do" button that opens the
  form in place; it closes again after a task is added or on Cancel.
  The form (`source: web`) has separate Area and project
  fields, each "none", an existing one, or a new one created on the spot
  (a new Area takes a name, kind and default priority level; a new
  project takes a name and is created in the chosen Area; until those are
  filled in, Add stays disabled and the form says which are missing). Neither means
  `Unsorted`, for the dispatcher to sort. Choosing an existing project
  that already has an Area shows that Area in the Area field, greyed out,
  until a different project is chosen: the task belongs where its
  project does. An existing project with no Area plus a chosen Area tags
  the task itself with that Area. The form also takes an optional
  start date, deadline, 1–10 priority, tasks it waits on, and subtasks. A filed task takes the API's
  default status (`Backlog`) and default ladder level. If its name has `#agent`, the
  web app sets `agentState: queued` itself, since the dispatcher only
  sees `Unsorted` tasks.
- **Sign-in** is the app's own email/password form using SRP against the
  web app client, the same flow as mobile. No Cognito Hosted UI, so no
  Cognito domain.
- **Emailed links, not codes.** A CustomMessage trigger
  (`backend/src/auth/email-links.ts`) turns Cognito's code emails into
  links into the web app; the email and code ride in the fragment, so
  they never reach CloudFront. Every other Cognito email keeps its
  default text.
  - **Set a password:** "Forgot password?" under the password field
    opens a separate Forgot password screen (email, filled in from
    sign-in, and "Send reset link", then "Send again" after a short wait;
    shared logic in `packages/auth/src/password-link.ts`). It starts
    Cognito's forgot-password flow, whose email becomes a link to
    `<web app>/#set-password?email=…&code=…`. That screen sets the
    password and signs straight in. The link works for one hour; an
    expired one offers to send another.
  - **Verify an account:** signing up (and "send a new link") emails a
    link to `<web app>/#verify?email=…&code=…`. That screen confirms the
    account and opens sign-in with the email filled in. The link works
    for 24 hours. Signing in before verifying offers a new link.
- **Token storage: localStorage**, so a session survives reloads for the
  refresh token's 30 days. The cost is that any script running on the page
  could read the tokens, so CloudFront serves a strict
  Content-Security-Policy to keep injected scripts from running:
  `default-src 'none'`, scripts, styles and images only from the app's own
  origin, network calls only to itself, the API's origin and Cognito, the
  web app manifest from its own origin, and no framing, `<base>` or form
  posts. The service worker (`public/sw.js`, desktop notifications) is the
  app's own script too. It also sends HSTS, `nosniff`,
  `X-Frame-Options: DENY` and `Referrer-Policy: no-referrer`. The bundle
  loads no third-party scripts.
- **Domain:** the CloudFront distribution's default domain until a custom
  domain is chosen.

## Backend

- **API Gateway + Lambda** — Express app via `serverless-http`, same pattern
  used on other projects for familiarity, but its own separate deployment
- **CORS** — required for the browser client; mobile apps aren't subject
  to the same-origin policy. API Gateway answers preflight itself
  (`OPTIONS` is unauthenticated, a mock integration whose template checks
  the allowlist), so preflights never take one of the account's Lambda
  slots; the Express app adds CORS headers to its responses (and answers
  preflight for local runs); and API Gateway's own error responses (a 401
  from the authorizer never reaches the Lambda) carry the same headers. Allowed origins are an allowlist per environment
  (`ALLOWED_ORIGINS_BY_ENV` in the stack, passed to the Lambda as
  `CORS_ALLOWED_ORIGINS`): `http://localhost:5173` on stage for local
  development, plus each environment's web app CloudFront domain, which
  the stack adds itself.
  Gateway responses can't check that allowlist, so they echo the request's
  `Origin`; they carry only an error message, and the API uses bearer
  tokens rather than cookies.
- **Request authentication** — API Gateway's Cognito user pool authorizer
  verifies a Cognito **access token** (`Authorization` header, scope
  `aws.cognito.signin.user.admin`) on every method except `GET /health`
  and `OPTIONS`. The backend reads the caller's id only from the verified
  `sub` claim that API Gateway passes through (`auth/current-user.ts`),
  never from a client-supplied header, and responds 401 when there are no
  verified claims. There is no local auth-bypass mode; tests and local
  runs mock the claims object.
- **Expired tokens** — amazon-cognito-identity-js judges a stored access
  token's expiry by the clock drift it measured when the token arrived. A
  refresh answer that lands late (a laptop asleep mid-refresh) or a clock
  corrected since leaves it sending a token that has expired, which the
  authorizer turns away with a 401. The API client (`packages/api-client`)
  then renews the token once from the refresh token (`refreshAccessToken`
  in `packages/auth`, which measures the drift again), shared by every call
  turned away meanwhile, and sends the call once more; writes too, since
  the authorizer refused it before anything ran. When the session can't be
  renewed, web and phone show "Your session ended. Sign in again" with a
  Sign in button. API Gateway's own messages ("The incoming token has
  expired", "Endpoint request timed out") are never shown; a failure reads
  as the API's own message or "Something went wrong. Try again in a
  minute."
- **Delegated access** — an agent worker's service user can act on a
  user's data by sending `X-Act-As-User`, honored only when a `DELEGATE`
  record for that pair exists and only on an allowlist of routes. The
  backend then sets `req.userId` to the owner and `req.actorUserId` to
  the service user. Full design in `AGENT-WORKERS.md`.
- **DynamoDB** — single-table design (full schema in `DATA-MODEL.md`)
- **Cognito** — own user pool, separate from any other project's auth,
  structured for real multi-tenant/team use from the start (see
  `COLLABORATION.md`). **One app client per platform** — mobile, web, and
  agent workers — so each one's access can be audited/revoked
  independently. Mobile and web are public clients with no secret, using
  SRP; the agent client is confidential, with a secret, since workers run
  on machines the user controls (see `AGENT-WORKERS.md`). The mobile and
  agent and web clients are in `auth-construct.ts`.
- **Inviting a user** — an admin creates the account with no email, gives
  it a random password nobody knows (Cognito only sends reset links to
  confirmed accounts, not ones still holding a temporary password), then
  sends the set-password link. Values come from the stack outputs:

  ```
  aws cognito-idp admin-create-user --user-pool-id $USER_POOL_ID --username $EMAIL \
    --user-attributes Name=email,Value=$EMAIL Name=email_verified,Value=true --message-action SUPPRESS
  aws cognito-idp admin-set-user-password --user-pool-id $USER_POOL_ID --username $EMAIL \
    --permanent --password "$(openssl rand -base64 30)Aa1"
  aws cognito-idp forgot-password --client-id $WEB_CLIENT_ID --username $EMAIL
  ```

  Never give an account a temporary password (`admin-create-user`
  without `--message-action SUPPRESS`, or with `RESEND`): Cognito won't
  send a set-password link to such an account, and the app has no
  temporary-password screen. The second step also fixes an account left
  in that state. The person can instead use "Forgot password?" on the
  sign-in form after the first two steps.
  Otherwise, people make their own accounts (COLLABORATION.md, Signing
  up).
- **S3** — a private files bucket for Drive uploads, which browsers reach only
  through presigned URLs (`AI-MANAGER.md`, Storage). Also used for exports (PDF/CSV budget or goal snapshots) and for
  hosting the built `apps/web` static bundle behind CloudFront

## Deploy & repo flow

- GitHub repo, feature/working branches only. Branch naming, the
  pre-merge checklist, and reporting rules are in `CLAUDE.md` (Git workflow).
- Flow: feature branch → `stage` (test) → `main` (production). Claude
  merges its own feature PRs into `stage` once the pre-merge checklist
  passes and watches the Deploy Stage run to a conclusion. Changes that are
  destructive or hard to reverse (a resource delete or replacement in
  `cdk diff`, IAM or OIDC trust, a DynamoDB key schema or GSI) wait for
  Elise. `stage` → `main` promotion happens only when Elise says "promote".
- Every PR targets `stage`. The `stage` → `main` promotion PR is the only PR
  that targets `main`.
- Pushes to `stage` and `main` deploy automatically (see CI/CD below), so a
  merge is a deploy.
- Infra-as-code: **AWS CDK (TypeScript)** — chosen over Serverless
  Framework given plans to sell this app on the App Store to multiple
  users and keep adding complex features over time; CDK avoids Serverless
  Framework's revenue-gated free tier and shares a language with the Expo
  client

### CI/CD

- **GitHub Actions:** `deploy-stage.yml` runs on push/merge to `stage`;
  `deploy.yml` runs on push/merge to `main`. Merging the branch is what
  triggers the AWS deploy. `cdk deploy` runs outside CI only when a task
  names the stack, after a clean `cdk diff`; `cdk bootstrap` is never run
  by Claude.
- **Auth: OIDC federation, not long-lived access keys.** GitHub Actions
  authenticates to AWS via a trust relationship (GitHub's OIDC provider +
  an IAM role scoped to this specific repo), getting short-lived,
  per-run credentials rather than a stored secret that could leak.
  Consistent with the security posture already established elsewhere
  (KMS-encrypted tokens, least-privilege Lambda grants, no client secrets
  on public Cognito clients).
- **Trust scope:** each env's role trusts exactly one `sub` claim, matched
  with `StringEquals`: this repo plus that env's branch (stage role:
  `refs/heads/stage`, prod role: `refs/heads/main`). The repo uses GitHub's
  immutable OIDC subject, so the claim embeds numeric ids:
  `repo:smellycat-io@199698335/whats-next-manager@1365035550:ref:refs/heads/<branch>`.
  A recreated repo with the same name gets a new id and can't inherit the
  trust.
- **OIDC provider ownership:** IAM allows one GitHub OIDC provider per
  account, and stage and prod share an account. The stage stack owns the
  provider; the prod stack imports it by its fixed ARN. This is a fixed
  per-env setting, not a synth-time existence check, because switching the
  owning stack to an import would make CloudFormation delete the real
  provider. In a fresh account, stage must be deployed before prod.
- **This trust relationship is itself infrastructure** — a fifth CDK
  construct (alongside Database/Auth/Storage/Api) that creates the IAM
  OIDC identity provider and the scoped IAM role GitHub Actions assumes.
  Not a manual AWS console click that goes untracked.
- **Bootstrapping order:** this OIDC construct has to be deployed manually
  once, the same way `cdk bootstrap` was — GitHub Actions can't deploy the
  very trust relationship it needs in order to function. Once that one
  manual deploy is done, every subsequent deploy (stage and prod) runs
  through the pipeline automatically.

## Open questions / not yet decided

- Whether the schedule ever becomes editable in-app, or stays a static
  reference view
- Export format for S3-stored snapshots (PDF vs. CSV vs. both)
- Plaid environment/plan (sandbox vs. production access) and which
  institutions need support first
- Merchant-based auto-recategorization: exact matching rule (merchant name
  string match vs. Plaid merchant ID) not yet decided
- Whether the web app moves its tokens to httpOnly cookies (through new
  backend auth endpoints) once it has more than one user
- How the mobile app ships beyond Expo Go: an EAS build installed
  directly, the Play Store, and when iOS (TestFlight) follows

See also `DATA-MODEL.md` for schema-level open questions and `AGENT.md`
for the Journal agent's open questions.