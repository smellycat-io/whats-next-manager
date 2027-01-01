# Permissions in shared Workspaces (design)

Status: decided 2026-12-17. Roles are built (steps 1–4 and the audit
log); sharing documents and files (steps 5 and 6) is next.

Today a shared Workspace or Project has three roles: owner, member and
viewer. A role covers everything in the space, and a person's Project
role is the higher of their Project role and their Workspace role
(COLLABORATION.md, Access control). That can't keep a partner out of the
budget, or let someone handle the budget without seeing everything else.

## Decisions

- **A fixed set of roles:** Owner, Manager, Staff, Partner, Finance and
  Viewer. Owners can't build their own; this keeps
  access easy to explain and audit. The model leaves room to add custom
  roles later.
- **The budget is for owners and Finance.** No other role sees budget
  lines or totals by default.
- **Access is set per section.** Whoever can see Assets sees all of
  them. Documents and files are the exception: each one can also be
  shared with only some people (Sharing documents and files, below).
- **A Project role can be higher or lower than the Workspace role.** A
  person's role on a Project, when they have one, replaces their
  Workspace role there. A Workspace's Staff can be given less on one
  Project (Viewer, or No access); a partner can be given a Project alone.
- **Someone can be limited to some of a Workspace's Projects** (an agent
  who works only on MAF). Their Workspace role then reaches only those;
  every other Project, including ones added later, is as if it weren't
  there until an Owner or Manager adds it to their list or gives them a
  role of their own on it. Owners always have every Project. Workspace-
  wide views follow: its List, Kanban, Deadlines and budget count only
  the viewer's Projects, and its manager draws only on Projects everyone
  reading its answer can see (in #general, every member).

## Sections

Each space is split into sections, and each role gets **none**, **view**
or **edit** (add, change, delete) on each:

| Section | What's in it |
| --- | --- |
| Tasks | Tasks, comments, logged time |
| Documents | Notes and files |
| Programs | The tracker's Programs tab, with each program's dashboard |
| Assets | The tracker's Assets tab |
| Budget | Budget lines and totals, and tasks' costs |
| People | Members, invites, invite links, roles |
| Manager | Asking the space's AI manager |
| Chat | Posting in a Workspace's `#general` (CHAT.md); everyone on it reads it |
| Sprint goals | Seeing a Workspace's sprint goals (SPRINTS.md). Each Project's goals are set with the Tasks section's edit |
| Epics | Making, changing, reordering, closing and deleting a Workspace's epics (EPICS.md); putting a task in one takes Tasks' edit |

## Roles

| Role | Tasks | Documents | Programs | Assets | Budget | People | Manager | Chat | Sprint goals | Epics |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Owner | edit | edit | edit | edit | edit | edit | yes | post | set | edit |
| Manager | edit | edit | edit | edit | none | invite (not owners) | yes | post | set | edit |
| Staff | edit | edit | edit | edit | none | view | yes | post | view | view |
| Partner | edit | view | view | view | none | view | no | post | view | view |
| Finance | view | view | view | view | edit | view | yes | post | view | view |
| Viewer | view | view | view | view | none | view | no | read | view | view |

Only owners rename or delete the space and change its manager model.
Changing someone's role in People waits for a confirm that says what the
new role allows ("Sam becomes Viewer: sees everything but the budget."),
with Keep to back out (decided Dec 18).
Today's **member** role becomes **Staff**: the team doing the day-to-day
work. Stored `member` records are read as `staff`, and are rewritten
when someone's role next changes, so no migration is needed. One thing
changes for Staff: they stop seeing budgets and tasks' costs. Viewers
stop seeing the AI manager's chats. Owners keep everything. "Member" still means anyone with a
role on a space, whatever the role.

## Profiles and asking to join

Requested 2026-12-28: each person gets a profile showing their
permissions, the parts of a Workspace they aren't on that they could
join, and a way to ask. Elise was away when the questions went out, so
these are the recommended answers, built 2026-12-29 (review them):
- **What can be asked for:** a Workspace's Projects and desks stay hidden
  from people limited out of them, as before, unless the Project's owner
  (in its settings) or the desk's settings mark it **Anyone in the
  Workspace can ask to join** (`joinable`, off by default). Only then does
  it show, by name, on the profile of someone it's hidden from. A desk in
  a Project they don't reach shows once they have the Project. Someone
  given their own role on a Project (even No access) was placed there by
  hand and isn't offered it.
- **Who decides:** the Workspace's owners and Managers (People: edit),
  in People: Approve adds it to the person's Project or desk list (the
  same as ticking it in their limits), and Decline drops the request.
  Both are in the audit log (`people.access_approved`,
  `people.access_declined`), as is the asking (`people.access_requested`).
- **The profile** shows, for each Workspace and shared Project: the
  person's role and what it allows by section (the table above), their
  limits ("Only MAF, PEN"; "No desks"), what they can ask to join with
  **Ask to join**, and what they've asked for.
- **API:** `GET /workspaces/:id/me` (role, `projectIds`, `deskIds`,
  `joinable`, `requested`); `POST /workspaces/:id/access-requests
  {kind, id}`; for owners and Managers, `GET /workspaces/:id/access-requests`
  and `POST .../access-requests/approve|decline {userId, kind, id}`. Code:
  `lib/access-requests.ts`.
- **Web:** the **Profile** tab of Your settings (Account in the sidebar,
  `#account`; the old `#profile` opens it too) shows
  each Workspace and shared Project as a card: the role and its hint,
  what it allows section by section (`roleAllows` in task-rules), the
  Project and desk limits, and **You can ask to join** with Ask to join,
  or "Asked · waiting for an owner or Manager". The setting is a checkbox
  in a Workspace Project's settings (owners) and in a desk's settings.
- **People:** on a Workspace, owners and Managers see **Asking to join**
  above the list ("Sam asks to join Beta (Project)") with Approve and
  Decline.

## Sharing documents and files

Decided 2026-12-17. A document, file or folder is shared with
**everyone** in the space by default, at each person's Documents level.
Its sharing can be changed to **only some people**:
- **Who can be chosen:** anyone with a role in the space, each set to
  view or edit. A share never gives more than the person's role does:
  someone whose role can only view Documents can only view it. Anyone
  else can be added by email, for that item only (Outsiders, below).
- **Owners always see everything.** Restricted items stay open to the
  space's Owners, for accountability, exports and deleting the space.
- **Folders pass sharing down.** Restricting a folder restricts
  everything in it. An item inside can be narrowed further, but can
  never be shown to someone who can't see the folder.
- **Who can change sharing:** the item's creator and the space's
  Owners.
- **Hidden, not just locked.** People who can't see an item don't see it
  in lists, search or the tracker's links. Opening it directly answers
  404.

### Outsiders

An item can be shared by email with someone who isn't in the space. They
get an email invite, as for Projects, and sign in or make an account.
They then see that item, or everything in that folder, under **Shared
with me**, and nothing else in the space: no tasks, people, tracker or
AI manager. They can view it, or edit it if the sharer allowed that.
Removing them, or deleting the item, ends their access. Every share,
change and removal is in the audit log.

### AI and sharing

- The manager uses a restricted item only in a private chat of someone
  who can see it. In a public chat, it acts as if the item isn't there,
  so answers can't pass it on to others.
- Attaching a restricted item to a public chat is refused.
- The Claude connector and Home's manager follow the same rules.

### Storage

A Drive item gets `access: "everyone" | "some"`. When it's "some",
`SHARE#<userId>` records under the item hold each person's level. An
outsider also gets a `SHARED_ITEM#<space>#<itemId>` record in their own
partition, which lists Shared with me. An item's access is worked out
from its own setting and its folders'.

## How it's enforced

- **One check in place of `hasRole`:** `can(userId, scope, section,
  "view" | "edit")`. The role table lives in shared-types, so the API and
  both apps read the same one.
- **API:** every route names its section. Reading needs view, and
  writing needs edit. A section someone can't see answers 404, as a
  Project they can't reach does today.
- **Apps:** they hide sections the person can't see, and the edit
  controls for sections they can only view.
- **AI manager:** the context and tools follow the asker's role. A
  Partner can't ask the manager at all. Finance's manager sees the
  budget, and Staff's never does. Answers can't leak a section the
  asker can't see.
- **Connector and delegates:** the Claude connector acts with the
  person's role, so the same limits apply. Delegates stay as they are,
  limited to their allowlist.
- **Project roles:** `projectRole` returns the Project role when there
  is one, and the Workspace role otherwise. "No access" is a Project
  member record with role `none`.
- **Tasks' costs:** estimatedCost and actualCost belong to Budget. They
  are left out of task responses for anyone who can't see the budget,
  and only Budget edit can change them.

## Build order

1. Role table and `can()`. Map today's three roles onto it.
2. API checks by section, and filtering task costs.
3. Manager context and tools by the asker's role, and the connector.
4. Web and phone: role picker with the table above, Project overrides,
   and hidden sections.
5. Document and folder sharing within the space, with the manager's
   rules.
6. Sharing with outsiders by email, and Shared with me.
7. Audit log entries for role and sharing changes (SECURITY.md).

## Settled

- Partners see everything in the space (all tasks, documents and the
  whole tracker) except the budget, which stays with Owners and Finance.
  Decided 2026-12-17.

- Finance sees the hours logged on tasks, for billing. Decided
  2026-12-17.
