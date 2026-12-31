import { type Area, can, type PlacedBudgetLine, type Project, type ProjectRole, type Task, type TrackerRow, type Workspace } from "life-dashboard-shared-types";
import { localToday } from "./availability";
import type { TaskDirectory } from "./directory";
import { areaParts, byMostVisited, filterKey, matchesFilter, type TaskFilter } from "./filters";
import { isLead } from "./people";
import { tasksToCheck } from "./filing";
import { sortForList } from "./ordering";
import { type OpenQuestion, openQuestions } from "./tracker";
import { daysOfSprint, type Sprint } from "./sprints";

/*
 * The dashboards' cards (BUDGETS.md, Dashboards), the same on web and phone.
 */

/** The sprint is a rolling two weeks from today. */
export const SPRINT_DAYS = 14;
const WEEK = 7;
/** A task no one has changed in this many days is asked about. */
export const STALE_DAYS = 21;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** `date` plus `days`, both YYYY-MM-DD. */
export function addDays(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  return localToday(new Date(year, month - 1, day + days));
}

/** The sprint's days, today first. */
export function sprintDays(today: string = localToday()): string[] {
  return Array.from({ length: SPRINT_DAYS }, (_, index) => addDays(today, index));
}

/** "Dec 17 to 23", or "Dec 28 to Jan 3" across a month. */
export function rangeLabel(from: string, to: string): string {
  const [, fromMonth, fromDay] = from.split("-").map(Number);
  const [, toMonth, toDay] = to.split("-").map(Number);
  return `${MONTHS[fromMonth - 1]} ${fromDay} to ${fromMonth === toMonth ? "" : `${MONTHS[toMonth - 1]} `}${toDay}`;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "Dec 30". */
export function shortDate(date: string): string {
  const [, month, day] = date.slice(0, 10).split("-").map(Number);
  return `${MONTHS[month - 1]} ${day}`;
}

/** "Mon, Dec 28". Written out: Hermes lacks full Intl. */
export function weekdayDate(date: string): string {
  const [year, month, day] = date.slice(0, 10).split("-").map(Number);
  return `${WEEKDAYS[new Date(year, month - 1, day).getDay()]}, ${shortDate(date)}`;
}

/** "Today", "Tomorrow", "Mon, Dec 28", or "Overdue · Dec 10". */
export function dayLabel(date: string, today: string = localToday()): string {
  const day = date.slice(0, 10);
  if (day < today) return `Overdue · ${shortDate(day)}`;
  if (day === today) return "Today";
  if (day === addDays(today, 1)) return "Tomorrow";
  return weekdayDate(day);
}

/** "Thu" and 17, for a calendar day. */
export function weekdayOf(date: string): { weekday: string; day: number } {
  const [year, month, day] = date.split("-").map(Number);
  return { weekday: WEEKDAYS[new Date(year, month - 1, day).getDay()], day };
}

/** Open tasks due within the sprint, overdue ones included, in the usual order. */
export function sprintTasks(tasks: Task[], directory: TaskDirectory, today: string = localToday()): Task[] {
  const last = addDays(today, SPRINT_DAYS - 1);
  return sortForList(
    tasks.filter((task) => !task.completed && task.deadline !== null && task.deadline.slice(0, 10) <= last),
    directory,
    today,
  );
}

/**
 * What's in one of a Workspace's sprints (SPRINTS.md): open tasks in To Do
 * or In Progress, and open tasks due by its last day, overdue ones
 * included. Priority (P1 to P10) doesn't decide it.
 */
export function inSprint(tasks: Task[], sprint: Pick<Sprint, "end">): Task[] {
  return tasks.filter((task) => !task.completed && (task.status === "To Do" || task.status === "In Progress" || (task.deadline !== null && task.deadline.slice(0, 10) <= sprint.end)));
}

/** A sprint's tasks laid out for its calendar: overdue first, then each day's, then those with no date. */
export interface SprintPlan {
  overdue: Task[];
  days: { date: string; tasks: Task[] }[];
  /** "Any day this sprint": in it, with no deadline. */
  anyDay: Task[];
}

/** Lays out a sprint's tasks (from `inSprint`) by day, each list in the usual order. A deadline after the sprint doesn't happen here: those tasks are in it by status, so they go under Any day. */
export function sprintPlan(tasks: Task[], sprint: Pick<Sprint, "start">, directory: TaskDirectory, today: string = localToday()): SprintPlan {
  const sorted = sortForList(tasks, directory, today);
  const dayOf = (task: Task) => task.deadline?.slice(0, 10) ?? null;
  const days = daysOfSprint(sprint);
  return {
    overdue: sorted.filter((task) => (dayOf(task) ?? sprint.start) < sprint.start),
    days: days.map((date) => ({ date, tasks: sorted.filter((task) => dayOf(task) === date) })),
    anyDay: sorted.filter((task) => {
      const day = dayOf(task);
      return day === null || day > (days.at(-1) as string);
    }),
  };
}

/** The people leading a sprint's tasks, for its person filter, by name. */
export function sprintLeads(tasks: Task[], directory: TaskDirectory): { userId: string; name: string }[] {
  const ids = [...new Set(tasks.flatMap((task) => (task.assignedToUserId ? [task.assignedToUserId] : [])))];
  return ids.map((userId) => ({ userId, name: directory.assigneeName(tasks.find((task) => task.assignedToUserId === userId) as Task) ?? "Someone" })).sort((a, b) => a.name.localeCompare(b.name));
}

export interface SprintWeek {
  /** "Dec 17 to 23". */
  label: string;
  tasks: Task[];
}

/** A sprint list split into this week (overdue tasks included) and next. */
export function sprintWeeks(tasks: Task[], today: string = localToday()): [SprintWeek, SprintWeek] {
  const nextWeek = addDays(today, WEEK);
  return [
    { label: rangeLabel(today, addDays(today, WEEK - 1)), tasks: tasks.filter((task) => (task.deadline as string).slice(0, 10) < nextWeek) },
    { label: rangeLabel(nextWeek, addDays(today, SPRINT_DAYS - 1)), tasks: tasks.filter((task) => (task.deadline as string).slice(0, 10) >= nextWeek) },
  ];
}

/**
 * The line under a sprint list's weeks (wireframes): what else is due
 * through the sprint's last day, once its empty weeks are hidden.
 */
export function sprintEndLine(list: SprintList, shownAny: boolean, today: string = localToday()): string {
  const through = shortDate(addDays(today, SPRINT_DAYS - 1));
  if (list.byPriority) return `Nothing due through ${through}, so these are the top priorities.`;
  if (shownAny) return `Nothing else due through ${through}.`;
  return list.key === "yours" ? `Nothing due for you through ${through}.` : `Nothing due through ${through}.`;
}

/** What a dashboard covers: Home, a Workspace, or a Project with its programs. */
export type DashboardScope =
  | { kind: "home" }
  | { kind: "area"; id: string }
  | { kind: "workspace"; id: string }
  | { kind: "project"; id: string; programs: { id: string; name: string }[] };

export interface SprintList {
  key: string;
  label: string;
  tasks: Task[];
  /** Nothing's due in it, so it shows the top open tasks by priority instead. */
  byPriority?: boolean;
}

/** How many open tasks a sprint list with nothing due shows, by priority. */
export const PRIORITY_FILL = 5;

/** The scope's own tasks: everything on Home, or a Workspace's or Project's. */
export function tasksInScope(tasks: Task[], scope: DashboardScope, directory: TaskDirectory): Task[] {
  if (scope.kind === "home") return tasks;
  return tasks.filter((task) => matchesFilter(task, scope, directory));
}

/** A task is the person's own when it's personal or assigned to them. */
export function isYours(task: Task, directory: TaskDirectory, userId: string | null): boolean {
  return directory.sharedProjectOf(task) === undefined || isLead(task, userId);
}

/**
 * The sprint card's lists: Your tasks, All tasks, then one per context
 * (each Workspace and Area on Home, each filed space and "Not in a
 * project" on an Area, each Project in a Workspace, each program in a
 * Project). Contexts with nothing due are left out. When Your tasks or
 * All tasks has nothing due, it shows its top open tasks by priority, in
 * the List view's order, so the sprint is never empty while there's work.
 */
export function sprintLists(tasks: Task[], scope: DashboardScope, directory: TaskDirectory, userId: string | null, today: string = localToday()): SprintList[] {
  const sprint = sprintTasks(tasks, directory, today);
  const byPriority = (list: SprintList, of: Task[]): SprintList => {
    if (list.tasks.length > 0) return list;
    const top = sortForList(of.filter((task) => !task.completed), directory, today).slice(0, PRIORITY_FILL);
    return top.length ? { ...list, tasks: top, byPriority: true } : list;
  };
  const contexts: SprintList[] =
    scope.kind === "home"
      ? [
          ...directory.workspacesByName().map((workspace) => contextList(sprint, { kind: "workspace", id: workspace.id }, workspace.name, directory)),
          ...directory.areasByName().map((area) => contextList(sprint, { kind: "area", id: area.id }, area.name, directory)),
        ]
      : scope.kind === "area"
        ? areaParts(scope.id, directory).map((part) => ({ key: part.key, label: part.label, tasks: sprint.filter(part.matches) }))
        : scope.kind === "workspace"
          ? directory.projectsInWorkspace(scope.id).map((project) => contextList(sprint, { kind: "project", id: project.id }, project.name, directory))
          : scope.programs.map((program) => ({ key: `program/${program.id}`, label: program.name, tasks: sprint.filter((task) => task.programId === program.id) }));
  const yours = (task: Task) => isYours(task, directory, userId);
  return [
    byPriority({ key: "yours", label: "Your tasks", tasks: sprint.filter(yours) }, tasks.filter(yours)),
    byPriority({ key: "all", label: "All tasks", tasks: sprint }, tasks),
    ...contexts.filter((list) => list.tasks.length > 0),
  ];
}

function contextList(sprint: Task[], filter: TaskFilter, label: string, directory: TaskDirectory): SprintList {
  return { key: filterKey(filter), label, tasks: sprint.filter((task) => matchesFilter(task, filter, directory)) };
}

/** The Next card's task: the first one due today. */
export function nextTask(tasks: Task[], today: string = localToday()): Task | undefined {
  return tasks.find((task) => task.deadline?.slice(0, 10) === today);
}

/* Areas, workspaces and projects. */

export interface SpaceItem {
  kind: "area" | "workspace" | "project";
  id: string;
  name: string;
  /** "Area", "Workspace", "Project in Studio" or "Project". */
  detail: string;
  levelId: string | null;
  openCount: number;
}

export interface LadderGroup {
  /** Null for the "No level" group. */
  levelId: string | null;
  name: string;
  /** 1 for the first level; null for "No level". */
  position: number | null;
  items: SpaceItem[];
}

/**
 * Every Area, Workspace and project, with its ladder level and open task
 * count. An Area's level is its default; a Workspace's or project's is the
 * person's own placement, and otherwise a project's first Area's.
 */
export function spaceItems(tasks: Task[], directory: TaskDirectory): SpaceItem[] {
  const open = tasks.filter((task) => !task.completed);
  const count = (filter: TaskFilter) => open.filter((task) => matchesFilter(task, filter, directory)).length;
  const areaItem = (area: Area): SpaceItem => ({ kind: "area", id: area.id, name: area.name, detail: "Area", levelId: area.defaultPriorityLevelId, openCount: count({ kind: "area", id: area.id }) });
  const workspaceItem = (workspace: Workspace): SpaceItem => ({
    kind: "workspace",
    id: workspace.id,
    name: workspace.name,
    detail: "Workspace",
    levelId: workspace.priorityLevelId,
    openCount: count({ kind: "workspace", id: workspace.id }),
  });
  const projectItem = (project: Project): SpaceItem => {
    const workspace = project.workspaceId ? directory.workspace(project.workspaceId) : undefined;
    const firstArea = project.areaIds.map((id) => directory.area(id)).find(Boolean);
    return {
      kind: "project",
      id: project.id,
      name: project.name,
      detail: workspace ? `Project in ${workspace.name}` : "Project",
      levelId: project.priorityLevelId ?? firstArea?.defaultPriorityLevelId ?? null,
      openCount: count({ kind: "project", id: project.id }),
    };
  };
  return [...directory.areasByName().map(areaItem), ...directory.workspacesByName().map(workspaceItem), ...directory.projectsByName().map(projectItem)];
}

/** Ladder order: every level, most basic needs first, then "No level" when anything has none. */
export function ladderGroups(items: SpaceItem[], directory: TaskDirectory): LadderGroup[] {
  const levels = directory.levelsByUrgency();
  const known = new Set(levels.map((level) => level.id));
  const groups: LadderGroup[] = levels.map((level, index) => ({ levelId: level.id, name: level.name, position: index + 1, items: items.filter((item) => item.levelId === level.id) }));
  const unplaced = items.filter((item) => !item.levelId || !known.has(item.levelId));
  return unplaced.length ? [...groups, { levelId: null, name: "No level", position: null, items: unplaced }] : groups;
}

/**
 * The spaces menu's ladder order (wireframes): spaces with no level first,
 * for a callout, then only the levels that have spaces, and one line
 * naming the empty ones ("Nothing on Safety or Esteem yet.", or null).
 */
export function ladderLayout(items: SpaceItem[], directory: TaskDirectory): { unplaced: SpaceItem[]; levels: LadderGroup[]; emptyLine: string | null } {
  const groups = ladderGroups(items, directory);
  const levels = groups.filter((group) => group.levelId !== null);
  const empty = levels.filter((group) => group.items.length === 0).map((group) => group.name);
  return {
    unplaced: groups.find((group) => group.levelId === null)?.items ?? [],
    levels: levels.filter((group) => group.items.length > 0),
    emptyLine: empty.length ? `Nothing on ${empty.length === 1 ? empty[0] : `${empty.slice(0, -1).join(", ")} or ${empty.at(-1)}`} yet.` : null,
  };
}

/** Most used: one list, most visited first (visits by filterKey, counted on each device). */
export function spacesByMostUsed(items: SpaceItem[], visits: Record<string, number>): SpaceItem[] {
  const byKey = new Map(items.map((item) => [filterKey(item), item]));
  return byMostVisited(items.map(({ kind, id }) => ({ kind, id })), visits).map((filter) => byKey.get(filterKey(filter)) as SpaceItem);
}

/* Open questions. */

/** A question What's Next asks about a task. */
export type TaskQuestion =
  | { kind: "filing"; task: Task }
  | { kind: "unfiled"; task: Task }
  | { kind: "cost"; task: Task }
  | { kind: "overdue"; task: Task }
  | { kind: "stale"; task: Task };

/**
 * What's Next's questions about the scope's tasks: filing guesses to
 * confirm, personal tasks with no project or Area (where do they go?),
 * tasks whose cost is marked unknown (how much?), overdue tasks (reassign or move), and tasks no one has changed in
 * STALE_DAYS (keep or remove). Each task is asked about once. `costs`
 * false leaves out the cost questions, while budgets are in preview.
 */
export interface QuestionOptions {
  /** Whether to ask what unknown costs will be (default true). */
  costs?: boolean;
}

export function taskQuestions(tasks: Task[], today: string = localToday(), { costs = true }: QuestionOptions = {}): TaskQuestion[] {
  const open = tasks.filter((task) => !task.completed);
  const asked = new Set<string>();
  const once = <Q extends TaskQuestion>(questions: Q[]) => questions.filter(({ task }) => !asked.has(task.id) && asked.add(task.id));
  const staleBefore = addDays(today, -STALE_DAYS);
  return [
    ...once(tasksToCheck(open).map((task) => ({ kind: "filing" as const, task }))),
    ...once(open.filter((task) => !task.projectId && task.areaIds.length === 0).map((task) => ({ kind: "unfiled" as const, task }))),
    ...once(open.filter((task) => costs && task.costUnknown).map((task) => ({ kind: "cost" as const, task }))),
    ...once(open.filter((task) => task.deadline !== null && task.deadline.slice(0, 10) < today).map((task) => ({ kind: "overdue" as const, task }))),
    ...once(open.filter((task) => task.updatedAt !== null && task.updatedAt.slice(0, 10) < staleBefore).map((task) => ({ kind: "stale" as const, task }))),
  ];
}

/* Project and program cards. */

export interface Progress {
  done: number;
  total: number;
  overdue: number;
  /** The nearest deadline of an open task, YYYY-MM-DD. */
  nextDue: string | null;
}

export function progressOf(tasks: Task[], today: string = localToday()): Progress {
  const open = tasks.filter((task) => !task.completed);
  const deadlines = open.map((task) => task.deadline?.slice(0, 10)).filter((deadline): deadline is string => Boolean(deadline));
  return {
    done: tasks.length - open.length,
    total: tasks.length,
    overdue: deadlines.filter((deadline) => deadline < today).length,
    nextDue: deadlines.filter((deadline) => deadline >= today).sort()[0] ?? null,
  };
}

/** "today", "tomorrow" or "Dec 22", for a card's next due date. */
export function whenDue(date: string, today: string = localToday()): string {
  const label = dayLabel(date, today);
  return label === "Today" || label === "Tomorrow" ? label.toLowerCase() : label.replace(/^\w+, /, "");
}

/** A tracker a dashboard reads, for its programs and open questions. */
export interface DashboardTracker {
  space: { kind: "project" | "workspace"; id: string };
  name: string;
  rows: TrackerRow[];
}

export interface Program {
  id: string;
  name: string;
}

/** A Project's programs: its tracker's Programs rows. */
export function programsOf(tracker: DashboardTracker | undefined): Program[] {
  return (tracker?.rows ?? []).filter((row) => row.tab === "programs").map((row) => ({ id: row.id, name: row.cells.name ?? "Program" }));
}

/**
 * The trackers a dashboard reads, for programs and open questions: every
 * shared Project's on Home, a Workspace's own and its Projects', a shared
 * Project's own. Only those whose Programs the person's role can see.
 */
export function trackerSpaces(of: { kind: "home" } | { kind: "area" | "workspace" | "project"; id: string }, directory: TaskDirectory): Omit<DashboardTracker, "rows">[] {
  const project = of.kind === "project" ? directory.project(of.id) : undefined;
  // An Area reads the trackers of what's filed under it: its Workspaces (and their Projects listed with them) and its shared projects.
  const filed = of.kind === "area" ? directory.filedInArea(of.id) : undefined;
  const workspaces = filed ? filed.workspaces : of.kind === "workspace" ? [directory.workspace(of.id)].filter((each) => each !== undefined) : [];
  const projects =
    of.kind === "home"
      ? directory.projectsByName().filter((each) => each.shared)
      : filed
        ? [...workspaces.flatMap((workspace) => directory.projectsListedInWorkspace(workspace.id)), ...filed.projects.filter((each) => each.shared)]
        : of.kind === "workspace"
          ? directory.projectsInWorkspace(of.id)
          : project?.shared
            ? [project]
            : [];
  const visible = projects.filter((each) => each.role && can(each.role, "programs", "view")).map((each) => ({ space: { kind: "project" as const, id: each.id }, name: each.name }));
  return [...workspaces.map((workspace) => ({ space: { kind: "workspace" as const, id: workspace.id }, name: workspace.name })), ...visible];
}

/** Where a sprint row's task sits: its program on a Project; the Area and its project on an Area ("Legal · Divorce"); elsewhere its project, or its Areas. */
export function contextOf(task: Task, scope: DashboardScope, directory: TaskDirectory): string {
  if (scope.kind === "project") return scope.programs.find((program) => program.id === task.programId)?.name ?? directory.project(scope.id)?.name ?? "";
  if (scope.kind === "area") return [directory.area(scope.id)?.name, directory.projectName(task)].filter(Boolean).join(" · ");
  return directory.projectName(task) ?? (directory.areaNames(task).join(", ") || "Not filed");
}

/** The Project's tracker, among those loaded. */
export function trackerOf(trackers: DashboardTracker[], projectId: string | undefined): DashboardTracker | undefined {
  return trackers.find((tracker) => tracker.space.kind === "project" && tracker.space.id === projectId);
}

export interface ProjectCard {
  key: string;
  name: string;
  /** "Studio", "Project", "Program", "Workspace · filed under Legal". */
  detail: string;
  progress: Progress;
  openQuestions: number;
  /** The space whose dashboard it opens (a program's opens its Project). */
  opens: { kind: "project" | "workspace"; id: string };
}

/** Projects on Home (those with open tasks) and a Workspace (all of them); programs on a Project, most open questions first. */
export function projectCards(scope: DashboardScope, tasks: Task[], trackers: DashboardTracker[], directory: TaskDirectory, today: string = localToday()): ProjectCard[] {
  if (scope.kind === "project") {
    const rows = trackerOf(trackers, scope.id)?.rows ?? [];
    // Programs with the most open questions first, as the wireframes' table has them.
    return scope.programs
      .map((program) => ({
        key: program.id,
        name: program.name,
        detail: "Program",
        progress: progressOf(tasks.filter((task) => task.programId === program.id), today),
        openQuestions: openQuestions(rows.filter((row) => row.id === program.id)).length,
        opens: { kind: "project" as const, id: scope.id },
      }))
      .sort((a, b) => b.openQuestions - a.openQuestions || a.name.localeCompare(b.name));
  }
  if (scope.kind === "area") return areaCards(scope.id, tasks, trackers, directory, today);
  const projects = scope.kind === "workspace" ? directory.projectsInWorkspace(scope.id) : directory.projectsByName();
  return projects
    .map((project) => {
      const workspace = project.workspaceId ? directory.workspace(project.workspaceId) : undefined;
      return {
        key: project.id,
        name: project.name,
        detail: scope.kind === "workspace" ? "Project" : (workspace?.name ?? (project.shared ? "Shared project" : "Project")),
        progress: progressOf(tasks.filter((task) => task.projectId === project.id), today),
        openQuestions: openQuestions(trackerOf(trackers, project.id)?.rows ?? []).length,
        opens: { kind: "project" as const, id: project.id },
      };
    })
    .filter((card) => scope.kind === "workspace" || card.progress.total > card.progress.done);
}

/** An Area's "In" cards: one for each Workspace and project filed under it, all of them, Workspaces first. */
function areaCards(areaId: string, tasks: Task[], trackers: DashboardTracker[], directory: TaskDirectory, today: string): ProjectCard[] {
  const filedUnder = `filed under ${directory.area(areaId)?.name ?? "this Area"}`;
  const questionsIn = (spaces: { kind: "project" | "workspace"; id: string }[]) =>
    trackers.filter((tracker) => spaces.some((space) => space.kind === tracker.space.kind && space.id === tracker.space.id)).reduce((count, tracker) => count + openQuestions(tracker.rows).length, 0);
  const { workspaces, projects } = directory.filedInArea(areaId);
  return [
    ...workspaces.map((workspace) => {
      const listed = directory.projectsListedInWorkspace(workspace.id);
      return {
        key: `workspace/${workspace.id}`,
        name: workspace.name,
        detail: `Workspace · ${filedUnder}`,
        progress: progressOf(tasks.filter((task) => listed.some((project) => project.id === task.projectId)), today),
        openQuestions: questionsIn([{ kind: "workspace", id: workspace.id }, ...listed.map((project) => ({ kind: "project" as const, id: project.id }))]),
        opens: { kind: "workspace" as const, id: workspace.id },
      };
    }),
    ...projects.map((project) => ({
      key: `project/${project.id}`,
      name: project.name,
      detail: `${project.shared ? "Shared project" : "Project"} · ${filedUnder}`,
      progress: progressOf(tasks.filter((task) => task.projectId === project.id), today),
      openQuestions: questionsIn([{ kind: "project", id: project.id }]),
      opens: { kind: "project" as const, id: project.id },
    })),
  ];
}

export type DashboardQuestion = { kind: "task"; question: TaskQuestion } | { kind: "tracker"; space: DashboardTracker["space"]; question: OpenQuestion };

/** What What's Next asks about a task, as one sentence. */
export function taskQuestionText(question: TaskQuestion, directory: TaskDirectory): string {
  const { task } = question;
  switch (question.kind) {
    case "filing":
      return `I filed “${task.name}” under ${directory.filedUnder(task) || "nothing yet"}. Is that right?`;
    case "unfiled":
      return `“${task.name}” has no project. Where does it go?`;
    case "cost":
      return `How much will “${task.name}” cost?`;
    case "overdue":
      return `“${task.name}” is overdue. What should happen to it?`;
    case "stale":
      return `Nobody has touched “${task.name}” in three weeks. Is it still happening?`;
  }
}

export interface QuestionGroup {
  key: string;
  label: string;
  questions: DashboardQuestion[];
}

/** What's Next's questions first, then one group per tracker ("From the project" on a Project); empty groups left out. */
export function questionGroups(scope: DashboardScope, tasks: Task[], trackers: DashboardTracker[], today: string = localToday(), options: QuestionOptions = {}): QuestionGroup[] {
  const groups: QuestionGroup[] = [
    { key: "whats-next", label: "From What\u2019s Next", questions: taskQuestions(tasks, today, options).map((question) => ({ kind: "task" as const, question })) },
    ...trackers.map((tracker) => ({
      key: `${tracker.space.kind}/${tracker.space.id}`,
      label: scope.kind === "project" ? "From the project" : tracker.name,
      questions: openQuestions(tracker.rows).map((question) => ({ kind: "tracker" as const, space: tracker.space, question })),
    })),
  ];
  return groups.filter((group) => group.questions.length > 0);
}

/** A tracker row's client answer with a typed answer to one of its questions added. */
export function withAnswer(row: TrackerRow | undefined, question: OpenQuestion, answer: string): string {
  const line = `${question.column}: ${answer}`;
  return row?.clientAnswer ? `${row.clientAnswer}\n${line}` : line;
}

/* Budget preview. */

/** The expense line most over its budget, if any is. */
export function mostOver(placed: PlacedBudgetLine[]): PlacedBudgetLine | undefined {
  const overBy = (line: PlacedBudgetLine) => (line.actual ?? 0) - line.budgeted;
  return placed.filter((line) => line.kind === "expense" && overBy(line) > 0).sort((a, b) => overBy(b) - overBy(a))[0];
}

/* The Budget page's scopes. */

export interface BudgetScopeChoice {
  scope: { kind: "workspace" | "project" | "area"; id: string };
  name: string;
  canEdit: boolean;
}

/**
 * Every space whose budget the person can see, as the Budget page's chips:
 * each Workspace followed by its Projects, other projects, then Areas.
 */
export function budgetScopes(directory: TaskDirectory): BudgetScopeChoice[] {
  // A personal space has no role: it's the person's own.
  const sees = (role: ProjectRole | null) => role === null || can(role, "budget", "view");
  const edits = (role: ProjectRole | null) => role === null || can(role, "budget", "edit");
  const projectChoice = (project: Project): BudgetScopeChoice => ({ scope: { kind: "project", id: project.id }, name: project.name, canEdit: edits(project.role) });
  return [
    ...directory.workspacesByName().flatMap((workspace) => [
      ...(sees(workspace.role) ? [{ scope: { kind: "workspace" as const, id: workspace.id }, name: workspace.name, canEdit: edits(workspace.role) }] : []),
      ...directory.projectsInWorkspace(workspace.id).filter((project) => sees(project.role)).map(projectChoice),
    ]),
    ...directory.projectsByName().filter((project) => !project.workspaceId && sees(project.role)).map(projectChoice),
    ...directory.areasByName().map((area) => ({ scope: { kind: "area" as const, id: area.id }, name: area.name, canEdit: true })),
  ];
}
