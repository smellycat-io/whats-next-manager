# List

How a Workspace Project's List works once it's organized by sprint.
The Workspace's own List, which mixes Projects, keeps today's groupings and
order, and gets Done this sprint in place of Done today.
Designed 2026-12-31. **Phase 1 is built** (`SPRINT-PHASES.md`): every
Workspace Project task has a place, status and place keep each other
right wherever a status or deadline changes, sprints roll over as tasks
are read on the person's own day, and the Sprints view and This sprint
card count a sprint's tasks by place. The rules are task-rules
`places.ts`; the data is in `DATA-MODEL.md` (Places). **Phase 2 is built**
too, on web and phone: the List by sprint (When the quarter has no plan),
open questions with Undo, the team's order within a section or Kanban
column, the people switch, Kanban's sprint board with its Unsorted column,
each Project's sprint goal, and the done sections in place of Done today.
Its rules are task-rules `sprint-list.ts`. **Phase 3 is built** too, on
web and phone: dragging a task to any section or spot, Move (on each web
row, and on the phone's task screen), the deadline pop-up, one Undo for
place, status, order and deadline, bringing a task into a planned sprint
and telling the team, and the My tasks order. Its rules are task-rules
`moves.ts`. **Phase 4, sprint planning, is built** (`SPRINT-PLANNING.md`).
**Phase 5, epics on the List, is built**: the Tasks or Epics switch, the
Epics side and Group by Epic (task-rules `epic-list.ts`). On the phone the
Epics side has the sort and "Not in a mini-project", with no Group by. Quarterly
goals on epics, the Kanban Epics boards and quarterly planning aren't built
yet: what those parts do today is in `ARCHITECTURE.md`
(To-Dos view switcher, Reordering by hand, Done and Undo), `SPRINTS.md`
and `EPICS.md`.

Elise has decided everything in this file (2026-12-31). If something isn't
covered, or doesn't fit the code, ask her and don't guess.

## Wireframes

Design sheet, a one-page summary of this file: <https://claude.ai/artifact/Nz4Suwr4uSP1uHSJLzTL4o>.
Sprint planning canvas: <https://claude.ai/artifact/5ELDaPXyK2cvXSwVvQeu8Y>.
List and Kanban canvas: <https://claude.ai/artifact/5XbbhZ11vAYLjGK4XWerSp>.
Boards: "List, Tasks by sprint", "List, Dana's turn in
standup", "List, moving a task past its deadline", "List, the day a new
sprint starts", "List, a quarter with no plan", "My tasks, across projects" and "List, Epics", with phone versions of Tasks, the
deadline pop-up and Epics.

They show layout and wording. The people, tasks and dates in them are
made up and never go into the app. Use the app's own components and
styles, not the wireframe's code. Where a wireframe and this file
disagree, this file wins. The Kanban Epics boards on
the canvas are proposals and aren't part of this.

The wireframes leave out some things the List already has. Keep them:
**Show**, and Group by Project and Desk where the page offers them.

## The page, top to bottom

On screen these words are plain (ARCHITECTURE.md, Words on screen): an epic is a mini-project, a sprint's backlog is If we can get to it, the quarter's backlog is Sometime this quarter, and Kanban is the WorkBoard.

1. **Tasks or Mini-projects**: a toggle for the whole List, each side
   with its count. It replaces the Epics section above the List.
2. **Search, Show, Group by, Add**: Group by gains Sprint (the
   default) and Mini-project. A search opens the sections that have a match.
   Sort by is hidden while grouped by Sprint, because the order is the
   team's.
3. **People switch**: Everyone, then each person. See People
   switch.
4. **This sprint**: dates, sprint goal, and how many tasks are
   open and done. Always first.
5. **If we can get to it** (the sprint's backlog): inside every sprint, under its tasks.
   See Where a task is.
6. **Open questions**: inside a sprint, for tasks softly assigned
   to it. At the top until the sprint is planned, then at the bottom. See
   Open questions in a sprint.
7. **Q1 sprints**: the quarter's coming sprints. The quarter
   collapses, and so does each sprint. The heading is the quarter's short
   name and "sprints". The next sprint starts open, the others
   start closed, and the quarter's planning week is marked after the last
   sprint.
8. **Sometime this quarter** (the quarter's backlog): inside the quarter,
   under its sprints. Tasks planned for the quarter with no sprint yet.
   Another quarter's is "Sometime in Q2".
9. **Backlog**: open tasks in no quarter and no sprint. It
   collapses.
10. **Done this sprint**: replaces the Done today tab. Newest
   first, with the Lead and the day. The latest five, then Show
   all, and the same section on the Epics side.

**A quarter shows only once it has been planned**: on a Project's List, once
that Project's own quarterly planning is finished. The planning flow that
marks a quarter as planned is being designed separately.

### When the quarter has no plan

Quarterly planning can happen late, and people keep working in the meantime.
PMI's Q1 2027 has no plan yet. Until a quarter has one, the List shows:

1. This sprint, with its backlog and open questions.
2. **Next sprint**, the same way. It has no quarter heading.
3. The Backlog. There's no quarter backlog.
4. Done this sprint.

Everything else works as usual: moving tasks, deadlines and sprint planning.
A task due after the next sprint stays in the Backlog with its deadline
showing, and goes into its sprint when that sprint shows. When the quarter is
planned, its other sprints and its backlog appear, and tasks with a deadline
go into theirs.

Each task row is the List's normal row, plus its epic as a
label that opens the epic, and its status in This sprint. P1 to P10 stay.

## Where a task is

An open task is in exactly one place:

| Place | Meaning |
| --- | --- |
| A sprint | The team has said when |
| A sprint's open questions | Softly assigned. The team hasn't confirmed it |
| A sprint's backlog | Waiting for that sprint's planning, or for room in it |
| A quarter's backlog | The team wants it done this quarter, with no sprint yet |
| The Backlog | Neither |

Quarterly planning moves tasks from the Backlog to a quarter's backlog.
Sprint planning moves them into a sprint. Tasks can move back the same way.

**Once a sprint is planned, people bring tasks in for themselves.**
Someone who finishes early can pull a task into the sprint to do
it, and the team hears about it. There's no count of how much room is left.
In detail:

- A task with no Lead becomes theirs. The Undo takes the Lead off again.
- Someone else's task goes into the sprint's open questions instead.
- The same rule holds however it's brought in: dragging, Move, or a status
  change on Kanban. Before the sprint is planned, anyone who can edit tasks
  can move any task in.

This replaces the rule in `SPRINTS.md`, What's in a sprint, where a task
is in a sprint by its status or its deadline. `inSprint` (task-rules
`dashboard.ts`) also feeds the Sprints view and the This sprint card, on
web and phone. All of them change together, so they never disagree about
what's in the sprint.

**When a sprint ends**, its unfinished tasks go into the next
sprint's backlog, and sprint planning picks from it. They don't go
straight into the new sprint. One with a deadline inside the new sprint goes
into its open questions instead. Each says "Rolled over from
<dates>" until it's picked or moved. This covers the tasks in the sprint
and the ones still in its backlog. Sprint planning itself is in `SPRINT-PLANNING.md`.

Work this out when the tasks are read, in one rule in task-rules,
with no scheduled job. An open task whose sprint has ended counts as being in
the current sprint's backlog, or its open questions. Its status reads as
Backlog from then on, even if it was In Progress, everywhere a status is used.

**The day is the person's own**, never the server's. In Salt Lake City the
UTC day changes at 5 pm (6 pm in summer), which would end a sprint that
evening. The web and phone apps send their local day with what they read and
save, as `GET /tasks/mine?today=` does, and the manager uses the day of the
person asking. The API uses the UTC day only for a caller that can't send
one, such as the Claude connector.

## Open questions in a sprint

A task the sprint may need, that the team hasn't agreed to yet.
It's softly assigned to the sprint until the team confirms it.

What goes in:

- A task whose deadline is set or changed to fall in a sprint that's
  **already planned**. In a sprint that isn't planned yet, it goes straight
  into the sprint.
- A task rolled over from the last sprint with a deadline in this one.

How it looks: a collapsible section in a light blue purple, at the
**top** of the sprint until planning is complete, then at the **bottom**.
The wireframe uses `#e6e8fb`, border `#b4b9ec`, text `#343a80`, button
`#434a9c`. Add them as tokens beside the app's others.

In detail:

- Each task says why it's there ("Due January 8. The deadline came after
  planning.") and has **Add to the sprint** and **If we can get to it**. Anyone
  who can edit tasks can answer. Both have Undo.
  Undo puts back where it rolled over from too, so it says the same reason
  again.
- Its status is Backlog until it's added, then To Do.
- The section is hidden when it's empty. It isn't a place to drop or Move a
  task to: dropping on it puts the task in the sprint.
- A person bringing in their own task, or one with no Lead, doesn't raise a
  question. Someone else's task does.
- It isn't counted as open in the sprint, or in the This sprint card.

## Who plans what

- **Owners set the overall quarterly goals** for the Workspace.
  They don't work with individual tasks there. Quarterly planning is being
  designed separately.
- **Each Project's team organizes epics and tasks** toward those goals, into
  sprints.
- **Finishing quarterly planning**: Owners finish the Workspace's.
  Owners and Managers finish a Project's. Everyone in the Workspace hears
  about either one.
- Teams that belong to desks and Projects come later. They're on the
  roadmap, not part of this.
- **A Project's epics are its goals for the quarter**. It has no
  quarterly goals of its own. Its Owners and Managers pick or create epics
  that support the Workspace's goals, in the Project's quarterly planning.
- **A Project's quarterly planning opens only once the Workspace's is
  finished**.
- **Each sprint has its own sprint goal**. Teams plan their own
  sprints, so the goal belongs to one Project and one sprint. This replaces
  the one goal per Workspace sprint in `SPRINTS.md`. Whoever can
  finish planning can set it, and the Workspace's Sprints view and This
  sprint card list each Project's goal. Goals already saved for a
  Workspace sprint stay as they are and stay readable. Project goals start
  empty. The Sprints view stops offering to set a Workspace goal. A
  Project's goal is set on its List, and in sprint planning once that's built.
- **Each Project's team plans its own sprints**, one Project at a
  time, based on those quarterly goals.
- So whether a sprint is planned belongs to **one Project and one sprint**.
  MAF's January 11 to 24 can be planned while another Project's isn't. Its
  open questions, its backlog and what rolls over are the Project's too.
- The sprint dates stay the Workspace's. Every Project shares them.
- "The team" is the people on that Project. They're who hears about its
  sprint.

## The dashboard's own open questions

A sprint's open questions are separate from the dashboard's Open questions (`HOME.md`, `BUDGETS.md`)
and a tracker's. Don't reuse their code or data for it.

## What's done

**Done this sprint** goes by `completedAt` falling inside the sprint's
dates, whatever sprint the task was in. It uses the device's day, as Done
today does.

## Order

**One order, shared by the team**. Everyone sees the order
people will take their tasks in, so they can coordinate. There's no
personal order on a Workspace Project's List.

- Each sprint, each sprint's backlog, each quarter's backlog and the
  Backlog has its own order.
- The order is saved for **each Project**, so each Project has one per
  place. Moving a task past another Project's task never changes either
  Project's order (see My tasks).
- A task with no place in the order yet goes at the bottom, oldest first,
  as in epics (`inSharedOrder`).
- Moving a task while the view is narrowed (one person, a search) places it next to the task it was dropped by. Every other task
  keeps its order, the hidden ones included.
- Save a reorder only if nobody changed that order since it was read, and
  try again otherwise, as epics do.

Each person's own order (`TASK_ORDER#<list key>`) stops applying to these
Lists. It stays for the lists that aren't a Workspace's, and for My tasks.

A move is saved over the order as it's stored when it arrives (`POST
/projects/:id/tasks/:taskId/move`, with the spot it was dropped at), so
two people moving tasks at once keep both moves. Dragging a card to
another Kanban column still changes its status.

## My tasks

My tasks mixes Projects, so each person has their own order there, with one
rule:

- Moving a task past a task from **another Project** changes only that
  person's list. A1 above B2 changes neither Project.
- Moving a task past a task from **the same Project** changes that
  Project's List for the whole team. A2 above A1 in My tasks puts A2 above
  A1 on Project A's List.

In detail:

- It works the other way too: when the team reorders a Project's List, that
  Project's tasks swap in everyone's My tasks. So the two never disagree.
  Save which Project each spot belongs to, and fill the spots in the
  Project's order. Built from the person's own order of task ids: a spot
  is the Project and place of the task in it now, so a sprint that rolls
  over takes its spots along, and a backlog task's spot is apart from a
  sprint task's.
- On the Project's List, the task goes next to the last one it passed.
  Other people's tasks keep their order.
- It only applies to two tasks in the same place (both in this sprint, for
  example). Dragging in My tasks never changes a task's sprint.
- Someone who can't edit a Project's tasks can still order My tasks, but
  can't swap two tasks from that Project.

The phone has no My tasks today (`COLLABORATION.md`). Building it isn't part
of this.

## Kanban

- It shows **this sprint only**, with the sprint's backlog and open
  questions as sections at the bottom. They're the List's own sections, not
  second copies.
- It has the people switch too.
- The Backlog column goes away, since the sprint's backlog is at the bottom.
  Dragging a card between a column and the sprint's backlog works.
- **Unsorted stays a column**, and shows all of the Project's open Unsorted
  tasks, wherever they are. Otherwise nobody would see them here. One shown
  in the column isn't repeated in the sprint's backlog below. Reordering it
  changes the order of the place it's in.
- **Done shows what was done this sprint.** Archive holds everything finished
  before this sprint, so nothing falls between the two.
- **The Workspace's own Kanban**, which mixes Projects, keeps today's board,
  Backlog column included.

## People switch

- **Everyone**, then each person on the Project, one tap each.
  In standup the team goes to one person, then the next, then back to
  Everyone.
- One person's view keeps the team's order. Reordering there
  changes the order for everyone.
- It goes by the task's Lead, as the Sprints view's filter does.
  "No one yet" shows tasks without a Lead. The counts and Done this sprint
  follow the person.

## Moving a task

**Tasks drag to change their order or their place**, and the
task is saved as soon as it's dropped.

A task's status follows its place: **To Do** when it moves into
a sprint, **Backlog** when it moves into any backlog.

| Dropped | Its place | Its status | Its order |
| --- | --- | --- | --- |
| In the same section | Same | Same | That spot |
| In this sprint, once it's planned, someone else's task | Its open questions | Backlog | Last |
| In this sprint, any other task | This sprint | To Do, or stays In Progress | That spot, or last |
| In a later sprint | That sprint | To Do | That spot, or last |
| In a sprint's backlog | That sprint's backlog | Backlog | That spot, or last |
| In a quarter's backlog | That quarter | Backlog | That spot, or last |
| In the Backlog | None | Backlog | That spot, or last |

For a status changed somewhere else (Kanban, the task panel, the
manager, the connector): In Progress puts the task in this sprint. To Do
puts it in this sprint unless it's already in a later one. Backlog moves it
to its sprint's backlog.

- Nothing else changes: epic and priority stay, and so does the Lead, apart
  from a task with no Lead brought into a planned sprint. The deadline changes
  only through the pop-up (see Deadlines).
- Anyone with the Tasks section's edit can move tasks (`PERMISSIONS.md`).
  Finance and Viewers can't.
- Use the one drag hook each app has (`useDragReorder`).

In detail:

- Dropping on a closed section works, and puts the task last.
- A line shows where it will land, and an outline shows the section.
- **Move** on each row does the same without dragging: up, down, any
  sprint or backlog showing. It's how keyboard users reorder.
- Changing a task's place shows an Undo that puts back its place, status,
  order and deadline. Use the one `UndoMessage`.
- Only Group by Sprint drags.

## What tells the team

A deadline changed after a move (the people involved), a task brought into a
planned sprint (the team), and planning finished (the team). How they hear is
being designed in the notifications design. Until then, a move uses the
notifications the app has: a push to the task's Lead and Involved people for
a new deadline from the pop-up, with a line in the task's log, and a push to
everyone on the Project for a task brought into a planned sprint. Never to
the person who moved it.

## Deadlines

- **A deadline puts a task in the sprint it falls in**: the
  sprint itself, or its open questions if it's already planned. Changing
  the deadline moves the task to the new date's sprint. An overdue task goes in this
  sprint, and a deadline in a quarter that isn't planned leaves the task in
  the Backlog (see When the quarter has no plan).
- **A task in progress stays in this sprint**, still In Progress, when its
  deadline changes to a later sprint. Someone is working on it now. Only the
  deadline changes.
- A new deadline inside the sprint the task is already in doesn't move it,
  or raise an open question.
- **Anyone who can edit the task can still move it**. If that
  takes it past its deadline, a pop-up asks whether to change the deadline
  too.
- **Changing the deadline tells the people involved**. How they
  hear is being designed in the notifications design. Until that exists, use the notifications the Lead and Involved people already get.

The pop-up:

- It shows when the new place has no sprint, or its sprint starts after the
  deadline. Moving a task earlier, or within its deadline's sprint, never
  asks.
- The place the person picked wins, whatever date they give, so the pop-up
  never raises an open question.
- It offers a new deadline (filled in with the last day of the chosen
  sprint), keeping the old one, or not moving the task. With no sprint, it
  also offers taking the deadline off. It names who will hear about it.
- Nothing is saved until the person answers. The place and the deadline are
  saved together, with one Undo.
- Keeping the old deadline leaves the task where the person put it. The
  deadline must not pull it back. The row says when it's due.

## The Epics side

**Epics support quarterly goals**. They're created or assigned for
a goal. A quarter can have more than one goal, and an epic can support more
than one. An epic doesn't need a goal, but one that's planned into a quarter
that has goals gets a flag when it has none. The flag is amber,
since red is only for real dates. An epic needs to save which goals it supports. That design is in the
quarterly planning chat, so `EPICS.md` changes with it, and not here.

In detail:

- Each epic's row: name, Next or Waiting on line, "2 of 6 done" with a
  bar, and the owner. It opens to show its tasks. This is `EpicRow` with
  more on it, not a second component.
- Sort by: our order, waiting first, closest to done.
- "Not in a mini-project" last, with a count and a link to those tasks.

Dragging epics into order stays as it is in `EPICS.md`.

## Data

New. The names are suggestions.

- **Task**: one `place`, so a task can't be in two at once: a sprint, its
  open questions or its backlog (with the sprint's first day), a quarter's backlog (with
  the quarter's first day), or the Backlog. Days keep their meaning if
  sprints are ever renumbered. Built as `sprint:`, `questions:`,
  `sprint-backlog:` and `quarter:` with the first day, or `backlog`.
- **Task**: where it rolled over from, if it was. Built without a field of
  its own: it's the stored place's sprint, once that sprint has ended, and
  the API serves it as `rolledOverFrom`.
- A person's own placement has to be told apart from a deadline's, so that
  a kept deadline doesn't move the task back. Built by placing a task only
  when its deadline changes: a deadline due in a sprint that doesn't show
  yet is stored in that sprint and reads as the Backlog until it shows.
- **Workspace**, and each **Project**: which quarters have been planned. The
  List reads the Project's.
- **Project and sprint**: its sprint goal, whether that Project has
  planned that sprint, who finished it and when. Sprint planning marks it
  (`SPRINT-PLANNING.md`).
- A quarter counts as not planned until someone finishes planning it. Don't
  mark any as planned by hand.
- **Order**: one item per Project and place, holding `taskIds`, in the
  style of `EPIC_ORDER#<place>`. My tasks keeps its own per person.
  Built as `PLACE_ORDER#<place>` (`GET /projects/:id/place-orders`),
  changed by moves (`POST /projects/:id/tasks/:taskId/move`).
- The API checks that the date is a real sprint start (`isSprintStart`) or
  quarter start for that Workspace.
- The rules for a task's place, status and order go in task-rules with
  tests, and web, phone, API, manager and Claude connector all use them.
- A new GSI, or any change to existing keys: stop and ask first.

### Existing tasks

Go through each Workspace Project's open tasks with the first rule that fits:

1. **In Progress**: this sprint, whatever its deadline. It stays In Progress.
2. **Has a deadline**: the deadline's sprint, as To Do. An overdue one goes
   in this sprint. One due after the next sprint goes to the Backlog, with
   status Backlog, as in When the quarter has no plan.
3. **To Do with no deadline**: this sprint.
4. **Everything else**: the Backlog. An Unsorted task stays Unsorted.

Each task kept its deadline, Lead, epic and priority. People will fix
what's off when they plan. **This has run** on stage and prod, on
2026-12-31, and its one-time code is deleted. Tasks made since get a place
as they're saved.

## Places with no fixed sprint

Areas, Home and Projects outside
a Workspace keep today's List, with what was done in the last 14 days at the
bottom in place of the Done today tab.

My tasks, and the phone's All and My lists, show the last 14 days too,
because they mix Workspace and personal tasks.

## Build order

See `SPRINT-PHASES.md`. This file covers phases 1, 2, 3 and 5.

When a branch merges, update this file and `SPRINTS.md`, `EPICS.md`,
`DATA-MODEL.md` and `ARCHITECTURE.md` to say what's built.
