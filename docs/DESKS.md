# Desks

A desk is a standing area of research inside one Workspace or Project,
with its own manager: Accounting and Organization for PMI; Trust
formation, Administration and Marketing for MAF. Each desk says what it
covers. Its manager reads the space, writes reports, finds what's missing
and keeps the desk's tasks moving. From the Dec 17 wireframes (pages 2,
5, 8, 11 and 23 to 24). **Designed, not built.** The open questions are at
the end.

Decided (Dec 17): they're called Desks. Each dashboard shows only its own
desks. Build order: desktop, then Android, then iOS.

## Where desks show

- **A desk belongs to one Workspace or one shared Project,** and never
  shows anywhere else. A Workspace's desks don't show on its Projects'
  dashboards, and a Project's don't show on its Workspace's.
- **Dashboards:** Workspace and Project dashboards show **Desks** where
  Home shows the spaces menu ("Research, reports and drafts for MAF. Each
  desk has its own manager."). Personal Areas and the Priority Ladder stay
  on Home only.
- **Desk card:** the name, what it covers (two lines), the latest report
  and its date, then "3 open tasks · 1 open question". **New desk** is the
  last card.
- **List and Kanban** (ARCHITECTURE.md, To-Dos view switcher):
  - **Group by** gains **Desk**; tasks with none go in "No desk".
  - **Show** narrows to one desk. A Workspace's Show lists its Projects
    and its own desks. A Project's lists its desks and programs.
  - A task row's "where" line names its desk: "MAF · Trust formation ·
    Sam".

## The desk page

At `#project/<id>/desk/<deskId>` (or `#workspace/…`). Breadcrumb
"PMI / MAF / Desks", then the desk's name, a **Desk** badge and **Desk
settings** (rename, what it covers, delete). One column on the phone, in
the same order.

1. **Ask the Trust formation manager:** the manager prompt with its past
   chats and suggestions ("What haven't we covered?", "Write a report on
   trust registration", "Which tasks need research?"). Under it:
   "Reads MAF's Documents, its tracker, and its tasks with their notes.
   Reports go in Documents › Desks › Trust formation."
2. **Latest report:** its title and date, **Open report**, its summary
   points (each with its source), what the space still has to decide,
   then "Sources: 4 MAF documents, 2 tasks · Cost: $0.38".
   - When the report answers one of the desk's tasks, it asks first:
     "Attach this report to *Ask Ena and Tiffany to be trustees*, with a
     note on what it answers?" **Do it** or **Skip**.
3. **Gaps found:** "Checked Dec 16 against MAF's Documents and tasks",
   then each gap with **Research it** (starts a report on it) or **Add a
   task** (for a missing task).
4. **Tasks:** the desk's open tasks, each with its date and a word on
   its state ("Report attached", "Waiting on research"), plus **Add a
   task**.
5. **Reports:** every report, newest first, linking to **All in
   Documents**.
6. **What this desk covers:** its text, with **Edit**. "The manager uses
   this to decide what counts as a gap."

## How it works

Desks are built from what's already there: the space's manager,
Documents, chats and tasks. Nothing needs new infrastructure until web
search (below).

- **The desk's manager** is the space's manager (AI-MANAGER.md) with the
  desk added to its context:
  - the desk's name and what it covers;
  - the desk's tasks, with their notes and progress logs;
  - the list of its reports.
  It reads the same Drive outline and tracker as the space's manager, with
  the same tools and the asker's role. A desk chat is an ordinary
  `MANAGER_CHAT` with `deskId`, listed only on its desk.
- **Reports** are notes in Documents › Desks › *desk name*. The folder is
  made with the desk, and renamed or moved with it. A new tool,
  `write_report` (title, Markdown body, summary points, sources), files
  one. Each report records:
  - its sources: the documents and tasks it read;
  - its cost: the reply's usage at the model's price.
  Like any change the manager makes, it's listed on the reply with
  **Undo**.
- **Attaching a report to a task asks first** (**Do it** / **Skip**). This
  is the one change the manager doesn't make on its own: in a shared space
  it tells everyone on the task. **Do it** adds a progress entry to the
  task (`TASK_UPDATE` kind `report`, with the note's id and a line on what
  it answers), shown in the task panel and as "Report attached".
- **Gaps:** checking for gaps is a manager run that compares "What this
  desk covers" with the space's Documents and the desk's tasks. It returns
  short findings, each a `research` gap (nothing written on it) or a
  `task` gap (nothing planned for it). They're kept on the desk with the
  time of the check. **Research it** opens a desk chat asking for a report
  on that gap. **Add a task** opens Add a task with the gap's text, on this
  desk. Either one marks the gap handled.
- **Tasks on a desk:** a task gets `deskId`. A desk's tasks must belong to
  its space: a Project desk takes that Project's tasks. Which tasks a
  Workspace desk can take is open question 2. Moving a task to another
  Project leaves its desk.

## Data model

| PK | SK | type | attributes |
|---|---|---|---|
| space partition | `DESK#<deskId>` | `DESK` | name, covers (text), folderId (its Documents folder), createdBy, createdAt, updatedAt, gapsCheckedAt, gaps (array of `{id, text, kind: research\|task, handledAt}`) |
| space partition | `CHAT#<spaceKey>#<chatId>` | `MANAGER_CHAT` | as now, plus deskId (optional) |
| space partition | `DRIVE#<itemId>` | `DRIVE_ITEM` | a report is a note, plus deskId, summary (array of `{text, sourceId}`), sources (array of `{kind: document\|task, id}`), costUsd |
| task partition | `TASK#<taskId>` | `TASK` | plus deskId (optional) |
| task partition | `TASK_UPDATE#<taskId>#<timestamp>` | `TASK_UPDATE` | kind adds `report`, with driveItemId |

## API

- `GET /projects/:id/desks`, `POST` (name, covers) and the same under
  `/workspaces/:id`. `PUT /…/desks/:deskId` (name, covers) and `DELETE`
  (only when no task is on it; its reports stay in Documents).
- `POST /…/desks/:deskId/gaps/check` queues a gap check, answered by the
  manager worker like a chat reply. `PUT /…/desks/:deskId/gaps/:gapId`
  marks one handled.
- Chats: `POST /manager/chats` takes `deskId`. `GET /manager/chats?deskId=`
  lists a desk's chats.
- Tasks: `deskId` on create and update, checked against the task's space.
- `POST /…/tasks/:id/attach-report` (driveItemId, note): the **Do it**.

## Permissions

Desks use the space's existing sections (PERMISSIONS.md), with no new
one:

- **Seeing** desks, their reports and gaps: `manager:view`.
- **Asking** a desk's manager, checking for gaps, **Research it**:
  `manager:edit`.
- **New desk**, renaming, editing what it covers, deleting: open question 1.
- **Putting a task on a desk**, **Add a task**, **Do it**: `tasks:edit`.
- Reports are notes, so changing or deleting one is `documents:edit`.

## Cost

Desk managers are part of the paid manager. A report costs one manager
reply, usually several document reads (about $0.10 to $0.60 on Sonnet).
A gap check reads more and costs a little more. Both count toward the
manager's daily cap, and each report shows its cost.

**Outside research.** Today the manager reads only the space. Claude's
API has a web search tool, so desk reports could cite outside sources,
such as state trust law. It's billed per search on top of tokens, works
with Claude only (not Ollama), and needs no new infrastructure. Whether
to turn it on is open question 4.

## Build order

1. Desks themselves: the `DESK` item and its API, `deskId` on tasks, the
   Desks card on dashboards, and the desk page with covers, tasks and
   reports (filed by hand at first). Desk in List and Kanban's Show and
   Group by.
2. The desk's manager: desk chats, its context, `write_report`, and the
   latest report on the desk page with sources and cost.
3. Attaching a report to a task (Do it / Skip).
4. Gaps: the check, the list, Research it and Add a task.
5. Web search, if decided.
6. The phone: Android, then iPhone.

## Open questions

1. **Who makes desks?** New desk, renaming, editing what it covers and
   deleting. Proposed: `settings:edit` (owners and managers), since what a
   desk covers steers its manager.
2. **A Workspace's desks:** which tasks can they take? Options:
   - any task in the Workspace's Projects (PMI's Accounting desk takes
     MAF's bookkeeping tasks), which needs the asker to be on that
     Project;
   - or only tasks filed on the Workspace itself.
   The wireframe's "Expense categories for the PMI LLC — PMI ·
   Accounting" fits either.
3. **When are gaps checked?** Proposed: on demand (a **Check for gaps**
   button) and once after each report. No scheduled checks, which would
   need infrastructure and run up cost on quiet desks.
4. **Web search for desk research?** Claude only, billed per search plus
   tokens. Proposed: on for reports, off for ordinary chat questions, and
   each report lists the web pages it used.
5. **Desks on personal projects and Areas?** The wireframes put them on
   Workspaces and Projects only. Proposed: shared spaces only for now.
