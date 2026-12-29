# Areas

An Area is a part of someone's life (Legal, Health, My MBA). Areas are
personal: no one else sees them, and they never appear on a Workspace's or
Project's dashboard. Designed in the Dec 18 wireframes ("Web · Area
dashboard (Legal)" and the Notes board's Areas card).

## Filing

A project or Workspace can be filed under one Area, or none. An Area holds
any number of them: Legal could have a project for each court case.

- **Stored** as `areaIds` (none or one id), where the person's own filing
  lives:
  - a personal project: on its `PROJECT` item in their partition;
  - a shared Project: on their `PROJECT_MEMBERSHIP` lookup;
  - a Workspace: on their `WORKSPACE_MEMBERSHIP` lookup.

  Filing a shared Project or Workspace changes nothing for anyone else.
- The API refuses more than one Area, or an Area that isn't the person's
  (`assertFilingAreas` in `backend/src/lib/areas.ts`). A project saved
  before this rule with several Areas is read as filed under the first.
- **API:** `PUT /projects/:id { areaIds }`, and
  `PUT /workspaces/:id/area { areaIds }` for anyone on the Workspace.
- **Settings:** the project's and the Workspace's settings panel has a
  "Filed under" choice.
- **Tasks:** a task is in its project's Area (or the Area its project's
  Workspace is filed under), plus its own Area tags, which add to it
  (`TaskDirectory.effectiveAreaIds`; decided 2026-12-29, on the FAFSA
  example: a task in Divorce, under Legal, can also be in My MBA). Before,
  a task's own tags replaced its project's Area. An Area's List, Kanban
  and dashboard show those tasks. A task tagged into an Area from a
  project filed elsewhere is among that Area's "Not in a project" tasks.
- **Choosing a task's Areas:** the web task panel and the phone task
  screen have an **Areas** choice listing every Area. The project's Area
  is ticked and fixed ("with Divorce"), and the rest toggle the task's
  own tags (`areaChoices`, `toggledArea`). It's offered only on personal
  tasks the person can edit: Areas are personal, and a shared project's
  task is the same for all its people, so it keeps its project's Area.
  The API's one-Work-Area rule still applies.

## Sidebar

Anything filed under an Area is listed indented beneath it, the way a
Workspace's Projects sit under the Workspace:

- A filed Workspace moves out of Workspaces and under its Area, with its
  Chat and Projects nested beneath it.
- A Workspace's Project filed under a different Area moves there instead.
  Filed under the same Area as its Workspace, it stays with the Workspace.
- Filing under an Area that's gone (deleted or archived) is ignored: the
  space goes back to its own section.

The rules are `filedInArea`, `unfiledWorkspaces`, `unfiledProjects` and
`projectsListedInWorkspace` on `TaskDirectory`.

## Dashboard

An Area opens on its dashboard (decided Dec 18). It reuses the dashboard
Home, Workspaces and Projects have, limited to the Area:
- Ask your manager, with suggestions for an Area.
- "In <Area>": a card for each filed Workspace and project (kind,
  progress, next due, open questions), all of them even with nothing
  open; Add project (a new personal project filed under the Area); and a
  dashed tile to file one of the person's other projects or Workspaces
  here.
- The two-week sprint: Your tasks, All tasks, one list per filed space,
  and Not in a project (the Area's own tasks; `areaParts`).
- Goals and habits (Coming soon), Calendar (only this Area's tasks) and
  the Budget card (Coming soon while budgets are in preview).
- No Chat and no Desks. Questions collects the open questions of the
  filed spaces' trackers (Workspaces, and shared projects whose programs
  the person can see). Documents and Manager are the Area's own.

## Manager

An Area's manager works in the Area and in what's filed under it, the
way Home's manager works across everything (`backend/src/manager/area.ts`):
- Its context lists what it reaches: filed Workspaces with the Projects
  listed under them, and filed projects, by the sidebar's rules. A
  shared space is reached only where the person's role includes the
  manager (not Partner or Viewer).
- Its tools work in the Area itself unless they name one of those spaces
  (`project:<id>`, `workspace:<id>`). It can open a space and make a
  project filed under the Area; it can't make Areas or Workspaces.
- A change in a shared space, and a new project, asks first (Do it or
  Skip). The Area itself and the person's own projects filed under it
  don't.

## List and Kanban

An Area's List and Kanban show the person's own view of its tasks (their
personal tasks and the shared ones that reach them, on their ladder).
Show narrows them, as it narrows a Workspace's: All of the Area, each
filed space, or Not in a project (`areaParts`, shared with the sprint).
Sorting, grouping, priority, the Done column and the archive work as on
every page.
