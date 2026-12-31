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

Open tasks in **To Do** or **In Progress**, and open tasks with a deadline
inside the sprint or already past (`inSprint`, task-rules `dashboard.ts`,
next to the rolling sprint's rules). Priority (P1 to P10) doesn't decide
it. On the calendar (`sprintPlan`) overdue tasks come first, then each
day's, then **Any day this sprint**: those with no deadline, or one after
the sprint (they're in it by status).

## Sprint goals

Each sprint can have one goal, a line of text (at most 200 characters).
Owners and Managers set it (the `sprints` section's edit, PERMISSIONS.md);
everyone on the Workspace sees it. A sprint without one says **Not picked
yet**. Goals aren't linked to epics yet.

Stored one item per Workspace and sprint: `WORKSPACE#<id>` /
`SPRINT#<start date>`, with goal, updatedBy, updatedAt. A blank goal
deletes the item. `GET /workspaces/:id/sprints?from=&to=` lists the goals
of sprints starting in that range; `PUT /workspaces/:id/sprints/:startDate`
`{ goal }` sets one, and only on a real sprint start.

## Screens (web and phone)

- **Sprints**, a view of a Workspace's page (web) or dashboard (phone),
  with two tabs:
  - **This sprint**: its quarter, number, dates and goal; a Lead filter
    (Everyone, or one person who leads tasks in it); then Overdue, each of
    its 14 days with what's due, today marked, and Any day this sprint.
  - **This quarter**: the six sprints and the planning week, each with
    its dates, planning day and goal or "Not picked yet"; the one today is
    in is marked Now. Owners and Managers set goals here too.
- **The Workspace dashboard's This sprint card** replaces the rolling
  two-week sprint there: the current sprint's dates, goal and how many
  tasks are in it, opening the Sprints view.
- One `SprintHeader` (name, dates, goal) and one `SprintRow` (a quarter's
  sprint or planning week) per app, with `SprintGoalLine` for showing and
  setting a goal.

## Not built yet

Stand Up, the personal sprint overlay, capacity, a planning flow, "what's
holding the Workspace back", quarterly goals, changing the anchor in the
app, and the rolling 14-day window in list ordering (it still decides when
a deadline outranks priority, `ARCHITECTURE.md`).
