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
- The project leaves the Area it was filed under: a Workspace and its
  Projects are never filed under one (AREAS.md, Filing).

`projectToWorkspace` in `backend/src/lib/space-conversion.ts`.

### Workspace → Project (built)

The owner of a Workspace with no Projects can make it a Project
(Workspace settings › Change its kind; `POST /workspaces/:id/make-project`):
- It becomes a shared Project with the same name and id, in no Workspace.
- Everyone on it stays, with the same role. It's filed under no Area,
  since a Workspace never was (AREAS.md, Filing).
- Its Documents, manager chats, tracker and budget move over.
- A Project outside a Workspace has no Chat, so its chat is archived
  before the Workspace goes (`archiveWorkspaceChats`,
  `backend/src/lib/chat-archive.ts`):
  - #general becomes a read-only transcript note in the Project's
    Documents, in an "Archived from <name>" folder.
  - A private chat is only ever its members', so each of them gets its
    transcript in their own Home's Documents, never the shared ones.
- Its invites and invite links go with the Workspace.

**Read-only notes.** A transcript is a note with `readOnly`: it can be
moved or deleted, but the API refuses to edit its name or body, and the
note view says "Archived transcript, read-only".

### Project or Workspace → Area

The owner of a Workspace, or of a project in no Workspace, can make it
one of their Areas from its settings (`POST /workspaces/:id/make-area`,
`POST /projects/:id/make-area`). The Area keeps the name and id; it's a
life Area whose priority level comes from the Area the space was filed
under, else the person's least urgent level.

Areas are personal, so if anyone else is on it the confirm says
"Remove everyone and make <name> an Area", and going ahead removes them.
- **Workspace:** its chat is archived as above (#general into the Area's
  Documents, private chats to each member's Home). Its Projects stay
  shared Projects, now in no Workspace and filed under the new Area; the
  owner stays on each with the role they had, and people on a Project
  directly stay on it.
- **Project:** its tasks become the Area's own. A project with contracts
  or logged time can't become an Area, as it can't be deleted, and a
  Workspace's Project can't (its Workspace can).
- **Tracker:** a tracker can't live in an Area, so each tab with rows is
  saved as a spreadsheet (`Tracker - <tab>.csv`, the tracker's columns
  plus Led by and Client's answers) in the "Archived from <name>" folder.
- Documents, manager chats and budget move to the Area.
