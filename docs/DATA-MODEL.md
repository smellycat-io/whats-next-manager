# Data Model

DynamoDB single-table design, partitioned by user, differentiated by a
`type` attribute. Same convention used on PIN, for pattern consistency, even
though this app's infrastructure is entirely separate (own AWS account/stack
— see `ARCHITECTURE.md`).

For the *behavior* built on top of these entities (Daily tab slotting,
priority inheritance, view switching, etc.), see `ARCHITECTURE.md` — this
doc is schema and API only. For the Journal tab agent's design, see
`AGENT.md`. For shared Projects and Workspaces, see
`COLLABORATION.md`. For time tracking, contracts and invoicing, see
`CLIENTS-INVOICING.md`. For external agent workers (delegated access, the
task queue, token budgets), see `AGENT-WORKERS.md`.

## Table

| PK | SK | type | attributes |
|---|---|---|---|
| `USER#<id>` | `BUDGET_CARD#<cardId>` | `BUDGET_CARD` | name, cardType (income/expense/business/computed), categoryIds (array — which categories feed this card), target (optional), order, linkedGoalId + unitValue (business cards only — revenue = linked goal's count × unitValue) |
| `USER#<id>` | `GOAL#<goalId>` | `GOAL` | name, cadence, count, goalType (tally/target), target (optional — required for target-type goals), areaIds (array — many-to-many, same as Projects/Tasks), priorityLevelId (optional override — defaults from areaIds using the same resolution logic as Tasks) |
| `USER#<id>` | `JOURNAL#<timestamp>` | `JOURNAL_ENTRY` | text, date |
| `USER#<id>` | `SCHEDULE#<day>` | `SCHEDULE_OVERRIDE` | blocks (only if the schedule becomes editable in-app) |
| `USER#<id>` | `TASK_ORDER#<listKey>` | `TASK_ORDER` | taskIds (the person's own order for one list, top first; listKey is the list's filter key, e.g. `all`, `project/<id>`; see `ARCHITECTURE.md`, Reordering by hand), updatedAt |
| `USER#<id>` | `TASK#<taskId>` | `TASK` | projectId (optional — omitted for standalone tasks), name, description, deadline (`YYYY-MM-DD`), startDate (optional `YYYY-MM-DD` — the task can't start before it), blockedByTaskIds (optional array of the user's other task ids that must be done before it can start; no task may wait on itself, directly or through others; a deleted blocker no longer holds it up), priorityLevelId, importance (optional 1–10, 1 first — orders the task within its project, never across ladder levels), areaIds (optional array — overrides project's tags when set), status (Unsorted/Backlog/To Do/In Progress/Done), completed, completedAt (set when it's marked done, kept while it stays done, cleared as it reopens; done tasks from before it read `updatedAt`), subtasks (array of `{id, name, status (Backlog/To Do/In Progress/Done), completed (= status is Done), importance (optional 1–10, orders it within the task), deadline (optional `YYYY-MM-DD`)}`), linkedCalendarEventId (optional — set once a deadline or time-slot triggers calendar sync), assignedToUserId (optional — shared Projects only, see `COLLABORATION.md`), source (phone/web/agent), createdAt, updatedAt, createdBy, agentState, agentClaimedBy, agentClaimedAt, agentHeartbeatAt (agent fields optional — see `AGENT-WORKERS.md`) |
| `USER#<id>` | `TASK_UPDATE#<taskId>#<timestamp>` | `TASK_UPDATE` | kind (progress/result/error), text, actorUserId — see `AGENT-WORKERS.md` |
| `USER#<id>` | `PRIORITY_LEVEL#<levelId>` | `PRIORITY_LEVEL` | name, order |
| `USER#<id>` | `AREA#<areaId>` | `AREA` | name, kind (life/work/project), defaultPriorityLevelId, archivedAt (optional — set while archived), sharedWorkspaceId (optional — reserved for household sharing, see `ROADMAP.md`; nothing reads it yet) |
| `USER#<id>` | `PROJECT#<projectId>` | `PROJECT` | areaIds (array of none or one: the Area it's filed under, see `AREAS.md`; a shared Project's filing is on each person's `PROJECT_MEMBERSHIP`, and ignored while it's in a Workspace), name, isWorkRole (optional boolean), marketRateMin, marketRateMax (reference range, only meaningful when isWorkRole is true) — billing terms live on `CONTRACT`, see `CLIENTS-INVOICING.md` |
| `USER#<id>` | `CLIENT#<clientId>` | `CLIENT` | name, contactName, contactEmail, billingAddress (optional), sharedWorkspaceId (optional, not yet implemented — see `CLIENTS-INVOICING.md`), notes, archived — see `CLIENTS-INVOICING.md` |
| `USER#<id>` | `CONTRACT#<contractId>` | `CONTRACT` | name (optional), issuerAreaId (optional — absent when the user is the issuer), clientId, projectIds (array), billingMode (invoiced/tracking), payUnit (hourly/flat/per-project), rate, flatRatePeriod (monthly/one-time), tokenBilling (passthrough/included), tokenMarkup, startDate, endDate, archived — see `CLIENTS-INVOICING.md` |
| `USER#<id>` | `TIME_ENTRY#<entryId>` | `TIME_ENTRY` | projectId, taskId (optional), createdBy, createdAt, actorType (human/agent), date, hours, billable (boolean), contractSnapshots (array), invoicedContractIds (array), notes; agent entries add provider, model, costType (paid/local), agentRunId, inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens, costUsd, costBasis (api-equivalent/actual) — see `CLIENTS-INVOICING.md` |
| `USER#<id>` | `INVOICE#<invoiceId>` | `INVOICE` | issuerAreaId (optional), clientId, contractIds (array), invoiceNumber (sequential per issuer), dateRangeStart, dateRangeEnd, timeEntryIds (array), totalAmount (computed), status (draft/sent/paid), createdAt, sentAt, paidAt, dueDate, notes, pdfS3Key — see `CLIENTS-INVOICING.md` |
| `USER#<id>` | `FOCUS_BLOCK#<blockId>` | `FOCUS_BLOCK` | day, startTime, endTime, areaIds (array — many-to-many, same shape as Project/Task/Goal; a task's effective Area tags are matched against this for slotting) |
| `USER#<id>` | `SETTINGS` | `SETTINGS` | autoSlotTasks (boolean), agentAutoExecute (boolean — when false [default], the Journal agent confirms actions before writing; see `AGENT.md`), agentMessagesToday (counter, resets daily — enforces the agent's rate-limit safety net, see `AGENT.md`), expoPushToken (optional — see `COLLABORATION.md`), tokenBudgets (array), budgetReservePercent (see `AGENT-WORKERS.md`), previews, archiveKeeps (`1m`/`3m`/`6m`/`1y`/`forever`, default `6m` — how long their task archive keeps finished tasks, see `ARCHITECTURE.md`), anthropicKey (KMS-encrypted) and anthropicKeyLast4 (the person's own Anthropic API key, see `PRICING.md`) |
| `USER#<id>` | `DELEGATE#<serviceSub>` | `DELEGATE` | label, createdAt — grants a service user access to this user's data, see `AGENT-WORKERS.md` |
| `USER#<id>` | `TRANSACTION#<txnId>` | `TRANSACTION` | date, description, amount, merchantName, categoryId — currently manually entered; `plaidTransactionId` reserved for future Plaid phase |
| `USER#<id>` | `CATEGORY#<categoryId>` | `CATEGORY` | name, budgetCardId (which card this category rolls up into), plaidCategoryMap (array — unused until Plaid phase) |
| `USER#<id>` | `AGENT_MESSAGE#<timestamp>` | `AGENT_MESSAGE` | role (user/assistant), text, actionsTaken (array — tasks/projects/budget-cards/goals created or edited by this message, for an audit trail) |
| `USER#<id>` | `GOOGLE_ACCOUNT` | `GOOGLE_ACCOUNT` | googleEmail, refreshTokenEncrypted (KMS-encrypted, single shared account-level CMK — see notes), calendarId, connectedAt |
| `USER#<id>` | `PROJECT_MEMBERSHIP#<projectId>` / `WORKSPACE_MEMBERSHIP#<workspaceId>` | `PROJECT_MEMBERSHIP` / `WORKSPACE_MEMBERSHIP` | reverse lookups of what the user belongs to — see `COLLABORATION.md` |

Shared Projects and Workspaces live in their own `PROJECT#<id>` and
`WORKSPACE#<id>` partitions (metadata, members, invites, and a shared
Project's tasks), with an `INVITEE#<email>` lookup for pending invites.
Their full schema is in `COLLABORATION.md`.

**Epics** (`EPICS.md`): `EPIC#<id>` items in a Workspace's partition
(name, description, ownerUserId, projectId, deskId, status, closedAt,
taskIds: its tasks' shared order) and `EPIC_ORDER#<place>` items (epicIds,
the shared order of a Project's, desk's or the Workspace's own epics). A
Workspace Project's task may hold `epicId`. A `TASK_UPDATE` of kind
`change` keeps a person's change of a task's epic, with `change`
(field, before, after, undone) for its Undo.

An epic turned from a task (`EPICS.md`, From a task) also holds
fromTaskId, blockedByTaskIds (what that task waited on), and for Undo
convertedTaskIds (the tasks its subtasks became) and waitingBlockers (each
waiting task's blockedByTaskIds before). The task stays where it was,
marked convertedToEpicId, convertedAt and convertedBy, with its comments;
every list leaves it out (`queryTasks`) and the task routes answer 404 for
it. A task that waited on it holds `blockedByEpicIds` instead, and is
served `waitsOnEpics` (the open ones, by name). No new index or key.

**Sprints** (`SPRINTS.md`): a Workspace's `METADATA` item may hold
`sprintAnchor` (the Monday its first sprint starts), and each sprint with
a goal is one `SPRINT#<start date>` item in its partition (goal,
updatedBy, updatedAt).

**Places** (`LIST.md`, Where a task is and Data): a Workspace Project's
task holds `place`, one string: `sprint:<first day>`,
`questions:<first day>`, `sprint-backlog:<first day>`,
`quarter:<first day>` or `backlog`. It's where the task was put, by a
person, a status or a deadline; the API serves where it is today (a
sprint that has ended hands its tasks on, a sprint that doesn't show yet
reads as the Backlog), with the status that place gives and
`rolledOverFrom` (the first day of the sprint it came from), worked out as
it's read, so no job runs. A task may also hold `reviewedFor`, the first
day of the sprint whose planning last reviewed it. A task stored with no place reads by the
first rule that fits (`LIST.md`, Existing tasks). In the Project's
partition, `SPRINT#<start date>` holds that Project's own goal and
planning for one sprint (goal, planned, plannedBy, plannedAt, plannedOn
(the finisher's own day), teamApproved, updatedBy, updatedAt; an item with
no goal and not planned is deleted; one whose plannedOn is before its first
day was planned early,
`SPRINT-PLANNING.md`), and `PLACE_ORDER#<place>` holds its team's shared order for
one place (taskIds, updatedAt; a move puts its task at its spot in the
order as stored then, and tries again if that changed meanwhile). The Project's and the Workspace's `METADATA` may hold
`plannedQuarters` (first days of the quarters planned); nothing sets it
until quarterly planning is built, so no quarter counts as planned.

**Deadlines** (`DEADLINES.md`) live with their space, like its tracker
and budget: `DEADLINE#<id>` and `DEADLINE_LINK#<deadlineId>#<taskId>` in a
shared Project's or Workspace's partition, or `DEADLINE#<kind>:<spaceId>#<id>`
and `DEADLINE_LINK#<kind>:<spaceId>#…` in the user's for an Area or
personal project.

**GSI:** `GSI1-sharedWorkspace` — partition key `sharedWorkspaceId`, sort
key `sk`. Sparse: only items with `sharedWorkspaceId` set appear. Built
for sharing whole Areas, which is now household sharing in `ROADMAP.md`;
nothing queries it yet.

**Deferred — not yet built:** `PLAID_ITEM` (institutionName, accountNames,
accessTokenRef, lastSyncedAt). Plaid's Transactions product is a recurring
per-account subscription cost, so bank connection is deferred until it's
worth paying for. Documented now so the `TRANSACTION`/`CATEGORY` shape
above doesn't need to change when it's added later — see `ARCHITECTURE.md`
Budget tab logic for the phased plan.

### Notes

- Single-table, `type`-differentiated design.
- Schedule is expected to stay mostly static/hardcoded in the client
  initially; `SCHEDULE_OVERRIDE` items are only needed once in-app editing
  is built.
- `TASK.projectId` is optional — a task can stand alone with no project.
- `TASK.subtasks` is replaced as a whole on every write. The API assigns
  an id to any subtask sent without one, defaults its status to `To Do`,
  and sets `completed` from the status. Subtasks have no Areas, project
  or ladder level of their own; they're filed wherever their task is.
  Subtasks saved before they had a status read as `Done` if completed,
  otherwise `To Do`.
- `AREA.kind` decides billing: `work` Areas are billable through
  contracts; `project` and `life` Areas are tracked as the user's own cost.
  A project or task may have at most one Work Area among its effective
  Area tags — see `CLIENTS-INVOICING.md`.
- Areas with no `kind` are read as Life Areas.
- An archived Area (`archivedAt` set) is hidden: `GET /areas` leaves it
  out unless asked (`?archived=true`), and the person's task list leaves
  out tasks filed only under archived Areas and in no project. Home's
  manager and budget skip it, and it doesn't count as the Work Area. Its
  projects, chats, budget and (unless moved) Documents stay with it, and
  restoring it brings everything back.
- **Simple Lists are fully unified with Projects/Tasks — no separate
  entity, no restricted feature set.** A "grocery list" is just a
  `PROJECT` like any other; its items are ordinary `TASK` records with the
  full feature set available (priority level, Area tags, deadline,
  status, subtasks) — simply left blank when not needed. There is no
  `isSimpleList` flag or special-cased task shape; the only difference
  between a quick list and a fully-structured project is how much of the
  existing optional structure the user chooses to fill in.
- `TASK.linkedCalendarEventId` connects a task to an actual Google
  Calendar event once it has a deadline or time slot — see
  `ARCHITECTURE.md` Task → Calendar sync for the full create/update/delete
  lifecycle.
- `TASK.areaIds`, when set, overrides the parent project's
  `areaIds` for that task (see priority/slotting resolution logic in
  `ARCHITECTURE.md`).
- `TASK.areaIds` is many-to-many: a task can be tagged with more than one
  Area. A project is filed under one Area at most, and a Workspace or a
  Project in one under none (`AREAS.md`, Filing).
- `GOAL.areaIds` and `GOAL.priorityLevelId` follow the exact same
  tagging and priority-resolution rules as `TASK` (see above) — a goal can
  belong to multiple Areas, and its effective priority defaults to the
  highest-urgency level among them unless manually overridden.
- `PLAID_ITEM.accessTokenRef` will store a **KMS-encrypted field on the
  user's record** (not AWS Secrets Manager) once the Plaid phase begins —
  same decision and cost rationale as `GOOGLE_ACCOUNT.refreshTokenEncrypted`
  below. Secrets Manager's per-secret monthly fee doesn't scale
  economically once this app has many users.
- `GOOGLE_ACCOUNT.refreshTokenEncrypted` uses **one shared KMS customer
  managed key (CMK) for all users** — not one key per user — encrypting
  each user's token as a separate ciphertext value on their own record.
  This keeps cost to a single $1/month key plus per-request encrypt/decrypt
  charges (first 20,000/month free, $0.03/10,000 after), rather than
  Secrets Manager's per-secret monthly fee, which would scale linearly and
  expensively with user count. See `ARCHITECTURE.md` Google Calendar token
  handling for the full rationale and the OAuth flow this token supports.
- `TRANSACTION.categoryId` is set automatically via `CATEGORY.plaidCategoryMap`
  once Plaid is added; currently set directly on manual entry. Can always
  be manually corrected — e.g., reclassifying a Venmo payment as rent, or
  moving a one-time tuition payment off a card's default categories
  entirely so it doesn't skew a recurring total.
- `BUDGET_CARD` replaces the old fixed four-tier `BUDGET` entity — cards are
  fully user- (or agent-) customizable: created, renamed, retargeted,
  reordered, or deleted freely. Defaults seeded on account creation: Income,
  Necessities, Subscriptions, Lifestyle, Business, Gap to Comfy.
- `BUDGET_CARD` of `cardType: business` computes revenue from a linked
  `GOAL` (via `linkedGoalId`) multiplied by `unitValue` — e.g., "PIN paying
  members" goal count × $8.99 — rather than an assumed target, so the card
  reflects whether the business is actually self-funding.
- "Gap to Comfy" is a `cardType: computed` card (Comfy target minus Income),
  not backed by its own transactions.
- `AGENT_MESSAGE` logs the Journal tab agent's chat history per user — see
  `AGENT.md` for the full agent design, permissions, and audit trail
  behavior.

## API endpoints

- `GET /budget-cards` / `POST /budget-cards` / `PUT /budget-cards/:id` /
  `DELETE /budget-cards/:id`
- `GET /goals` / `PUT /goals`
- `POST /goals/:id/increment`
- `GET /journal` / `POST /journal`
- `GET /schedule` / `PUT /schedule` (optional, only if schedule becomes
  editable)
- `GET /tasks` / `POST /tasks` / `PUT /tasks/:id` / `DELETE /tasks/:id`
- `GET /areas` / `POST /areas` / `PUT /areas/:id` / `DELETE
  /areas/:id`
- `POST /areas/:id/archive` — body `{ documents: "keep" | "home" }`;
  `home` moves its Documents into a new folder, named after it, in Home's
  Documents. `POST /areas/:id/restore` undoes it.
- `GET /projects` / `POST /projects` / `PUT /projects/:id` / `DELETE
  /projects/:id` (also covers what were previously "Simple Lists" — see
  unification note above). Deleting a personal project also deletes its
  tasks and their progress logs, and other tasks stop waiting on them;
  it's refused (409) while a contract or time entry points at the
  project, or an agent is working on one of its tasks.
- `PUT /projects/:id/work-role` — sets/clears `isWorkRole` and the
  market-rate range on a Project (see `CLIENTS-INVOICING.md`)
- `GET /clients` / `POST /clients` / `PUT /clients/:id` / `DELETE
  /clients/:id`
- `GET /contracts` / `POST /contracts` / `PUT /contracts/:id` / `DELETE
  /contracts/:id`
- `GET /usage/summary` / `GET /usage/budget`
- `POST /tasks/:id/claim` / `POST /tasks/:id/heartbeat` / `GET
  /tasks/:id/updates` / `POST /tasks/:id/updates`; `GET /tasks` accepts
  `status`, `agentState` and `updatedSince` filters (see
  `AGENT-WORKERS.md`)
- `GET /time-entries` / `POST /time-entries` / `PUT /time-entries/:id` /
  `DELETE /time-entries/:id`
- `GET /invoices` / `POST /invoices` (generates from selected
  entries) / `GET /invoices/:id` / `PUT /invoices/:id` (status updates) /
  `GET /invoices/:id/pdf`
- `GET /priority-levels` / `PUT /priority-levels` (bulk reorder) / `POST
  /priority-levels` / `DELETE /priority-levels/:id`
- `GET /focus-blocks` / `PUT /focus-blocks`
- `GET /settings` / `PUT /settings` (only `tokenBudgets` and
  `budgetReservePercent` are implemented so far)
- `GET /settings/anthropic-key` — `{ last4 }`; `PUT` — `{ key }`, checked
  with Anthropic once and refused if it rejects it; `DELETE` removes it.
  The key itself is never returned. Not for agents acting for the user.
- `POST /auth/google/connect` — exchanges a client-obtained OAuth
  authorization code for access + refresh tokens; stores the refresh token
  KMS-encrypted on the user's `GOOGLE_ACCOUNT` record (see `DATA-MODEL.md`)
- `GET /calendar/today` — proxies/merges Google Calendar events for the
  Daily tab; backend-proxied (see `ARCHITECTURE.md` Google Calendar token
  handling) — client never calls Google directly
- `GET /calendar/:date` — merged view for any date, powers Calendar tab's
  day-expand view
- `POST /calendar/events` / `PUT /calendar/events/:id` / `DELETE
  /calendar/events/:id` — create/edit/delete Google Calendar events
  directly from the app (requires `calendar.events` read/write OAuth scope)
- `GET /transactions` / `POST /transactions` — list and manually add
  transactions, with tier/category filters
- `PUT /transactions/:id` — edit/recategorize/re-tier a transaction
- `GET /categories` / `POST /categories` / `PUT /categories/:id` /
  `DELETE /categories/:id`
- `POST /agent/chat` — sends a message to the Journal tab agent; backend
  calls the Claude API with current app context (tasks, projects, budget
  cards, goals, recent journal entries) and tool-calling access to the
  relevant CRUD endpoints above, including Google Calendar events, returns
  the reply plus any actions taken
- `GET /agent/messages` — chat history
- `PUT /areas/:id/share` — sets or clears `sharedWorkspaceId` (household
  sharing, see `ROADMAP.md`)
- Shared Projects, Workspaces, members, invites and invite links: see
  `COLLABORATION.md`
- `POST /settings/push-token` — registers a user's Expo push token

**Deferred — not yet built:** `POST /plaid/link-token`, `POST
/plaid/exchange`. Added when the Plaid phase begins (see `ARCHITECTURE.md`).

## Open questions / not yet decided

(none remaining specific to this doc — see `ARCHITECTURE.md` and
`AGENT.md` for outstanding design questions, and `COLLABORATION.md` for
collaboration-specific open questions)