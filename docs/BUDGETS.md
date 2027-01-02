# Dashboards and budgets

Home, every Workspace and every Project has a dashboard, the space's
**Dashboard** view, which their pages open on. An Area
keeps the simpler dashboard: its open, overdue and done counts, what's
due next, and its budget. A program's dashboard (a Programs row on a
tracker, TRACKER.md) is in the row's panel.

Wireframes for web and phone: `docs/mockups/dashboards/`.

**Budgets are in preview** (decided Dec 17, before the beta). Accounts
see them only with the `budget` preview turned on: a setting
(`previews` on `GET`/`PUT /settings`, shared-types `PREVIEWS`) switched
on the web's unlinked `#previews` page, and read by the web and the
phone. Everyone else gets **Coming soon**: the Budget page and tab show
what budgets will do, dashboards show a Coming soon card in place of the
budget, and task costs, program budgets and cost questions are hidden.
The API and the manager are unchanged.

## Dashboards

Home's dashboard, and a Project's outside a Workspace, have these cards,
in this order. Each covers the space and everything under it; Home's
covers everything the person can see (HOME.md). A Workspace and its
Projects have the same cards in another order, on the Workspace's fixed
sprint (Sprint dashboards, below).

**Ask your manager.** A box that sends to the space's manager (Home's
manager on Home), with an attach button and two or three suggested
questions for that kind of space. The reply shows under the box. It shows
for everyone for now; gating it to the paid plan comes later.

**Areas, workspaces and projects.** On Home only: personal Areas and the
Priority Ladder never show on a Workspace or Project dashboard, which
shows its Desks in this place instead (DESKS.md). A menu of every space,
with a switch:
- **Ladder order** groups every Area, Workspace and Project under the
  person's priority levels, in ladder order, most basic needs first. An
  Area sits under its `defaultPriorityLevelId`. A Workspace or a project
  sits under its own `priorityLevelId` when it has one, which is the
  person's own placement and stored in their partition, and otherwise
  under the level of its first Area. Anything still without a level is
  in a callout at the top ("2 spaces aren't on your ladder yet", with
  **Place them**, which opens the ladder), since its tasks sort after
  everything else. Levels with nothing on them are left out and named in
  one line at the end ("Nothing on Safety or Esteem yet.",
  `ladderLayout`). Each item shows its kind ("Area", "Workspace",
  "Project in Studio") and its open task count.
- **Most used** is one list, most visited first. Visits are counted on
  each device, as the phone's swipe lists already do (`byMostVisited`).
  Each item also shows its level.

The current space is highlighted. **Edit ladder** opens the Priority
Ladder screen (`#ladder`). Its **Levels** card renames levels and
reorders them with arrows or by dragging, and **Add a level** adds one at
the bottom (`POST /priority-levels`). Beside it, **Where your spaces
sit** places each Area, Workspace and project with a button per level
(1 to 5 on the default ladder): spaces with no level first, in a
callout, then each level's spaces. Pressing a Workspace's or project's
own level again takes it off; an Area always keeps one. A project
sitting with its Area's level says so ("with its Area"). The phone will get
the same screen with a dropdown per space. An Area's level is its
`defaultPriorityLevelId`, also set in its **Area settings** with its name
and kind. Placing them is
`PUT /workspaces/:id/level` and `PUT /projects/:id` with
`priorityLevelId`; the level is kept on the person's own lookup (or a
personal project's item).

**Two-week sprint.** Tasks due in the next 14 days, plus overdue ones,
in the usual order (ARCHITECTURE.md, Sprint deadlines come before
importance). The sprint is a rolling 14 days from today, not a fixed
sprint, on Home, Areas and Projects outside a Workspace. It has several lists, switched with chips and previous and next
arrows: **Your tasks**, **All tasks**, then one per context: each
Workspace and Area on Home, each Project in a Workspace, each program in
a Project (by `programId`). Each list splits into this week and next
("Dec 17 to 23", "Dec 24 to 30"), with "See N more" past the first few.
A week with nothing due is left out, and one line ends the list:
"Nothing else due through Dec 30." (`sprintEndLine`).
At the top of Your tasks, the **Next** card holds the first task due
today; its button opens the task. Tasks can be marked done from the list.

**Calendar.** The same 14 days, a dot for a day with events and a ring
for a day with tasks due. Picking a day lists what's on it. Google
Calendar isn't connected yet, so it lists tasks due, and a **Connect
Google Calendar** slot, marked Coming soon, keeps the events' place.

**Budget.** A preview of the space's budget: what's left over so far,
income and expenses against what's budgeted, and the line most over its
budget. It links to the Budget page, scoped to the space. Only people who
can see the space's budget see it (PERMISSIONS.md).

**Projects** (on Home and a Workspace): a card for each, with how many of
its tasks are done, its next due date, how many are overdue, and how many
open questions it has. Each opens its dashboard. A Workspace's header has
**Add project** (COLLABORATION.md, Adding a Project to a Workspace).

**Programs** (on a Project): a compact table of program, tasks done (and
overdue) and open questions, most open questions first, the first eight
with "Show all N programs". A shared Project's header has **Add program**,
which adds a Programs row to its tracker.

**Open questions.** Questions to answer, from **What's Next** first, then
one group per Project, switched like the sprint's lists:
- a filing guess to confirm ("I filed X under Studio. Is that right?"),
  or a task with nowhere to go (AGENT-WORKERS.md, Filing checks);
- a task whose cost is marked unknown: give an estimate;
- an overdue task: reassign it, or move it to tomorrow;
- a task no one has changed in 21 days: keep it, or remove it;
- a tracker's open questions (TRACKER.md, `openQuestions`).

**Where they're answered (web).** The dashboard shows a preview under
the sprint: how many, how many from each source, the first three and
**Answer questions**, which opens the space's **Questions** view (beside
Tracker; on Home beside Dashboard). That view has the full list, one
source at a time, with **By program** to narrow a tracker's questions to
one row. A tracker question shows its row as a small label and each
question in the cell as its own bullet (`questionParts`, capitals as
typed); **Answer** opens a full-width box with Save answer and Cancel.
Under a tracker's questions: **See all N in the Tracker** and **Copy all
as one message** (`questionsMessage`).

**Views.** Every Workspace and Project has Dashboard · List · Kanban ·
Tracker (shared ones) · Questions · Budget · Documents · Manager, under
its name, kind badge and settings link (with its Workspace as a
breadcrumb). An Area has the same without Tracker and Questions. Home has
Dashboard · Questions · Budget · Manager · Documents. Chat joins them
when it's built. Budget shows the space's budget, or Coming soon while
budgets are in preview.

Answering updates the task or the tracker row straight from the view:
confirming or moving a filing, filing a task, giving an overdue task to
someone else or moving it to tomorrow, keeping a stale task (which counts
as touching it) or deleting it. A typed answer to a tracker question is
added to the row's client answer, as "<column>: <answer>", for the
manager to fold into the row.

**On the phone**, Home's tab is the dashboard as one scrolling screen, in
this order: manager prompt, spaces menu, calendar, sprint, open
questions, budget preview, project cards. The sprint and the open
questions swipe between their lists, with arrows and dots. Picking a
Workspace or Project opens its dashboard; picking an Area opens its
to-do list. The phone's manager prompt has no attach button yet.

Each phone dashboard starts with the wireframes' header: the date on
Home, or a tappable "PMI / Project" breadcrumb, then the name with its
kind badge (Workspace, Shared, Project). Under it is the view switch,
which scrolls sideways: Dashboard · List · Questions (Home: Dashboard ·
Questions). **List** opens To-dos on that space's list; a Project joins
the swipe lists while it's open. Kanban, Tracker and the rest join the
switch as their phone screens are built. The dashboard's open questions
are a preview: how many, a chip per source with its count, the first
two, and **Answer questions**, which opens the **Questions** view. That
view swipes between sources, shows three before "See all N", and lists a
tracker question's parts as bullets under its row's name. **Answer**
opens a four-line box with Save answer and Cancel. **Copy all as one
message** opens the phone's share sheet with `questionsMessage`.

## Sprint dashboards

A Workspace's dashboard and its Projects' follow the Workspace's fixed
sprint (SPRINTS.md), on the web. The phone keeps the cards above until
its boards are drawn; the rules are shared (task-rules
`sprint-dashboard.ts`, app-hooks `useSprintDashboard`). Wireframes:
"Dashboards to build", version 2.

The main column has This sprint, Tasks this sprint, Epics in this
sprint, Projects (Programs on a Project) and Desks. The side has Ask your
manager, Open questions, the calendar, the chat and the budget. Those
last cards, Projects, Programs and Desks work as described above.

**This sprint.** The sprint's dates and which of its 14 days today is. In
a planning week it says there's no sprint this week and when the next one
starts, and shows the next one. A Workspace's card has a row for each
Project: its goal, open and done, its open questions (in the open
questions' colors) and Planned or Not planned yet. A row opens that
Project, and the header links to the sprint calendar. A Project's card
shows the same for itself, who planned it and when ("Planned by Dana on
December 29. The team approved it."), and, until it's planned, **Plan
this sprint** for anyone who can edit tasks, which opens planning on its
List. Open and done are counted as the List counts them (`sprintTally`):
open tasks in the sprint, and tasks done in its days. A sprint's open
questions aren't open.

**Tasks this sprint.** Only tasks in the sprint, in two lists: **Your
tasks**, then **All tasks**. Your tasks starts with **Next**, the first
of them not waiting on anything, in My tasks' order on a Workspace and
the team's order on a Project. Up to five rows in all, then a link to
the List. Someone who can edit a task can mark it done here, with Undo.

**Mini-projects in this sprint.** The open epics with a task in the sprint, as
the List counts them (open there, or done in its days), each once, in the first group that fits: All tasks done,
Waiting, Closest to done (one epic, the furthest along of the rest), and
Moving. They show as Closest to done, Moving, Waiting, All tasks done.
Each row has done out of total with a bar, its Project, its owner, how
many of its tasks are in the sprint, and what's next or what it's
waiting on (`epicSummary`). One whose tasks are all done says to close
it on its page. Epics closed during the sprint are under a fold, and a
line says how many other open epics have nothing in the sprint. **See
all epics** opens a Project's List on its Epics side; on a Workspace,
which has no page for all its epics, it opens the card to list them.

**Calendar.** The sprint's 14 days, the next sprint's in a planning
week.

Home and Areas keep the rolling 14 days. Nothing about quarterly
planning shows yet.

## Budget page

**Budget** is in the sidebar, under Home and To-dos (`#budget`). Scope
chips choose what it covers: **Everything** (the Home total), or one
Workspace, Project or Area. Under them:
- totals for income, expenses and left over, each against what's
  budgeted;
- **Where it comes from**, for Everything and a Workspace: each space
  under it with its income, expenses and left over so far;
- **Income** and **Expenses** tables: each line's category, where it is,
  budgeted, actual, and what's left (still to come, for income).
  Anything over budget shows in the error color.

**Add a line** adds a line to the scoped space (on Everything, to a
space the person picks). The phone's **Budget** tab has the same chips,
totals and lines, each line as a bar against its budget; it leaves out
Where it comes from. Budgets are one running
total for now, with no monthly reset.

## Budgets

A budget is income and expense lines: a category, a budgeted amount, an
actual amount once there is one, and notes. A program's lines sit in its
space with the row's id as `programId`. Tasks carry an estimated and an
actual cost, and on a project with a tracker, the program they're part of
(`programId`). A task's costs count as an expense. When its cost
isn't known yet, the estimate can be marked **Unknown** (`costUnknown`):
the task is asked about in Open questions, and listed under **Questions
to be answered** on the Budget page (as a placed row with `costUnknown`
and no amounts), until someone gives an estimate, which clears it. The AI
manager can add a task with `estimated_cost` or `cost_unknown`; either
needs budget edit on that space.

## Adding up

Each dashboard's total is its own lines plus the parts under it:
- **Program:** its tasks' costs.
- **Project:** its programs, and its tasks in no program.
- **Workspace:** its tracker's programs (lines only), and its Projects.
- **Area:** the projects filed under it (personal ones, and shared ones
  in no Workspace that you filed there), and its tasks in none of those.
  A Workspace's Projects are never in an Area's budget (AREAS.md, Filing).

A project filed under two Areas counts in both Areas.

## Home's total

Everything (and Home's dashboard) adds up every space whose budget the
person can see: their Areas and their personal projects in no Area, each
Workspace and each shared Project outside one where their role can see
the budget (PERMISSIONS.md). Each counts once: a project filed under two
Areas is counted once here, and a Workspace's Projects only inside it.

Deleting a program's row deletes its lines and leaves its tasks in the
project, in no program. Replacing a tracker (an import) does the same for
every old program.

## API

`GET /homes/me/budget` gives Home's total, with a part for each space in
it. Under `/areas/:id/budget`, `/projects/:id/budget` and
`/workspaces/:id/budget`:
- `GET /`: the dashboard's `Budget` (`lines`, `parts`, `total`);
  `?program=<rowId>` gives one program's. Roles that can see the budget.
- `GET /lines`: every line, programs' included.
- `POST /lines`, `PUT /lines/:lineId`, `DELETE /lines/:lineId`: roles
  that can edit the budget.

Lines are `BUDGET_LINE#<lineId>` items in the space's partition
(`BUDGET_LINE#<kind>:<id>#<lineId>` in a personal one), moved and
deleted with the space. Agents acting for someone can't reach budgets
(AGENT-WORKERS.md).

Not built yet: billable time counting toward a task's actual cost, and
budgets in the Manager's tools.
