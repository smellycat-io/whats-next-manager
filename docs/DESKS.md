# Desks

A desk is a standing area of research inside one Workspace or Project,
with its own manager: Accounting and Organization for PMI; Trust
formation, Administration and Marketing for MAF. Each desk says what it
covers. Its manager reads the space, writes reports, finds what's missing
and keeps the desk's tasks moving. From the Dec 17 wireframes (pages 2,
5, 8, 11 and 23 to 24). **Being built** (from Dec 21): desks, their API,
tasks on desks, the Desks card, the desk page, and desks in List,
Kanban and the task panel are in.

Decided (Dec 17): they're called Desks. Each dashboard shows only its own
desks. Build order: desktop, then Android, then iOS.

Decided (Dec 18):
- **Who makes desks:** owners and managers (`settings:edit`).
- **A Workspace's desks take tasks from any of its Projects.**
- **Gaps are checked only when someone taps Check for gaps.**
- **Desk reports can search the web.** Ordinary chat questions can't.
- **Desks are on Workspaces and projects, shared or personal.** Areas have none.
- **People can be limited to some desks** (Dec 18), like being limited
  to some of a Workspace's Projects (PERMISSIONS.md): the invite and
  People pick which desks apply to a person. **Built (backend):** `deskIds`
  on the Workspace membership, an allowlist of the Workspace's desks and
  its Projects' (a desk added later is hidden until it's added); owners
  see all. `PUT /workspaces/:id/members/:userId/desks { deskIds }`, and
  `deskIds` on an email invite. Rules in `backend/src/lib/desk-access.ts`.

Decided (Dec 21):
- **Reports show AI jobs, not dollars** ("Used 1 of your 30 AI jobs this
  month"), as everywhere else (PRICING.md). The "Cost: $0.38" below is
  replaced by the jobs it used.
- **A desk someone isn't on is hidden from them, its tasks aren't:** they
  don't see its page, reports or chats, but its tasks still show in the
  Project's lists wherever they're on that Project.
  Its whole Documents folder is hidden too (files put there by hand
  included), and its reports wherever they've been moved; deleting a
  folder that holds one is refused. The manager leaves them out for
  anyone reading its answer who isn't on the desk (in #general, anyone
  in it).
- **Every change a desk's manager suggests waits for the asker's OK**
  (AI-MANAGER.md, Confirming changes), filing a report included: the
  report is drafted in the reply and filed on **Do it**.
- **Build order:** limiting people to some desks comes after reports,
  attaching and gaps, before the phone.

## Where desks show

- **A desk belongs to one Workspace or one project** (shared or personal),
  and never shows anywhere else. Areas have no desks. A Workspace's desks don't show on its Projects'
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
   task**. Then, on a desk in a Workspace or one of its Projects, the
   desk's **Epics** (EPICS.md), in the desk's own shared order.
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
  Like any change the manager makes, it waits on the reply for **Do it**,
  then has **Undo**.
- **Attaching a report to a task asks first** (**Do it** / **Skip**). This
  is the one change the manager doesn't make on its own: in a shared space
  it tells everyone on the task. **Do it** adds a progress entry to the
  task (`TASK_UPDATE` kind `report`, with the note's id and a line on what
  it answers), shown in the task panel and as "Report attached".
- **Gaps:** checking for gaps is a manager run that compares "What this
  desk covers" with the space's Documents and the desk's tasks. It runs
  only when someone taps **Check for gaps**: never on a timer and never
  after a report, so a quiet desk costs nothing. It returns
  short findings, each a `research` gap (nothing written on it) or a
  `task` gap (nothing planned for it). They're kept on the desk with the
  time of the check. **Research it** opens a desk chat asking for a report
  on that gap. **Add a task** opens Add a task with the gap's text, on this
  desk. Either one marks the gap handled.
- **Tasks on a desk:** a task gets `deskId`. A desk's tasks must belong to
  its space. A project desk takes that project's tasks. A Workspace desk
  takes tasks from any of its Projects (PMI's Accounting desk can hold
  MAF's bookkeeping tasks). Each person sees only the tasks of Projects
  they're on, and putting a task on a Workspace desk needs `tasks:edit`
  on that task's Project. Moving a task out of the desk's space leaves
  its desk.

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
  `/workspaces/:id` (personal projects too; Areas have none). Each desk
  comes with `openTasks`, its open tasks the caller sees. `PUT
  /…/desks/:deskId` (name, covers; a new name renames its folder) and
  `DELETE` (only when no task is on it; its reports stay in Documents).
  Names are unique in a space, ignoring case. **Built.**
- `POST /…/desks/:deskId/gaps/check` queues a gap check, answered by the
  manager worker like a chat reply. `PUT /…/desks/:deskId/gaps/:gapId`
  marks one handled.
- Chats: `POST /manager/chats` takes `deskId`. `GET /manager/chats?deskId=`
  lists a desk's chats.
- Tasks: `deskId` on create and update, checked against the task's
  project and that Project's Workspace; `null` takes it off. Moving a
  personal task to another project takes it off its desk. **Built.**
- Attaching a report has no endpoint of its own: it's the manager's
  `attach_report`, and **Do it** is the reply's usual approve.

## Permissions

Desks use the space's existing sections (PERMISSIONS.md), with no new
one:

- **Seeing** desks, their reports and gaps: `manager:view`.
- **Asking** a desk's manager, checking for gaps, **Research it**:
  `manager:edit`.
- **New desk**, renaming, editing what it covers, deleting: `settings:edit`
  (owners and managers), since what a desk covers steers its manager. On
  a personal project, its owner.
- **Putting a task on a desk**, **Add a task**, **Do it**: `tasks:edit`.
- Reports are notes, so changing or deleting one is `documents:edit`.

## Cost

Desk managers are part of the paid manager. A report costs one manager
reply, usually several document reads (about $0.10 to $0.60 on Sonnet).
A gap check reads more and costs a little more. Both count toward the
manager's daily cap, and each report shows its cost.

**Outside research.** Desk reports may search the web (Claude's web
search tool), so a report can cite outside sources such as state trust
law. **Built:** a desk's own chats on Claude get `web_search` (at most 8
searches a reply); the space's chats and gap checks don't. A desk reply
that writes a report or searches counts one AI job; desk chats run on
Sonnet. It's billed at $10 per 1,000 searches
(1¢ each), plus the pages it reads as input tokens. It works with Claude
only: on Ollama a report uses the space alone and says so. It needs no
new infrastructure. Each report lists the web pages it used, and its
cost includes the searches.

## Build order

1. Desks themselves, the backend: the `DESK` item and its API, `deskId`
   on tasks. **Built.**
2. Desks on the web: the Desks card on dashboards, and the desk page with
   covers, tasks and reports (filed by hand at first); Desk in List and
   Kanban's Show and Group by, the task row's desk, and putting a task on
   a desk from its panel. **Built.** A Project's Show doesn't list its
   programs yet.
3. The desk's manager: desk chats, its context, `write_report`, and the
   latest report on the desk page with sources and the AI jobs it used.
   The backend is **built**: a desk chat's manager gets the desk's
   section (what it covers, its open tasks with notes and their last
   three progress entries, its reports), and `write_report` only there. A
   report is the `report` action (Undo deletes it); on Do it it records
   the AI jobs its reply used (none on the asker's own key or Ollama).
   On the web, the desk page has "Ask the *desk* manager" with its own
   past chats, and the latest report with its points, sources and AI
   jobs: **built**. Opening a report opens its note.
4. Attaching a report to a task (Do it / Skip). **Built** as the desk
   manager's `attach_report` tool (task, report, a line on what it
   answers), confirmed like any change; `write_report` promises its id,
   so one reply can write a report and attach it. Do it adds a `report`
   progress entry and sets the task's `reportId` ("Report attached" on
   the desk page); Undo takes both back.
5. Gaps: the check, the list, Research it and Add a task, and the desk
   card's "1 open question" (its gaps not yet handled). **Built.** A check
   is a desk chat titled "Check for gaps" (`purpose: "gaps"`), queued like
   any reply (Claude or Ollama, counted as AI jobs) and kept in the desk's
   Past chats. Its manager only reads, plus `record_gaps`, which saves the
   findings on the desk at once (findings aren't a change to the space).
   Research it starts a desk chat asking for a report on the gap; Add a
   task opens Add a task with its text. Either marks it handled.
6. Web search for reports. **Built.**
7. Limiting people to some desks. **Built:** backend, and the picker in the Workspace's People and its email invites ("Which desks they see", a Project's desk named "Trust formation · MAF").
8. The phone: Android, then iPhone. **8a built:** a Desks card on a
   Workspace's and Project's dashboards, and the desk screen in one
   column (ask its manager with past chats, latest report, gaps with
   Check for gaps, Research it and Add a task, tasks, reports read-only,
   what it covers). New desk and desk settings stay on the web. **8b
   built:** the desk in a task row's "where" line ("MAF · Trust
   formation") and a Desk choice on the task screen.
