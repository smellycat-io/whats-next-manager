# Dashboards and budgets

Every Area, project, Workspace and program has a dashboard. A space's
**Dashboard** view shows how many of its tasks are open, overdue and
done, what's due next, and its budget. A Workspace's also lists your
tasks there and its Projects' cards, and its page opens on it. A
program's (a Programs row on a tracker, TRACKER.md) is in the row's
panel.

## Budgets

A budget is income and expense lines: a category, a budgeted amount, an
actual amount once there is one, and notes. A program's lines sit in its
space with the row's id as `programId`. Tasks carry an estimated and an
actual cost, and on a project with a tracker, the program they're part of
(`programId`). A task's costs count as an expense.

## Adding up

Each dashboard's total is its own lines plus the parts under it:
- **Program:** its tasks' costs.
- **Project:** its programs, and its tasks in no program.
- **Workspace:** its tracker's programs (lines only), and its Projects.
- **Area:** the projects filed under it (personal ones, and shared ones
  you filed there), and its tasks in none of those.

A project filed under two Areas counts in both.

Deleting a program's row deletes its lines and leaves its tasks in the
project, in no program. Replacing a tracker (an import) does the same for
every old program.

## API

Under `/areas/:id/budget`, `/projects/:id/budget` and
`/workspaces/:id/budget`:
- `GET /`: the dashboard's `Budget` (`lines`, `parts`, `total`);
  `?program=<rowId>` gives one program's. Viewers and up.
- `GET /lines`: every line, programs' included.
- `POST /lines`, `PUT /lines/:lineId`, `DELETE /lines/:lineId`: members
  and owners.

Lines are `BUDGET_LINE#<lineId>` items in the space's partition
(`BUDGET_LINE#<kind>:<id>#<lineId>` in a personal one), moved and
deleted with the space. Agents acting for someone can't reach budgets
(AGENT-WORKERS.md).

Not built yet: billable time counting toward a task's actual cost, and
budgets in the phone app and the Manager's tools.
