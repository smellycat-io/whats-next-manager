# Sprint work, in phases

The order for building the List by sprint, sprint planning and quarterly
planning. Written 2026-12-31. One branch and one PR for each phase, every one
on web and phone. Start a phase only when Elise says so, and when the one
before it is merged to `stage`.

| Phase | Branch | What people get | Design |
| --- | --- | --- | --- |
| 1 | `feature/task-sprints` | Tasks belong to a sprint or a backlog | `LIST.md` |
| 2 | `feature/list-by-sprint` | The List shows sprints, backlogs and what's done this sprint | `LIST.md` |
| 3 | `feature/list-drag-and-move` | Moving tasks between sprints | `LIST.md` |
| 4 | `feature/sprint-planning` | A team plans its sprint | `SPRINT-PLANNING.md` |
| 5 | `feature/list-tasks-and-epics-toggle` | Epics on the List | `LIST.md` |
| 6 | Not named yet | Quarterly planning | Not ready |

**Phases 1 to 5 are on production** (January 1, 2027), and so is turning a
task into an epic. So are the sprint board and planning fixes (#295) and
the web Workspace and Project dashboards (#297). Quarterly planning (phase 6)
is not ready; it starts when Elise says so.

## Rules for every phase

- The app keeps working for people using it between phases. After phase 1 the
  List looks as it does today, and no task disappears from it. Nothing shows
  that doesn't work yet.
- Everything in the design docs is decided. If something isn't covered, ask
  Elise, with all of a phase's questions together.
- The rules live in `packages/task-rules` with tests. Web, phone, the API,
  the manager and the Claude connector all use them.
- Stop and ask before a new index, a change to existing keys, or moving
  people's data. Phase 1's move of existing tasks is already approved.
- No names, tasks or dates from the wireframes go into the app.

## Phase 1: where a task is

Build:

- A task's place: a sprint, its open questions, its backlog, a quarter's
  backlog, or the Backlog (`LIST.md`, Where a task is and Data).
- The shared order for each Project and place.
- For each Project and sprint: the sprint goal, and whether it's planned.
- Status and place keeping each other right, wherever a status changes.
- A deadline putting a task in its sprint, or in its open questions if that
  sprint is planned.
- Unfinished tasks rolling over when a sprint ends.
- The new "in a sprint" rule in place of `inSprint`, on the Sprints view and
  the This sprint card, web and phone.
- Existing tasks moved to their place, by temporary code in one file.

Leave out: the new List layout, and dragging between sprints.

Move the existing tasks without waiting for Elise. Report how many landed in
each place, for each Project, afterward.

Done when:

- The Sprints view and the This sprint card show the same tasks on web and
  phone.
- Tests cover a task rolling over, a deadline in a planned and an unplanned
  sprint, and each status change.
- The migration code is deleted once the data has moved.

## Phase 2: the List by sprint

Build:

- The List for a quarter with no plan, which is what PMI has now (`LIST.md`,
  When the quarter has no plan).
- The sections in order, collapsing: This sprint with its backlog and open
  questions, the quarter's sprints, the quarter's backlog, the Backlog, and
  Done this sprint.
- The people switch.
- Each Project's sprint goal, shown and set.
- Kanban showing this sprint only, with its backlog and open questions at the
  bottom.
- The Done today tab removed. Areas, Home and Projects outside a Workspace
  show the last 14 days at the bottom of the List.

Open questions show here, and their two buttons work. Moving a task anywhere
else comes in phase 3.

Done when:

- A Project's List, its Kanban and the Sprints view agree on what's in the
  sprint.
- The Done today code that nothing uses is deleted.

## Phase 3: moving tasks

Build:

- Dragging to change a task's order or place, and the Move menu.
- Undo for place, status, order and deadline together.
- The deadline pop-up.
- Bringing a task into a planned sprint, and telling the team. It starts to
  matter in phase 4, when sprints can be planned.
- The My tasks order.

Done when:

- Everything dragging does also works with Move and a keyboard.
- Two people reordering at once don't lose each other's change.
- In My tasks, moving A1 past B2 changes neither Project's List, and moving
  A2 past A1 changes Project A's.

## Phase 4: sprint planning

Build: everything in `SPRINT-PLANNING.md`.

Done when:

- A team can go from "Plan this sprint" to "The sprint is planned" on web and
  on the phone.
- Open questions move to the bottom once it's planned.
- Planning the next sprint early works, and what's unfinished when the
  current one ends goes into the next one's open questions.

With phases 1 to 4, a team can plan and run a real sprint in the app.

## Phase 5: epics on the List

Build: the Tasks and Epics toggle, the Epics side and Group by Epic
(`LIST.md`, The Epics side).

Leave out: quarterly goals on epics, and the Kanban Epics boards.

## Phase 6: quarterly planning

Don't start. The rules are in `QUARTERLY-PLANNING.md` and the wireframes are
being drawn. Owners will start it with a button, late if they need to, and
nobody's work stops while it's open. It
gets split into its own phases when they're approved: the year's calendar
with the December break, the Workspace's goals, closing a quarter, and
planning one.

Also in phase 6: when the List shows next quarter, its section is named
"Sometime in Q2", but Undo after a move there says Moved to "Sometime this
quarter". Undo should name the quarter the way its section does. Today only
one quarter can have a backlog, so the two always match.

## Not part of this

- How people hear about changes (the notifications design).
  Until it exists, use the notifications the app already has.
- Teams on desks and Projects.
- Capacity.
