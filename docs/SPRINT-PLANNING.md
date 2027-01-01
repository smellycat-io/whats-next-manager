# Sprint planning

How a Project's team plans its sprint. Designed 2026-12-31. **Built**, on
web and phone (phase 4 in `SPRINT-PHASES.md`). The rules are task-rules
`planning.ts`; the screens are the web's `SprintPlanning` and the phone's
`SprintPlanningScreen`, opened from Plan this sprint on the List.

`LIST.md` has the rules this uses: where a task is, open questions in a
sprint, who plans what, moving a task, and deadlines. Elise has
decided everything in both files.

Wireframes: <https://claude.ai/artifact/5ELDaPXyK2cvXSwVvQeu8Y>. They show
layout and wording. The people, tasks, goals and dates in them are made up.
Use the app's own components, not the wireframe's code. Where a wireframe and
this file disagree, this file wins.

## Starting

- **Plan this sprint** is a button at the top of the sprint on the List,
  until planning is finished.
- **A sprint can be planned when its quarter has no plan**. The
  Sprint goal step then has no quarterly goals to show.
- **A team can plan the next sprint early**, during the current sprint's last
  week. The button shows on the next sprint then.
- A sprint planned early is already planned when the one before it ends. So
  everything unfinished goes into its **open questions**, not its
  backlog. While planning early, Roll over lists what's still
  open in the current sprint, for information only.

## The steps

1. **Roll over** first. Each unfinished task goes in this sprint,
   its backlog or the quarter's backlog. The sprint's open questions are
   answered here too, because before a sprint is planned they're all rolled
   over tasks. A task past its deadline gets a new one when it goes in the
   sprint, and the people involved hear.
2. **Sprint goal**, beside the Workspace's quarterly goals. Each goal shows
   the Project's epics that support it.
3. **Pick tasks** from the sprint's backlog, then the quarter's, and set who
   leads each one. A task already in the sprint can be **taken out**, which
   puts it in the sprint's backlog. Each task has a **Reviewed** mark, so the team
   can see what it has already gone through. The step counts how
   many are reviewed, changing a task marks it reviewed, anyone can switch
   it off, finishing is allowed with some not reviewed, and the marks start
   over each sprint. Taking a task out keeps its deadline and marks it
   reviewed.
4. **Finish**: see Finishing planning below.

The steps can be done in any order, and anything undecided stays where it
was.

## Finishing planning

- **Anyone on the team can finish planning** for now. That
  means anyone who can edit tasks, so not Finance or Viewers.
- The closing screen has a **Team approved** check box. It
  has to be checked to finish. Finish planning stays pressable, and says
  to check the box.
- **Finishing tells the team** the sprint is planned.
- A sprint can be finished with open questions left. They move to
  the bottom. Undo shows right after, and doesn't send a second message.
- Save who finished it and when.

## Before quarterly planning is built

- There are no quarterly goals yet. The Sprint goal step shows only
  the Project's open epics and the sprint goal, without the flag for an epic
  that has no goal. Both arrive with quarterly planning.
- **When the quarter has no plan**, there's no quarter backlog. Roll over
  offers this sprint, its backlog or the Backlog, and Pick tasks picks from
  the sprint's backlog, then the Backlog. The wireframes show a planned
  quarter.
- Quarterly planning never blocks sprint planning, including while it's
  underway.

## Data

New. The names are suggestions.

- **Project and sprint**: the sprint goal, whether it's planned, who finished
  it and when, and whether the team approved (from phase 1).
- **Task**: which sprint it was last reviewed for. The mark then starts over
  each sprint without clearing anything.
- Everything is saved as it happens. Leaving halfway loses nothing, and two
  people planning together see each other's changes on the app's normal
  refresh.

Built as: the Project's `SPRINT#<start date>` item (planned, plannedBy,
plannedAt, plannedOn, teamApproved), set by `PUT /projects/:id/sprints/:start/planning`
`{ planned: true, teamApproved: true, plannedOn }` for this sprint, or the next one in
this sprint's last seven days; `{ planned: false }` is the Undo, which tells no one.
A sprint whose plannedOn is before its first day was planned early (one planned
before plannedOn was kept goes by plannedAt's UTC day), so what
rolls over into it reads as its open questions. The task's `reviewedFor`
holds the sprint it was last reviewed for, set through the task's PUT.
Roll over moves tasks with the List's move, a task past its deadline
getting the sprint's last day (told to its Lead and Involved people).

Whether a sprint was planned early goes by the local day of the person who
finished planning it, never the UTC day.

## What tells the team

Finishing tells everyone on the Project. Until the notifications design
exists, use the notifications the app already has: a push to everyone on
the Project but whoever finished it, with the sprint's dates and goal.
