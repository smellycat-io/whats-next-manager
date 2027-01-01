# Areas

An Area is a part of someone's life (Legal, Health, My MBA). Areas are
personal: no one else sees them, and they never appear on a Workspace's or
Project's dashboard. Designed in the Dec 18 wireframes ("Web · Area
dashboard (Legal)" and the Notes board's Areas card).

## Filing

A personal project, or a shared Project in no Workspace, can be filed
under one Area, or none. An Area holds any number of them: Legal could
have a project for each court case.

A Workspace, and a Project in a Workspace, can't be filed under an Area
(decided January 1, 2027): a Workspace is shared work, and its Projects
are listed under it. Filing saved on them before is ignored everywhere
(sidebar, an Area's List, Kanban, dashboard, deadlines, budget and
manager, and the ladder level of shared tasks); it isn't migrated. The
rule is one function, `filingOf` in `packages/task-rules/src/directory.ts`,
which `TaskDirectory` and the API (`filedUnder` in
`backend/src/lib/areas.ts`) both read through.

- **Stored** as `areaIds` (none or one id), where the person's own filing
  lives:
  - a personal project: on its `PROJECT` item in their partition;
  - a shared Project: on their `PROJECT_MEMBERSHIP` lookup.

  Filing a shared Project changes nothing for anyone else.
- The API refuses more than one Area, or an Area that isn't the person's
  (`assertFilingAreas`), and any Area for a Project in a Workspace
  (`assertFilingAllowed`); an empty list is always fine. A project saved
  before the one-Area rule with several Areas is read as filed under the
  first.
- **API:** `PUT /projects/:id { areaIds }`, and `POST /projects` with
  `areaIds` (refused with a `workspaceId`).
- **Changing a space's kind:** a project moved or shared into a
  Workspace, or turned into one, leaves its Area: everyone's filing of it
  is cleared. A Workspace turned into a Project is filed under no Area. A
  Workspace turned into an Area files its Projects under the new Area,
  since they're no longer in a Workspace.
- **Settings:** a project's settings panel has a "Filed under" choice,
  except on a Project in a Workspace. A Workspace's settings have none.
- **Tasks:** a task is in its project's Area, plus its own Area tags, which add to it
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
  The API refuses Area tags on a shared Project's task
  (`assertFitsTarget`), so a Workspace's Project's task is in no Area.
  The API's one-Work-Area rule still applies.

## Sidebar

The projects filed under an Area are listed indented beneath it, the way
a Workspace's Projects sit under the Workspace. Every Workspace is in
Workspaces, with its Chat and all its Projects beneath it. Filing under an
Area that's gone (deleted or archived) is ignored: the project goes back
to Projects.

The rules are `filedInArea` and `unfiledProjects` on `TaskDirectory`.

## Dashboard

An Area opens on its dashboard (decided Dec 18). It reuses the dashboard
Home, Workspaces and Projects have, limited to the Area:
- Ask your manager, with suggestions for an Area.
- "In <Area>": a card for each filed project (kind, progress, next due,
  open questions), all of them even with nothing open; Add project (a new
  personal project filed under the Area); and a dashed "File a project
  here" tile, offering the person's other projects in no Workspace.
- The two-week sprint: Your tasks, All tasks, one list per filed project,
  and Not in a project (the Area's own tasks; `areaParts`).
- Goals and habits (Coming soon), Calendar (only this Area's tasks) and
  the Budget card (Coming soon while budgets are in preview).
- No Chat and no Desks. Questions collects the open questions of the
  trackers of the filed shared projects whose programs the person can
  see. Documents and Manager are the Area's own.

## Manager

An Area's manager works in the Area and in the projects filed under it,
the way Home's manager works across everything
(`backend/src/manager/area.ts`):
- Its context lists the filed projects it reaches, by the sidebar's
  rules. A shared project is reached only where the person's role
  includes the manager (not Partner or Viewer).
- Its tools work in the Area itself unless they name one of those
  projects (`project:<id>`). It can open a project and make one filed
  under the Area; it can't make Areas or Workspaces.
- A change in a shared space, and a new project, asks first (Do it or
  Skip). The Area itself and the person's own projects filed under it
  don't.

## List and Kanban

An Area's List and Kanban show the person's own view of its tasks (their
personal tasks and the shared ones that reach them, on their ladder).
Show narrows them, as it narrows a Workspace's: All of the Area, each
filed project, or Not in a project (`areaParts`, shared with the sprint).
Sorting, grouping, priority, the Done column and the archive work as on
every page.
