# Epics

On screen an epic is a **mini-project** (ARCHITECTURE.md, Words on screen); the code, data and API keep the name epic. Labels below are quoted as people see them.

An epic is one result that takes several tasks, often more than one
sprint: "Form the MAF trust" (find trustees, finalize the trust
documents, pay the fees, file the form), "Insure the MAF collection",
"Launch the MAF website". Decided 2026-12-31, wireframes "MVP for Brian":
Epic, ProjectEpics and EpicDesk.

The hierarchy is desk > project > epic > task > subtask. An epic belongs
to a Workspace. It lives in one of its Projects (preferred) or in none,
and may also sit under a desk, the Workspace's or its Project's.

## Data

- **Epic**: `EPIC#<id>` in the Workspace's partition, with name,
  description (the result we want, up to 20,000 characters, line breaks
  kept), ownerUserId (anyone on the Workspace), projectId, deskId, status
  (Open or Closed), closedAt, and `taskIds`: its tasks' shared order. One
  turned from a task has `fromTaskId` and what it needs to go back (see
  From a task).
- **A place's epic order**: `EPIC_ORDER#<place>` in the same partition,
  with `epicIds`. A place is `project:<id>`, `desk:<id>` or `workspace`
  (the epics with no project).
- **A task** in one carries `epicId`. Only a Workspace Project's tasks
  can, and only an open epic of that Workspace, in the task's Project or
  in none. Subtasks follow their task and hold none.
- No index: a Workspace's epics are one query on its partition, and its
  tasks in an epic are read from its Projects' partitions.

## Rules (task-rules `epics.ts`)

- **Order**: shared by everyone, not per person (unlike a person's own
  list order, ARCHITECTURE.md, Reordering by hand). Placed items come
  first in their order, then the rest oldest first (`inSharedOrder`).
  Putting a task in an epic, or making one there, puts it at the bottom.
  Changes to an epic's order are written only if nobody changed the epic
  since it was read, and tried again otherwise, so a task added while
  someone reorders keeps its place after the ones they placed.
- **Progress**: "2 of 6 done", counting tasks only, not subtasks.
- **Next step**: the first task in the epic's order that isn't done and
  isn't waiting on another task.
- **Waiting on**: the first open task held up by Waits on: "Waiting on
  Sam for Legal review", naming the unfinished task it waits on and that
  task's Lead (just the task when nobody leads it). The blocker may be
  outside the epic.
- **Suggest closing**: an open epic with tasks, all of them done.
- **Picker**: a task's choices are its Workspace's open epics of its
  Project or of none (`epicChoices`); the one it's in stays listed.

## Screens (web and phone)

- **Epic page**: its name, owner, Project and result, "2 of 6 done" with a
  bar, Next and Waiting on lines, then its tasks in order (normal task
  rows, with Lead and date) and Add a task, which makes the task already
  in the epic. Owners and Managers drag tasks into order (long-press on
  the phone), close it (the page suggests it once every task is done) and
  reopen it. A closed epic stays readable. On the web, `#workspace/<id>/epic/<epicId>`.
- **Epics section**: on a Workspace Project's List as its Epics side
  (`LIST.md`, The Epics side; the phone also keeps it on the dashboard), on a desk's page, and on the Workspace's page
  for epics with no project. Each row: name, "2 of 6 done", and the next
  step or waiting line; closed epics under a Closed fold. Owners and
  Managers add epics here and, on the web, drag them into the place's
  order. The task list below is as before.
- **Task details**: a Mini-project field (the picker, plus No mini-project). Changing it
  adds a "Change" entry to the task's log ("Put in mini-project Form the MAF
  trust", "Moved from mini-project A to mini-project B", "Taken out of mini-project A") with an
  Undo, which works while the task still has what the change gave it and
  adds no entry of its own.
- **Mini-project settings** (web): name, result, owner, Project and desk, and
  Delete mini-project. Deleting keeps its tasks in their Projects, in no epic,
  after a confirm that says how many. An epic can't move to a Project
  while it holds another Project's tasks. Deleting a Project deletes its
  epics and its epic order along with its tasks.
- The phone makes, closes and reopens epics, orders an epic's tasks, turns
  a task into one and back, and shows and adds an epic's comments;
  changing an epic's other fields, deleting it and ordering a place's
  epics are on the web.

## From a task

Owners and Managers turn a Workspace Project's task into an epic from its
details: **Turn into a mini-project**, on web and phone. It's refused, with the
reason shown, for a finished task, one already in an epic, one an agent
has claimed, or one with more than 95 subtasks (everything is written at
once, and one write holds 100 items). A queued one leaves the agents'
queue with it.

- **The confirm** shows the epic's name (a leading "Epic |" taken off),
  result (the task's whole description) and owner, all changeable. The
  owner is the task's Lead, or the person converting it when there's none
  or the Lead hasn't joined the Workspace. It lists what an epic can't hold
  that the task has set (deadline, status, priority, costs, Involved
  people): those stay with the original task.
- **What carries over**: name, description, Project and desk. Subtasks
  become tasks in the same Project and epic, in the same order, with their
  status, deadline and importance and no Lead, placed as `LIST.md` places
  a new task; a done one is finished at the moment of converting. Tasks
  that waited on the task wait on the epic, show its name, and are free
  once it closes. The epic's Waiting on line names what the task waited
  on, until that's done.
- **The original** isn't deleted. It's marked as converted, linked to the
  epic, and left out of every list, count and search: the List, Kanban, My
  tasks, sprints, dashboards, budgets, the manager, the Claude connector
  and the agents' queue. Its comments show on the epic's page, where
  people keep commenting (those comments don't ask the manager).
- **All at once**: converting, Undo and Make it a task again each write
  every change together or none. A change someone made meanwhile makes it
  stop, with nothing changed.
- **Undo** shows after converting, as the epic's page opens, and puts
  everything back exactly as it was, subtasks included, for 5 minutes.
- **Make it a task again**, on the epic's page for Owners and Managers,
  brings the original back with its comments and the epic's name,
  description and owner (as its Lead, if they're on the Project). The
  epic's tasks stay in the Project, in no epic, and don't come back as
  subtasks. Tasks waiting on the epic wait on the task again.
- **Deleting** an epic turned from a task deletes the original and its
  comments too; Epic settings says so and offers Make it a task again.
- It stays in the task's Project. Converting by keyword, the manager doing
  it, and personal tasks aren't built.

## Roles

Owners and Managers make, change, reorder, close and delete epics (the
`epics` section's edit, PERMISSIONS.md). Staff and Partners see them and
set a task's epic on tasks they can edit (the tasks' edit). Finance and
Viewers only see them. Someone limited to some Projects doesn't see the
epics of the others.

## API

- `GET /workspaces/:id/epics` → `{ epics, orders }`
- `POST /workspaces/:id/epics` `{ name, description?, ownerUserId, projectId?, deskId? }`
- `PATCH /workspaces/:id/epics/:epicId` (any of those, and status)
- `POST /workspaces/:id/epics/from-task` `{ projectId, taskId, name, description, ownerUserId }`
- `POST /workspaces/:id/epics/:epicId/undo-from-task` and `POST …/make-task` → the task
- `GET`, `POST /workspaces/:id/epics/:epicId/comments` `{ text }`, `PUT` and `DELETE …/comments/:commentId`: the comments of the task it came from
- `DELETE /workspaces/:id/epics/:epicId` → `{ tasksLeft, taskDeleted }`
- `PUT /workspaces/:id/epics/:epicId/order` `{ taskIds }`
- `PUT /workspaces/:id/epics/orders/:place` `{ epicIds }`
- A task's `epicId` is set by the task routes' create and update;
  `POST …/tasks/:id/updates/:updateId/undo` undoes a logged change.

## The manager

`read_task` names the task's epic. The manager has no epic tools yet.

## Not built yet

Need and hold on an epic, goals, sprint goals from epics, the sprint
review, linking Deadlines to epics, and the matrix.
