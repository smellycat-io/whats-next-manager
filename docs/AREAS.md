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
- **Tasks:** a task belongs to its own Area tags if it has any, otherwise
  to its project's Area, otherwise to the Area its project's Workspace is
  filed under (`TaskDirectory.effectiveAreaIds`). An Area's List, Kanban
  and dashboard show those tasks.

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

Next (decided Dec 18; not built yet): the Area dashboard reuses Home's
cards, limited to the Area:
- Ask your manager, for this Area and what's filed under it. It reads a
  filed shared space only where the person's role includes the manager
  (not Partner or Viewer), and a change in a shared space asks first (Do
  it or Skip), as Home's manager does.
- "In <Area>": a card for each filed project and Workspace, Add project
  (a new project filed under the Area) and a tile to file one here.
- The two-week sprint (Your tasks, All tasks, one list per filed space,
  and Not in a project), Goals and habits (Coming soon), Calendar and the
  Budget card (Coming soon).
- Questions collects the open questions of every filed space. Documents
  and Manager are the Area's own. No Chat and no Desks.

List and Kanban get the Show dropdown a Workspace has: All of the Area,
each filed space, and Not in a project.
