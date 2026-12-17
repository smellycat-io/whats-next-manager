# Home

Home is the person's own dashboard, first in the sidebar (`#home`). It's
private: no one else can reach it, and agents acting for someone can't
either. It has three views:
- **Manager** (where it opens): a private AI manager for everything.
- **Dashboard**: the person's tasks across every space, with open, overdue
  and done counts and what's due next.
- **Documents**: private notes and files.

## Home's manager

Drop in notes, including personal ones, and Home's manager files what
belongs elsewhere. Its context lists every life Area, personal project,
Workspace (with its Projects) and priority level, each with an id. It can:
- make what the notes need but doesn't exist yet: a life Area
  (`add_area`), a personal project (`add_personal_project`), a Workspace
  (`add_workspace`, with the person as owner) or a Project in one of their
  Workspaces (`add_project`). It checks the lists first and matches
  similar names, so it doesn't make a second one of anything;
- open any space (`open_space`), and run every space manager tool there
  (add tasks and notes, read and change trackers, read documents) by
  naming it: `"home"`, `"area:<id>"`, `"project:<id>"` or
  `"workspace:<id>"`.

The person needs the role each change needs, as in the app. The full
notes, and anything private, stay in Home's Documents. Only what belongs
to a shared space goes into it.

Every change can be undone from the reply. An action done in another
space records it in `where`, and Undo happens there. An Area or personal
project it made can be undone only while nothing is filed under it, and a
Workspace only while it has no Projects.

A new Workspace's member list needs the person's email and name, which
the reply can't ask Cognito for, so each question to Home saves them on
the person's `SETTINGS` item (`accountEmail`, `accountName`).

## Storage and API

Home is a space of kind `home` whose id is the user's id. Its Drive items
and chats are in the user's partition (`DRIVE#home:<userId>#…`,
`CHAT#home:<userId>#…`). The API is at `/homes/me`: `/drive`, `/chats`
and `/manager`, the same as other spaces.
