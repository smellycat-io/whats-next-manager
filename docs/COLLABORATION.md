# Collaboration: Shared Projects & Workspaces

People work together on **Projects**. A Project can be shared directly
with anyone, and a company can group its shared Projects under a
**Workspace** so its whole team reaches them. Example: PIN is a Workspace
for everyone at PIN, and MAF is a Project in it, shared as well with
people outside PIN who work on MAF only.

Collaboration is free (see Plans in `ARCHITECTURE.md`). Someone invited to
a Project never needs the paid full-life plan, so the Priority Ladder and
each person's Areas stay out of anything shared: the ladder is a personal
view, not part of a Project.

Implemented in the API: shared Projects, roles, the access check, the
Project's task routes, assignment and the backup person, project
settings, the member list (changing roles, removing people, leaving),
invite links, sharing a personal project and moving it back, the list
of shared tasks that reach each person, and Workspaces (their people,
invite links and Projects, and roles through them). In the web app: each
project's settings panel (sharing, settings, people, invite links,
leaving, making it personal again), the join screen, a shared Project's
own page (all its tasks, assignees, adding tasks there), "My tasks", and
shared tasks that reach the user in their To-Dos on their own ladder,
and Workspaces: a sidebar section with each Workspace's Projects nested
under it, a Workspace page (its Projects' tasks) with a settings panel
(name, Projects, people, invite links, leaving, deleting), and choosing a
Workspace when adding or sharing a project. Plans aren't in the web app
yet, so everyone sees shared tasks in To-Dos. Not yet implemented: everything else here, in
the order under Build order.

## Concepts

- **Shared Project.** The same `PROJECT` and `TASK` entities as a
  personal project, stored in the Project's own partition instead of one
  user's, so no one member owns the data. Every member sees the same
  tasks. A personal project becomes shared when its owner shares it (see
  Sharing an existing project).
- **Workspace.** A named group, such as a company. Its members reach
  every Project in it with their Workspace role, unless they're limited
  to some of its Projects: picked when they're invited by email, or
  later in its People ("Only MAF"), and kept as `projectIds` on their
  Workspace `MEMBER` (PERMISSIONS.md). A Project belongs to at
  most one Workspace and can still have its own members from outside it.
- **Member.** A person with a role on a Project or a Workspace.

## Roles

Six roles, the same on Projects and Workspaces: Owner, Manager, Staff,
Finance, Partner and Viewer. Each gives none, view or edit on every
section of a space (tasks, documents, the tracker's tabs, the budget,
people, and so on). PERMISSIONS.md has the table. Staff were called
members before; a stored `member` role reads as Staff.

- A person's role on a Project is their own role there, if they have
  one, whether it's higher or lower than their Workspace role. That
  includes "No access" (`none`). Otherwise their Workspace role applies.
  A Workspace owner is an owner of every Project in it unless a Project
  says otherwise.
- Joining a Project by invite never lowers what its Workspace already
  gives someone; an Owner or Manager sets a different Project role on
  purpose, from its People.
- A Project or Workspace always has at least one owner: the last owner
  can't leave, be removed or be demoted. Managers never make, change or
  remove owners.
- Anyone can leave on their own.
- Creating a Project in a Workspace takes the projects section's edit:
  Owners, Managers and Staff.

## Joining

The way in is chosen by the Project or Workspace owner. All three create
the same `MEMBER` record:

1. **Add by email** (built 2026-12-16; replaces the planned "add
   directly" and email-invite steps). The owner enters an email and a role
   in the panel's Add people. The invite is kept under that email
   (`INVITED_EMAIL#<email>`, plus `EMAIL_INVITE#<email>` in the space's
   partition for owners to see and withdraw), and the app tries to email
   them from invites@whatsnext.locker through SES. Those emails don't go
   out yet: the whatsnext.locker identity in SES isn't verified (its DKIM
   records aren't in DNS), and SES refuses the API's send for the
   invites@ address. Until then, share an invite link. Whenever someone signs in with that
   email, verified by Cognito, the app calls `POST /invites/claim` and they
   join, whether they had an account already or made one later. Nothing to
   click in the email. Invites don't expire; an owner withdraws them. If
   the email can't be sent, the invite still works.
3. **Invite link.** The owner creates a link with a role (member or
   viewer, never owner). Anyone signed in who opens it joins with that
   role. A link can have an expiry date and can be revoked at any time;
   revoking stops new joins and doesn't remove people who already joined.

Joining never changes the role of someone already on the Project, so a
member who opens a viewer link stays a member. Only people join: an
agent acting for someone can't accept an invite.

### Signing up

Anyone can make an account (decided 2026-12-11; until then sign-up
needed an invite). The sign-in form's "New here? Create an account"
takes an email and password; Cognito then emails a verify-account link
(ARCHITECTURE.md, Sign-in), which opens the app, confirms the account and
goes on to sign-in. An invite link opened while signed out keeps its
token through all of this, so the person joins through
`/invites/accept` once signed in, like anyone else. The verify link opens
a new tab, so the web app keeps the token in the browser's local storage
for a day (the verify link's life) and drops it once the join is done or
declined (`join-link.ts`).

An invite's token is `<scope>:<scopeId>:<inviteId>` (scope `project` or
`workspace`), carried in the URL fragment the way the set-password link
is, so it never reaches CloudFront logs. The invite id is a random UUID.

## Priority in shared Projects

- **Inside a shared Project, the 1–10 priority decides the order until a
  task's deadline enters the sprint window, a rolling 14 days from today
  (overdue counts). From then on it comes first, earliest deadline
  first. The rest sort by their 1–10 priority (importance, P1 first),
  then deadline, then creation time.** This is the same ordering
  personal tasks use below their ladder level (see `ARCHITECTURE.md`).
  Nothing about the ladder is stored on a shared task: no
  `priorityLevelId` and no `areaIds`.
- **On the full-life plan**, each member can file a shared Project into
  their own Areas. Those tags are private to that member (stored on their
  `PROJECT_MEMBERSHIP` record). The Project then appears in that member's
  To-Dos under those Areas like any of their own projects, and its tasks
  take a ladder level in their views through the usual
  highest-urgency-Area resolution in `ARCHITECTURE.md`. Without tags, the
  tasks have no ladder level and sort after those that do.

## Which shared tasks reach each person

A member's own task views (their personal Daily and To-Dos on the
full-life plan) include a shared Project's:

- tasks they lead or are Involved in (see Task people),
- open unassigned tasks they made, or their AI manager made for them,
  so filing work into a shared Project never hides it from them, and
- unassigned tasks that need someone, which by default means an open
  (not done) unassigned task due within the sprint window (the next 14
  days, or overdue), or with a priority of P3 or higher (P1–P3). These reach every owner and member, so someone picks them up.
  Viewers don't get them, since they can't take tasks.

Which unassigned tasks count is set per Project in its settings. Every
other task stays in the Project's own view.

## Project settings

Every project has a settings panel. On a personal project it holds the
name, its Areas, and sharing. A shared Project adds these, which its
owners change and everyone can see:

| Setting | Default | What it does |
|---|---|---|
| Show unassigned tasks to everyone | on | Whether unassigned tasks reach members' own views at all |
| Priority cutoff | P3 | Unassigned tasks at this priority or higher reach everyone |
| Include unassigned tasks due soon | on | Unassigned tasks due within the sprint window reach everyone |
| Backup person | the person who shared or created the Project | Leads the tasks of anyone who leaves (see Task people) |

Each member's private Areas for the Project live in the same panel, under
their own name, and only they see them.

## Task people

Decided 2026-12-29. A shared task has one **Lead**, who sees it through,
and a list of others **Involved**. "Unassigned" means it has no Lead.
The rules live in task-rules (`people.ts`); the API checks them
(`lib/task-people.ts`).

- The Lead is `TASK.assignedToUserId`, optional: someone on the Project
  (directly or through its Workspace) whose role can edit tasks. Viewers
  and Finance can't lead.
- Involved is `TASK.involvedUserIds`, a list on the task item (no index of
  its own): anyone with access to the Project, viewers included.
- No one is both the Lead and Involved, or Involved twice; the API refuses
  either. Changing the Lead never changes Involved, so to make someone
  Involved the Lead, take them off Involved first. The apps only offer
  people who fit.
- Involved people see the task and hear about it the way the Lead does:
  it reaches their own views, and they're notified of its comments.
- **Someone invited who hasn't joined yet** can be the Lead or Involved,
  so tasks don't wait for them. On a task they're `invite:<email>`, the
  email of a pending email invite to the Project, or to its Workspace
  that reaches the Project; leading uses the role they were invited with.
  When they join (claiming their invites after signing in), each task in
  the Projects the invite covered gets their user id in that place. A
  withdrawn invite takes them off those tasks. Everyone on the Project
  sees them in the Lead and Involved pickers and on task chips by email,
  tagged Invited (`personLabel`, `invitedLabel` in task-rules).
- When someone loses access to a Project, the tasks they lead there move
  to the Project's backup person, and they come off Involved everywhere
  there. If there's no backup, or the backup is the one leaving, those
  tasks have no Lead. Someone made a viewer stops leading but stays
  Involved. The backup must be able to lead; if the backup loses access,
  the setting is cleared and the owners see that it needs a new one.
- Personal (unshared) tasks have neither.

## Task comments

Decided 2026-12-29.

- Anyone who can see a task can comment on it, view-only people too; a
  personal task's comments are its owner's notes. Only a comment's writer
  edits or deletes it.
- A comment is an entry in the task's progress log (`TASK_UPDATE`, kind
  `comment`, with `mentions` and `editedAt`), so it goes when the task
  does, and agents read comments with the rest of the log.
- `@name` (display name, or the part of the email before the @) mentions
  one of the Project's people. Those mentioned, the task's Lead and
  everyone Involved are notified, never the writer, on every device they turned
  notifications on for (the background function's `task_comment_notify`).
  Editing doesn't notify again.
- At most 4,000 characters.
- **@manager** in a comment asks the manager (background job
  `task_comment_answer`, `manager/task-comment-answers.ts`). It works in
  the task's space (its shared Project; or its owner's project, first
  Area, or Home) with what everyone who sees the task can see, reads the
  task and its thread, and answers as a comment by `manager` that
  mentions who asked. What it suggests (update_task, add_task, …) waits on
  that comment for the asker's Do it or Skip (`.../comments/:commentId/
  approve|decline {index | all}`), with per-change Undo (`.../undo
  {index}`). It counts as one of the asker's manager replies for the day,
  or uses their own key; on Ollama it says it can't answer here yet. The
  web panel re-reads for up to two minutes until the answer comes.
- API: `POST /tasks/:id/comments {text}`, `PUT` and `DELETE
  /tasks/:id/comments/:commentId`, and the same under
  `/projects/:projectId/tasks`; commenting there takes the tasks' view.
  `GET .../:id/updates` lists comments with the rest of the log.

## Sharing an existing project

Sharing a personal project moves it into its own partition: the project
item, its tasks and their `TASK_UPDATE`s are written to the new
partition, then removed from the owner's. The owner becomes its owner.
Along the way:

- The project's `areaIds` become the owner's private tags on their
  `PROJECT_MEMBERSHIP`.
- Each task drops `priorityLevelId` and `areaIds`, and keeps its
  importance.
- A blocker on a task outside the project is dropped, since a shared task
  can only wait on tasks in the same Project.
- Time entries stay in the owner's partition, still pointing at the same
  project id (ids are unique across partitions).
- Personal tasks outside the project that waited on one of its tasks stop
  waiting on it.
- Queued agent work is dropped, since agents can't claim shared tasks.
  While an agent is working on one of the project's tasks (claimed or
  running), sharing waits and the API answers 409.

The copies are written before the originals are deleted, so a share that
fails partway can be retried and carries on.

## Adding a Project to a Workspace

**Add project**, in a Workspace dashboard's Projects header, starts a new Project in it, or moves
in one of the caller's own that's in no Workspace yet. A personal project
is shared into it as above. A shared Project moves in with
`POST /projects/:id/workspace { workspaceId }`: its owner does, as a
member or owner of the Workspace. Its people stay on it, and the
Workspace's people reach it with their Workspace role. Moving a Project
out of a Workspace, or between them, isn't built.

## Moving a Project back

Once the owner is the only person left on a shared Project, they can
make it personal again. The reverse of sharing:

- Only possible when no one else can reach it: no other members, and not
  in a Workspace. Pending invites and invite links are deleted.
- The Project and its tasks move back to the owner's partition, and the
  owner's private Areas become the project's `areaIds`.
- Each task's ladder level comes from those Areas again, through the
  usual resolution, so the Project sits where it did in the owner's
  personal list while it was shared.
- Assignees are cleared, since personal tasks have none.
- The Project's settings that only matter when shared are dropped.

On the free plan there are no Areas or ladder, so a moved-back Project
simply becomes one of the user's own projects.

## Access control

One check, `projectRole(userId, projectId)`, decides access for every
shared-Project request:

1. Read the caller's `MEMBER` record in the Project's partition. If
   there is one, it decides (`none` means no access).
2. Otherwise, if the Project belongs to a Workspace, their `MEMBER`
   record there decides. Neither means no access: the API answers 404,
   so a Project's existence isn't revealed.

Routes state what they need as a section and level, like `tasks:view`
or `budget:edit` (PERMISSIONS.md), and call the check through
`requireProjectRole` / `requireRole` in `backend/src/auth/project-access.ts`
or `spaceAccess`. Someone who can see a section but not change it gets
403; someone who can't see it gets 404. Workspace routes use the same
check against the Workspace alone.

Agent workers' delegated access (`AGENT-WORKERS.md`) stays limited to the
owner's personal partition; shared Projects aren't reachable through it,
and `GET /projects` lists only personal projects to a delegate. Shared
tasks can't be claimed: the claim and heartbeat routes exist only under
`/tasks`.

## Data model

Shared Projects and Workspaces each get their own partition. The member
list and role live in that partition, and each user keeps a reverse
lookup in their own partition to list what they belong to. The role is
stored once, on `MEMBER`.

| PK | SK | type | attributes |
|---|---|---|---|
| `PROJECT#<projectId>` | `METADATA` | `PROJECT` | name, workspaceId (optional), createdBy, createdAt, showUnassignedToEveryone, unassignedPriorityCutoff (1–10), includeUnassignedDueSoon, backupAssigneeUserId (optional) |
| `PROJECT#<projectId>` | `MEMBER#<userId>` | `MEMBER` | role (owner/member/viewer), email, displayName, joinedAt, joinedVia (direct/email/link) |
| `PROJECT#<projectId>` | `INVITE#<inviteId>` | `INVITE` | email, role, invitedBy, createdAt, expiresAt |
| `PROJECT#<projectId>` | `INVITE_LINK#<linkId>` | `INVITE_LINK` | role (member/viewer), createdBy, createdAt, expiresAt (optional) |
| `PROJECT#<projectId>` | `TASK#<taskId>` | `TASK` | the personal `TASK` shape in `DATA-MODEL.md`, minus priorityLevelId and areaIds, plus assignedToUserId (the Lead) and involvedUserIds |
| `PROJECT#<projectId>` | `TASK_UPDATE#<taskId>#<timestamp>` | `TASK_UPDATE` | same as personal |
| `WORKSPACE#<workspaceId>` | `METADATA` | `WORKSPACE` | name, createdBy, createdAt |
| `WORKSPACE#<workspaceId>` | `MEMBER#<userId>` | `MEMBER` | same as on a Project |
| `WORKSPACE#<workspaceId>` | `INVITE#<inviteId>` / `INVITE_LINK#<linkId>` | `INVITE` / `INVITE_LINK` | same as on a Project |
| `WORKSPACE#<workspaceId>` | `PROJECT#<projectId>` | `WORKSPACE_PROJECT` | name — lists a Workspace's Projects in one query |
| `USER#<id>` | `PROJECT_MEMBERSHIP#<projectId>` | `PROJECT_MEMBERSHIP` | areaIds (optional — the member's private filing, full-life plan only) |
| `USER#<id>` | `WORKSPACE_MEMBERSHIP#<workspaceId>` | `WORKSPACE_MEMBERSHIP` | none beyond the keys |
| `INVITEE#<email>` | `INVITE#<scope>#<scopeId>#<inviteId>` | `INVITEE_INVITE` | reverse lookup so a signed-in user can list invites sent to their email; removed with the invite |

- `INVITE.email` and `INVITEE#<email>` use the address lowercased.
- An expired invite or link is refused when used and listed as expired;
  nothing deletes it on a schedule.
- Revoking a link deletes its `INVITE_LINK` record.
- `MEMBER.email` and `displayName` are copied from the account when the
  person joins, so a member list is one query. The API reads them from
  Cognito's `GetUser` with the person's own access token, which needs no
  IAM permission (access tokens carry no email claim).
- Deleting a Project deletes its whole partition, every member's
  `PROJECT_MEMBERSHIP`, and its `WORKSPACE_PROJECT` if any. A Workspace
  can only be deleted once it has no Projects.

## API endpoints

Shared and personal Projects share the `/projects` routes. A Project
listed by `GET /projects` says which it is.

- `GET /projects` — personal Projects plus every shared one the caller
  reaches, directly or through a Workspace. Each shared one adds
  `shared: true`, `role`, `workspaceId`, and the caller's private
  `areaIds`.
- `POST /projects` — `{ name, areaIds?, shared?, workspaceId? }`.
  `workspaceId` implies shared, and takes the member role on the
  Workspace.
- `POST /projects/:id/share` — `{ workspaceId? }`, shares a personal
  project (see Sharing an existing project).
- `POST /projects/:id/unshare` — owner, once no one else can reach it
  (see Moving a Project back).
- `PUT /projects/:id` — on a shared Project, `name` and the settings
  take the owner role, and `areaIds` sets the caller's own private tags.
- `DELETE /projects/:id` — owner. Deletes the whole Project, tasks included (see Data model).
- `GET|POST /projects/:projectId/tasks`, `PUT|DELETE
  /projects/:projectId/tasks/:id`, `GET|POST
  /projects/:projectId/tasks/:id/updates` — the personal task routes,
  run against the Project's partition. Same handlers, mounted twice. They
  refuse `priorityLevelId` and `areaIds`, keep every task in its Project,
  and check its Lead and Involved (see Task people). A personal task
  refuses both.
- `GET /tasks/mine` — the shared tasks that reach the
  caller across their Projects (see Which shared tasks reach each
  person), for "My tasks" and the personal views. The caller's own day
  (`?today=`, sent with every call; see ARCHITECTURE.md, The person's
  own day) sets the sprint window. Each task's `priorityLevelId` is the one the caller's private
  Areas for its Project give it, or null. A delegate gets an empty list.
- `GET /projects/:id/members`, `POST /projects/:id/members` (add directly:
  `{ email, role }`, 404 when no account has that email), `PUT
  /projects/:id/members/:userId` (`{ role }`), `DELETE
  /projects/:id/members/:userId` (an owner removing someone, or anyone
  leaving). On a Workspace's Project, the list also has the Workspace's
  people who aren't on the Project directly, marked `via: "workspace"`
  (everyone else is `via: "project"`); they're managed on the Workspace.
  `?withInvited=1` adds those invited by email who haven't joined
  (`pending: true`, `userId` `invite:<email>`), for the task pickers.
  Anyone on the Project can ask for it, so everyone there sees pending
  invitees' emails (decided 2026-12-30); the People panel lists invites
  on their own, for owners and Managers.
  Someone leaving a Workspace drops off its Projects unless they're on
  one directly, and their tasks there go to each Project's backup person.
- `GET|POST /projects/:id/invites`, `DELETE /projects/:id/invites/:inviteId`
- `GET|POST /projects/:id/invite-links`, `DELETE
  /projects/:id/invite-links/:linkId`
- `GET /workspaces`, `POST /workspaces`, `PUT|DELETE /workspaces/:id`,
  and the same `members`, `invites` and `invite-links` routes under
  `/workspaces/:id`. `GET /workspaces/:id/projects`.
- `GET /invites` — pending email invites for the caller's email (not
  yet implemented).
- `POST /invites/preview` (`{ token }`) — `{ kind, name, role,
  currentRole }`: whether it's a Project or a Workspace, its name, the
  role the invite grants, and the caller's current role if they're
  already on it, so the app can show what's being joined.
- `POST /invites/accept` (`{ token }`, for email invites and links) —
  joins and returns `{ kind: "project", project }` or `{ kind:
  "workspace", workspace }`. An unknown, malformed or revoked token
  is 404, so a guess reveals nothing; an expired one is 410.
- `POST /invites/decline` (`{ token }`, email invites; not yet
  implemented).
- Tokens travel in request bodies, not paths, so they stay out of access
  logs.

Members, invites and links work the same on Projects and Workspaces, so
one module handles them for both scopes.

## In the apps

- The project list groups shared Projects by Workspace, then those shared
  directly, then personal ones.
- A shared Project's List and Kanban views sort as described in Priority
  in shared Projects. Each task's people show as chips, the Lead ringed
  and someone invited dashed (one `PersonChips` component per app, on
  List rows, Kanban cards and the task details).
- "My tasks" lists the shared tasks the user leads across all their
  Projects (`isLead` in task-rules), whatever the sort, and below them,
  in a box of their own, the open ones they're only Involved in
  (`involvedTasks`). The unassigned tasks that need someone reach Daily
  and To-Dos, not My tasks. The phone has no My tasks list. On the phone, the dashboards' "Your tasks" sprint list is the
  same set plus the person's own personal tasks.
- **Seeing each other's changes.** Both apps re-read tasks every 15
  seconds (`TASKS_REFRESH_SECONDS` in task-rules); the web app skips
  that while its tab is hidden and re-reads as soon as the tab is shown
  or the window is focused again, and the phone re-reads when it returns
  to the foreground. Nothing is pushed: a change shows on someone else's
  screen within one refresh. A shared Project whose tasks fail to load
  (a busy API) keeps showing what it last loaded, with a message that it
  will try again, rather than emptying the list.
- Every project has a Settings panel (see Project settings).
- The project screen has a People panel: members and their roles, pending
  invites, invite links, and add/invite controls for owners.
- An invite or join link opens the app, signs in or signs up, and shows
  what is being joined before accepting. In the web app a link is
  `<app address>#join=<token>`: the token stays in the URL fragment, out
  of CloudFront's logs, and is kept while the person signs in.
- The task form on a shared Project has a Lead and no Area or ladder
  fields. The web task panel sets the Lead and Involved; the phone shows
  them.

## Email

Invites and "you were added" notices are sent through Amazon SES from the
API. Finding an account by email for "add directly" uses Cognito's
`ListUsers`. Both are new permissions for the API Lambda, and SES needs
production access before it can email addresses that haven't been
verified.

## Build order

1. Shared Projects: partitions, roles, the access check, project task
   routes, assignment and the backup person, project settings, sharing
   and moving back, the sprint-deadline ordering, and invite links.
   Web app: Settings and People panels, link joining, assignee, "My
   tasks".
2. Workspaces: the same people tools on a Workspace, and Workspace
   Projects.
3. Email invites and adding directly: SES, Cognito lookup, the invite
   inbox.
4. Plans: the projects-only mode of the apps (see Plans in
   `ARCHITECTURE.md`).

## Not yet designed in detail

- **Push notifications** for assignment and new tasks, through Expo
  (each user's token on `SETTINGS.expoPushToken`) once the mobile app
  exists. Never for the actor's own action, and only to the person
  affected.
- **Shared agent chat.** Designed in `AI-MANAGER.md`: each Project and
  Workspace gets a Drive and an AI manager, with public chats that can be
  made private.
- **Household sharing** (sharing a whole Area): see `ROADMAP.md`.

## Open questions / not yet decided

- Whether Workspaces are free like Projects, or part of a paid team plan.
- Whether a Workspace's Clients and Contracts are shared through the
  Workspace (`CLIENTS-INVOICING.md`), and who can log billable time
  against a shared Project.
- Whether agent workers should be able to work on shared Project tasks,
  and whose token budget pays for it.
- How the agent's confirm-before-acting behavior (`AGENT.md`) works on
  shared data: whose confirmation counts.
- Whether owners can move a Project into or out of a Workspace after it's
  created.
