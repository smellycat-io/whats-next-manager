# Spaces

What's Next has four kinds of space: Home (the person's own), Areas
(personal parts of life, `AREAS.md`), projects (personal or shared) and
Workspaces (a company or group, holding shared Projects;
`COLLABORATION.md`).

## Changing a space's kind

Decided Dec 18. A space can change kind when it turns out to be bigger
or smaller than it started. Each change has a confirm step that says what
moves, what's archived and who loses access.

### Project → Workspace (built)

The owner of a project in no Workspace can make it a Workspace (Project
settings › Change its kind; `POST /projects/:id/make-workspace`):
- A Workspace with the project's name is made, with them as its owner.
- The project moves into it as its first Project, with the same name and
  id, keeping its tasks, Documents and manager chats. A personal project
  is shared as it moves (as `shareProject` does).
- A shared project's people join the Workspace with the role they had
  on the project.
- The Workspace is filed under the Area the project was filed under
  (the owner's own filing).

`projectToWorkspace` in `backend/src/lib/space-conversion.ts`.

### Workspace → Project (next)

Only while the Workspace has no Projects. It becomes a shared Project
with the same people and roles; its Documents, manager chats, Chat and
tracker carry over.

### Project or Workspace → Area (next)

Areas are personal, so if anyone else is on it the confirm warns that
they'll lose access, and going ahead removes them.
- A Workspace's Projects become filed under the new Area. Its #general,
  private chats and tracker are archived into the Area's Documents, in
  an "Archived from <name>" folder: each chat as a read-only transcript
  note, the tracker as a spreadsheet.
- A project's tasks become the Area's own.
- Documents and manager chats move to the Area.
