# Epics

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
  description (the result we want, one line), ownerUserId (anyone on the
  Workspace), projectId, deskId, status (Open or Closed), closedAt, and
  `taskIds`: its tasks' shared order.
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
- **Epics section**: on a Workspace Project's page (web: above the List;
  phone: on its dashboard), on a desk's page, and on the Workspace's page
  for epics with no project. Each row: name, "2 of 6 done", and the next
  step or waiting line; closed epics under a Closed fold. Owners and
  Managers add epics here and, on the web, drag them into the place's
  order. The task list below is as before.
- **Task details**: an Epic field (the picker, plus No epic). Changing it
  adds a "Change" entry to the task's log ("Put in epic Form the MAF
  trust", "Moved from epic A to epic B", "Taken out of epic A") with an
  Undo, which works while the task still has what the change gave it and
  adds no entry of its own.
- **Epic settings** (web): name, result, owner, Project and desk, and
  Delete epic. Deleting keeps its tasks in their Projects, in no epic,
  after a confirm that says how many. An epic can't move to a Project
  while it holds another Project's tasks. Deleting a Project deletes its
  epics and its epic order along with its tasks.
- The phone makes, closes and reopens epics and orders an epic's tasks;
  changing an epic's other fields, deleting it and ordering a place's
  epics are on the web.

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
- `DELETE /workspaces/:id/epics/:epicId` → `{ tasksLeft }`
- `PUT /workspaces/:id/epics/:epicId/order` `{ taskIds }`
- `PUT /workspaces/:id/epics/orders/:place` `{ epicIds }`
- A task's `epicId` is set by the task routes' create and update;
  `POST …/tasks/:id/updates/:updateId/undo` undoes a logged change.

## The manager

`read_task` names the task's epic. The manager has no epic tools yet.

## Not built yet

Need and hold on an epic, goals, sprint goals from epics, the sprint
review, linking Deadlines to epics, and the matrix.
