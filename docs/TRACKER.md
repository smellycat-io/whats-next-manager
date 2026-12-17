# Project trackers

A tracker holds everything on the table for one client or organization:
the work it puts on, what it has to get done internally, and what it owns
or has been promised. The client reviews and corrects it in What's Next.
It is also the source list for fundraising asks, project calendars,
budgets and reports. It's modeled on the one built for MAF (Murmrr Arts
Foundation, "MAF Projects on the Table").

Every Workspace and every shared Project has one. Their pages open on it
(the **Tracker** view). A Workspace's page also shows a card for each of
its Projects: program, to-do and asset counts, open questions, and owned
and promised totals. For PMI, MAF, PIN, PEN and PI are Projects in the
PMI Workspace, each with its own tracker.

## Tabs and columns

The template is `TRACKER_TEMPLATE` in `packages/shared-types`. Every app
and the API read the columns from there.

**Programs.** The work the organization puts on, commissions or funds,
one row per project. Columns, in order:
1. Name
2. Q's to fill in
3. Description
4. People involved
5. Funding needed
6. Potential return
7. Deadlines
8. Notes

Projects led by someone other than the client sit in their own section
("Led by PIN"). That section has **Progress notes** in place of Q's to
fill in.

**Operations & To-Dos.** Internal work such as legal formation, tax
filings, the website, the budget, compensation policy, admin contracts,
reimbursements and the fundraising campaign. Columns, in order:
1. Name
2. Deadlines (second, so it's in view)
3. Q's to fill in
4. Description
5. People involved
6. Funding needed
7. Potential return
8. Notes

Rows are sorted by priority. Hard deadlines and blockers come first:
anything other rows depend on, or that must be decided before a filing.
Concept-stage items go last. On a Project, **Make tasks from To-Dos**
turns each row into a task in that Project and links it to the row.

**Assets.** Everything the organization owns or has been promised, one
row per asset. Columns:
- Asset
- Q's to fill in
- Asset type
- Value
- Source (who gave or committed it)
- Owned or promised: a dropdown, green for Owned and yellow for Promised
- Notes

## Conventions

- Values use the low end of any range given. The full range goes in Notes.
- An asset counts as Owned only once the transfer is documented. A verbal
  "donated to us" stays Promised.
- Money the organization doesn't control is listed but flagged in Notes
  (a donor's own fund, or investment capital committed to a project).
- Gaps are filled in two ways:
  - Specific questions go in **Q's to fill in**.
  - A cell that would say TBD or "not stated" holds the specific ask in
    capitals instead, e.g. `BRIAN: FUNDING NEEDED?`.
  - The app shows both in bold red caps. An ask is any cell whose letters
    are all capitals (`isAsk` in task-rules).
- A question appears in one place per row, not repeated across cells.
- Canceled projects are deleted, not kept.
- Every fact traces to a meeting date: Notes ends with `Sources:` and the
  dates.
- Plain declarative language. No filler.

## Open questions

**Open questions** lists every row's Q's and every ask written in a cell,
across all three tabs. Progress notes on a led-by section are left out:
they belong to whoever leads it. **Copy as one message** copies the list
grouped by tab and row, ready to send the client.

## Client review

The client joins the Project as a member, reads the tracker and edits it.
Each row has a **Client's answer** field for replies to its questions. A
row with an answer is marked "Client answered". The PM agent then folds
the answers into the cells, removes the questions they settle, and clears
the answer. It iterates on the existing tracker and doesn't rebuild it.

## Importing

**Import spreadsheet** reads a tracker .xlsx shaped like MAF's: one sheet
per tab, a header row, and a "Led by …" title row before that section's
own header. Columns are matched by their labels. It replaces the
tracker's rows and saves the file in the space's Documents. The reader
(`apps/web/src/tracker/xlsx.ts`) uses only the browser's own unzip and
XML parsing, with no spreadsheet library.

## API

Under `/workspaces/:id/tracker` and `/projects/:id/tracker`:
- `GET /`: rows, by tab, then the client's own before led-by sections,
  then position. Viewers and up.
- `POST /`: add a row (`tab`, `ledBy?`, `cells`, `position?`).
- `PUT /:rowId`: change a row. `cells` merges, and a blank cell clears its
  column. Also takes `position`, `clientAnswer` and `taskId`.
- `DELETE /:rowId`: delete a row.
- `PUT /` with `{ rows }`: replace the whole tracker, up to 500 rows. Every
  row is checked before anything is deleted.

Members and owners make the changes. Rows are `TRACKER_ROW#<rowId>` items
in the space's partition (in a personal project, `TRACKER_ROW#project:<id>#<rowId>`).
They move and are deleted with the space, like its Drive and chats.

## Filling a tracker from meeting notes (PM agent workflow)

Built into each space's AI manager (AI-MANAGER.md, Dropping things in):
drop meeting notes, transcripts or a tracker spreadsheet into a
Workspace's or Project's Manager and it files them. It reads the tracker
(`read_tracker`), imports a spreadsheet into an empty one
(`import_tracker`), changes rows (`update_tracker_rows`), adds rows
(`add_tracker_rows`) and adds tasks for action items, linked to their
Operations rows. Its instructions carry the template, the conventions above
and these steps, condensed:

1. **Collect every meeting record for the client:** recordings,
   transcripts and AI meeting summaries. Leave out meetings that aren't
   about this client.
2. **Read the AI summaries in full to build the inventory.** List every
   project, idea and commitment mentioned, then sort each into Programs,
   Operations or Assets.
3. **Pull numbers and dates from the transcripts, not the summaries.**
   Search each transcript for dollar amounts, percentages, "million",
   "thousand", budgets, deadlines and dates, and read the surrounding
   conversation to see what each figure refers to. AI summaries regularly
   get figures, attributions and decisions wrong. Where they disagree, the
   transcript wins, and Notes says so.
4. **Flag what the sources leave unclear.** Each of these becomes a
   question in Q's to fill in:
   - conflicting numbers
   - a year that was never stated
   - the same money possibly counted twice
   - a speaker's guess written down as a commitment
5. **Separate what was said from what was decided.** A suggestion stays a
   suggestion.
6. **Do a full verification pass.** Re-check every figure, date and name
   against the transcripts. Check that the tabs agree with each other: an
   amount reimbursed on Operations should match the asset on Assets.
7. **Mark every gap for the client, then hand it over for review.** Fold
   the client's answers and corrections back in. Iterate; don't rebuild
   from scratch.
