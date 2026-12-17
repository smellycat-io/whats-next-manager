# Permissions in shared Workspaces (design)

Status: design, decided 2026-12-17. Not built yet.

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
- **Access is set per section, not per item.** Whoever can see Assets
  sees all of them. Confidential things go in a separate Project with
  fewer people.
- **A Project role can be higher or lower than the Workspace role.** A
  person's role on a Project, when they have one, replaces their
  Workspace role there. A Workspace's Staff can be given less on one
  Project (Viewer, or No access); a partner can be given a Project alone.

## Sections

Each space is split into sections, and each role gets **none**, **view**
or **edit** (add, change, delete) on each:

| Section | What's in it |
| --- | --- |
| Tasks | Tasks, comments, logged time |
| Documents | Notes and files |
| Programs | The tracker's Programs tab, with each program's dashboard |
| Operations | The tracker's Operations tab |
| Assets | The tracker's Assets tab |
| Budget | Budget lines and totals, and tasks' costs |
| People | Members, invites, invite links, roles |
| Manager | Asking the space's AI manager |

## Roles

| Role | Tasks | Documents | Programs | Operations | Assets | Budget | People | Manager |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Owner | edit | edit | edit | edit | edit | edit | edit | yes |
| Manager | edit | edit | edit | edit | edit | none | invite (not owners) | yes |
| Staff | edit | edit | edit | edit | edit | none | view | yes |
| Partner | edit | view | view | none | none | none | view | no |
| Finance | view | view | view | view | view | edit | view | yes |
| Viewer | view | view | view | view | view | none | view | no |

Only owners rename or delete the space and change its manager model.
Today's **member** role becomes **Staff**: the team doing the day-to-day
work. Stored `member` records are read as `staff`, and are rewritten
when someone's role next changes, so no migration is needed. One thing
changes for Staff: they stop seeing budgets and tasks' costs. Owners and
viewers keep their names and access. "Member" still means anyone with a
role on a space, whatever the role.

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

1. Role table and `can()`. Map today's three roles onto it; nothing
   changes for owners or viewers.
2. API checks by section, and filtering task costs.
3. Manager context and tools by the asker's role, and the connector.
4. Web and phone: role picker with the table above, Project overrides,
   and hidden sections.
5. Audit log entries for role changes (SECURITY.md).

## Open

- Should a Partner see only the tasks assigned to them, or all tasks?
  For now they see all of the space's tasks.
- Should Finance's view of Tasks include logged hours (for billing)? For
  now it does.
