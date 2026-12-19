# Deadlines

A deadline is a date something has to be done by, in a Workspace, a
Project or an Area: a pitch, a board meeting, a filing. It has a name, a
date and a description of what has to be true by then, and it's linked
to the tasks that lead up to it. A task can be linked to several
deadlines. **Linking never changes a task's due date**: the Deadlines view
warns when they disagree instead.

## Data

In the space's partition, moved and deleted with it like its tracker and
budget (`lib/spaces.ts`), so a deadline follows its space when the space
changes kind (`SPACES.md`):

| SK | type | attributes |
|---|---|---|
| `DEADLINE#<id>` | `DEADLINE` | name, date (`YYYY-MM-DD`), description (or null), createdBy, createdAt, updatedAt |
| `DEADLINE_LINK#<deadlineId>#<taskId>` | `DEADLINE_LINK` | deadlineId, taskId, source (`auto` from the manager's matching, `manual` by a person), linkedBy, linkedAt; unlinked, unlinkedBy, unlinkedAt once someone unlinks it |

In a person's own partition (an Area or personal project) the keys carry
the space, `DEADLINE#area:<areaId>#<id>`, as the tracker's do.

An unlinked link is kept, so the manager's matching never links that
task again; linking it by hand (or Undo) clears it. A link whose task has
left the space, or been deleted, isn't listed.

## API

Under each space: `/areas/:id/deadlines`, `/projects/:id/deadlines`,
`/workspaces/:id/deadlines`.

| Method | Path | Does | Needs |
|---|---|---|---|
| GET | `/` | The deadlines, soonest first, each with its links | tasks:view |
| POST | `/` | Adds one: `{ name, date, description? }` | tasks:edit |
| PUT | `/:deadlineId` | Changes name, date or description | tasks:edit |
| DELETE | `/:deadlineId` | Deletes it and its links; the tasks stay | tasks:edit |
| PUT | `/:deadlineId/links/:taskId` | Links a task in the space by hand, or again after an unlink | tasks:edit |
| DELETE | `/:deadlineId/links/:taskId` | Unlinks it, remembering who did | tasks:edit |

A Workspace's deadlines link to its Projects' tasks; an Area's to the
tasks filed under it.

## Still to build

In order, each its own PR:
1. **Deadlines view** after Kanban on every Workspace, Project and Area
   (wireframes p17, p26): cards soonest first, progress, linked tasks with
   Unlink and Undo, "Due after this deadline" and "Give it a date before…"
   warnings. A Workspace's view also shows its Projects' deadlines; an
   Area's those of the spaces filed under it.
2. **Calendars**: deadline days marked with the error colour, listed
   first, a "Deadline" key. Home shows every deadline; a space's calendar
   its own.
3. **Matching**: the manager suggests and links tasks when a deadline is
   made or its date or description changes, and on "Re-check matches".
   One small Haiku call per run, never on page load, free for everyone
   (`PRICING.md`); spaces on Ollama run it locally.
4. **From the tracker**: on Projects with a tracker, Programs rows whose
   Deadlines cell has a clear date are offered for review; nothing is
   made without a yes.
