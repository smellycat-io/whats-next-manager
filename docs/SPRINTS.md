# Sprints

A Workspace runs on one sprint calendar for all its Projects (decided
2026-12-30, wireframes "MVP for Brian": SprintCalendar and Quarter).
Areas, Home, Projects outside a Workspace and personal views keep the
rolling 14 days (`BUDGETS.md`, Two-week sprint).

## The calendar

- **Sprints** are fixed two-week blocks, Monday to Sunday.
- **A quarter** is six sprints, then one **planning week**: 13 weeks,
  91 days. Quarters repeat from the anchor, and are named Q1 to Q4
  counting from the anchor's quarter, with the year the quarter ends in
  ("Q1 2027").
- **The anchor** is the Monday the first sprint starts, stored on the
  Workspace (`sprintAnchor` on its `METADATA` item). A Workspace without
  one uses the shared default, Monday December 28, 2026
  (`DEFAULT_SPRINT_ANCHOR`). PMI's is December 28, 2026, so its sprints
  run Dec 28 to Jan 10, Jan 11 to 24 and so on, and Q1 ends with the
  planning week March 22 to 28.
- **The planning day** of a sprint is its first day.
- The date rules are in task-rules `sprints.ts`: `sprintPeriodOn` (which
  sprint, or planning week, a day is in), `quarterOf` / `quarterAt`,
  `currentSprint` (during a planning week, the next quarter's first
  sprint), `isSprintStart`, `daysOfSprint`. Dates are calendar days, so
  time zones and clock changes never move a sprint.

## What's in a sprint

The open tasks whose place is the sprint itself (`LIST.md`, Where a task
is), not its open questions or its backlog (`inSprint`, task-rules
`places.ts`, where the rules for a task's place live). Status follows the
place: In Progress puts a task in this sprint, To Do in this sprint
unless it's in a later one, Backlog in its sprint's backlog, and a
deadline puts it in the sprint it falls in. When a sprint ends, its
unfinished tasks read as the next sprint's backlog, as Backlog, on the
person's own day. Priority (P1 to P10) doesn't decide it. On the
calendar (`sprintPlan`) overdue tasks come first, then each day's, then
**Any day this sprint**: those with no deadline, or one after the sprint
(an In Progress task keeps its place when its deadline moves later).

## Sprint goals

Each Workspace Project has its own goal for each sprint, a line of text
(at most 200 characters), and whether its team has planned it (`LIST.md`,
Who plans what). Whoever can edit the Project's tasks sets it, on the
Project's List, in the sprint's heading; everyone on the Project sees it.
A sprint without one says **Not picked yet**. Goals aren't linked to
epics yet. Stored in the Project's partition, `PROJECT#<id>` /
`SPRINT#<start date>`: `GET /projects/:id/sprints?from=&to=` and
`PUT /projects/:id/sprints/:startDate` `{ goal }`, only on a real sprint
start. A blank goal clears it, and the item goes unless the sprint is
planned. Nothing marks a sprint planned until sprint planning is built
(`SPRINT-PLANNING.md`).

Goals saved for a whole Workspace sprint, before goals moved to each
Project, stay readable (`WORKSPACE#<id>` / `SPRINT#<start date>`,
`GET /workspaces/:id/sprints?from=&to=`) and show above the Projects'
goals. They can't be set any more.

## Screens (web and phone)

- **Sprints**, a view of a Workspace's page (web) or dashboard (phone),
  with two tabs:
  - **This sprint**: its quarter, number, dates and each Project's goal; a Lead filter
    (Everyone, or one person who leads tasks in it); then Overdue, each of
    its 14 days with what's due, today marked, and Any day this sprint.
  - **This quarter**: the six sprints and the planning week, each with
    its dates, planning day and each Project's goal or "Not picked yet";
    the one today is in is marked Now.
- **The Workspace and Project dashboards** follow the fixed sprint in
  place of the rolling two-week one: This sprint, Tasks this sprint and
  Mini-projects in this sprint (BUDGETS.md, Sprint dashboards). The Workspace's
  This sprint card opens the Sprints view.
- One `SprintHeader` (name, dates, goals) and one `SprintRow` (a quarter's
  sprint or planning week) per app, with `ProjectGoals` listing each
  Project's goal and `SprintGoalLine` showing one goal, and setting it on
  a Project's List.

## What a sprint is

Once per page, beside the main sprint heading (This sprint on the List
and the dashboards, the Sprints view's header, Plan the sprint), an info
icon says: "A sprint is two weeks of work your team picks together. This
one is December 28 to January 10.", with that sprint's own dates. On the
web it opens by pointing at it or tabbing to it (Escape hides it); on the
phone, by tapping it. One `SprintInfo` per app; the words are
`sprintExplained` in task-rules `words.ts`.

## Not built yet

Stand Up, the personal sprint overlay, capacity, "what's
holding the Workspace back", quarterly goals, changing the anchor in the
app, and the rolling 14-day window in list ordering (it still decides when
a deadline outranks priority, `ARCHITECTURE.md`).
