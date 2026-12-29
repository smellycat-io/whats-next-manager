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
| `DEADLINE_LINK#<deadlineId>#<taskId>` | `DEADLINE_LINK` | deadlineId, taskId, source (`auto` when a person confirmed the manager's suggestion, `manual` when they picked it themselves), linkedBy, linkedAt; unlinked, unlinkedBy, unlinkedAt once someone unlinks it |

In a person's own partition (an Area or personal project) the keys carry
the space, `DEADLINE#area:<areaId>#<id>`, as the tracker's do.

An unlinked link is kept, so the manager's matching never suggests that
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
| POST | `/:deadlineId/match` | Re-check matches: the manager looks again | tasks:edit |
| PUT | `/:deadlineId/links/:taskId` | Links a task in the space by hand, or again after an unlink | tasks:edit |
| DELETE | `/:deadlineId/links/:taskId` | Unlinks it, remembering who did | tasks:edit |

A Workspace's deadlines link to its Projects' tasks; an Area's to the
tasks filed under it.

## Deadlines view

A Deadlines tab after Kanban on every Workspace, Project and Area (web,
wireframes p17; `apps/web/src/deadlines/`). A Workspace's tab also shows
its Projects' deadlines; an Area's those of the spaces filed under it, a
filed Workspace's Projects included (`deadlineSpaces` in task-rules). Each
is loaded from its own space, so its permissions apply, and a card says
which space it's in when that isn't the page's own.

Cards to come are soonest first, with a red edge, a date block and how
many days are left; past ones fold away under "Past deadlines". Each card
shows its description (Edit, with Delete), "1 of 3 done" with a bar, and
its linked tasks as task rows with Unlink. An unlinked task stays on the
card with Undo until the page is left. Under a linked open task, red "Due
after this deadline" when its date is later, or amber "Give it a date
before …" when it has none. "Link another task" offers the space's tasks
not linked yet. New deadline is beside the cards for whoever can edit the
page's tasks. Red is the error token, amber the queued one.

## Calendars

Every dashboard calendar, web and phone, marks a deadline's day with a
red outline, a red date and a red bar under it (the bar in the picked
day's own colour when it's picked), and the key adds "Deadline". The
picked day lists its deadlines first, bold with a red edge, above the
tasks due. Home's calendar shows every deadline the person can see,
each named with its space (`GET /homes/me/deadlines`: their Areas and own
projects, and the Workspaces and shared Projects whose tasks their role
sees, so a Project they're kept out of never shows). A space's calendar
shows only its own.

## Matching

The manager reads a deadline's description beside the space's tasks and
suggests the ones that lead up to it, clear matches first, under
**Suggested by the manager** on the card (the wireframes' "Might also
fit"). Nothing is linked until a person confirms it with **Link** (or
**Link all**), as every manager change waits for a confirm (decided
2026-12-21); a confirmed suggestion is recorded as `source: auto`.
It runs when a deadline is made, when its date or description changes,
and on **Re-check matches**, never on page load. It reads the tasks the
person who saved it sees (so PERMISSIONS.md holds), open ones and those
done in the last 30 days, at most 200, newest first. A task already
linked, or one someone unlinked by hand, is never suggested again. Linking
never changes a task's due date.

It's one Haiku call with a forced `record_matches` tool, run in the
manager's reply function (`manager/deadline-matching.ts`), free for
everyone and uncounted (`PRICING.md`). While it runs the card says
"Checking for matching tasks…" and the page looks again every few seconds;
a run that hasn't finished in 2 minutes is taken to have failed.

A space whose manager runs on Ollama has its Mac match instead: the run
waits in a `MATCH_QUEUE#<kind>:<spaceId>:<deadlineId>` entry in the
answering owner's partition (one per deadline, so quick changes make one
run) until the worker claims it (`AI-MANAGER.md`, API endpoints); the card
says "Waiting for the Mac to check for matching tasks…".

On the deadline item: `suggestions` (task ids), `matchState`
(`working`/`queued`), `matchRequestedBy`, `matchRequestedAt`, `matchedAt`.

## From the tracker

On a Workspace's or shared Project's Deadlines tab, someone who can add
deadlines sees a **From the tracker** card when its tracker has Programs
rows whose Deadlines cell holds one clear date: "2027-03-15", "3/15/2027",
"March 15, 2027" or "15 Mar 2027". A month without a year, a date that
doesn't exist, or two different dates in one cell isn't clear, and the row
isn't offered. **Review and add** lists each row (program, date, the cell's
text) with **Add**. That makes a deadline named after the program, with the
cell's text as what has to be true by then, and the manager then suggests
its tasks as usual. Nothing is made without that click.

A deadline made this way keeps the row's id (`trackerRowId`, set only when
it's made), so the row isn't offered again, even after the deadline is
renamed or its date changes. Rules: `clearDate` and `trackerOffers` in
task-rules `deadlines.ts`.

## Still to build

1. **The Mac's side** of matching: built in `second-brain`'s worker
   (`second-brain-work` matches queued deadlines after manager replies).
2. **From the tracker**: built (above).
3. **Phone**: the Deadlines view on a Workspace's or Project's dashboard
   (wireframes p26). **Built:** cards with the date block, countdown,
   description, done count and bar, linked tasks (circle to finish, due
   badge, warnings, Unlink then Undo), Suggested by the manager with Link
   and Link all, Link another task, Re-check matches, and past deadlines
   folded away. **Also built:** Add a deadline (a button at the top) and
   Edit (after the description, with Save, Cancel and Delete, which asks
   first). The date is typed and read by `clearDate`, so "Mar 15 2027",
   "3/15/2027" and "2027-03-15" all work, and the form shows what it read.
   From the tracker stays on the web.
