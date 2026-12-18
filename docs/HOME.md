# Home

Home is the person's own dashboard, first in the sidebar (`#home`). It's
private: no one else can reach it, and agents acting for someone can't
either. It opens on its dashboard (below), and has two more views:
- **Manager**: every chat with Home's private AI manager.
- **Documents**: private notes and files.

## Home's dashboard

Home's dashboard has the same cards as a Workspace's and a Project's
(BUDGETS.md, Dashboards), covering everything the person can see:
- **Ask your manager** sends to Home's manager. Its suggested questions
  are "What should I do first?", "Plan my next two weeks" and "What did I
  miss yesterday?".
- **Two-week sprint** has a list for Your tasks and All tasks, then one
  per Workspace and Area.
- **Budget** previews the Home total: every space whose budget the person
  can see, added up (BUDGETS.md, Home's total).
- **Projects** has a card for each Project and project with open tasks.
- **Open questions** groups What's Next's questions first, then each
  Project's.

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

The person needs the role each change needs, as in the app. Changes
outside Home ask first (below). The full
notes, and anything private, stay in Home's Documents. Only what belongs
to a shared space goes into it.

## Asking first

Home's manager changes Home's own Documents and tasks straight away.
Anything else waits in the reply for the person's OK (**Do it**, or
**Skip**):
- Making an Area, project, Workspace or Workspace Project always asks.
  The proposal promises the new space's id, so the same reply can file
  tasks and notes into it. Those wait too, and can be approved once the
  space itself is.
- A change in a Workspace or a shared Project always asks. Workspaces are
  shared with other people, so nothing there is allowed without asking.
- A change in a life Area, or a personal project filed under one, asks
  until the person picks **Always allow in <Area>**. That also approves
  the Area's other proposals in the same reply. From then on, changes
  there happen straight away. Making new things still asks. Home lists the
  allowed Areas, and × puts one back to asking first. They're stored as
  `homeAllowedAreaIds` on the person's `SETTINGS` item.

Proposals can be approved or skipped once the reply is finished: while
the manager is still writing it, it saves its list of actions each round,
so the buttons wait.

A proposal stores the tool call (`tool`, with `plannedId` for a new
space). Approving runs that call then, as the person, with the same
checks as any change. API: `POST /homes/me/chats/:chatId/messages/:id/approve`
`{ index, always? }` and `/decline { index }`; `GET /homes/me/allowed-areas`
and `DELETE /homes/me/allowed-areas/:areaId`.

## Undo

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
and `/manager`, the same as other spaces, and `GET /budget` for the Home
total (BUDGETS.md).
