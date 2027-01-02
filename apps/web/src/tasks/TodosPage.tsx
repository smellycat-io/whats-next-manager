import { useEffect, useMemo, useState } from "react";
import type { DriveSpace } from "life-dashboard-api-client";
import type { Task, TaskInput, TaskStatus } from "life-dashboard-shared-types";
import { DeskNamesContext, useDesksOf, useEpics, useSprintPlaces } from "life-dashboard-app-hooks";
import { api } from "../api";
import { DashboardPage } from "../budget/DashboardPage";
import { BudgetView } from "../budget/ComingSoon";
import { QuestionsPage } from "../dashboard/QuestionsPage";
import { DeadlinesPage } from "../deadlines/DeadlinesPage";
import { DeskPage } from "../desks/DeskPage";
import { EpicPage } from "../epics/EpicPage";
import { EpicsSection } from "../epics/EpicsSection";
import { useProgramsOf } from "../budget/useProgramsOf";
import { DrivePage } from "../drive/DrivePage";
import { chatHash } from "../chat/chat-hash";
import { ViewSwitch } from "../layout/ViewSwitch";
import { ManagerPage } from "../manager/ManagerPage";
import { StartMeetingButton } from "../meetings/StartMeetingButton";
import { TrackerPage } from "../tracker/TrackerPage";
import { usePreview } from "../previews/Previews";
import { accessFor } from "../projects/access";
import { AreaPanel } from "../projects/AreaPanel";
import { ProjectPanel } from "../projects/ProjectPanel";
import { WorkspacePanel } from "../projects/WorkspacePanel";
import { AddTaskForm } from "./AddTaskForm";
import { FilingCheck } from "./FilingCheck";
import { filterTitle, hashFor, matchesFilter, type TaskFilter } from "./filter";
import { ArchiveView } from "./ArchiveView";
import { DoneSection } from "./DoneSection";
import { PeopleSwitch } from "./PeopleSwitch";
import { SprintFooter, SprintList } from "./SprintList";
import { SprintsPage } from "../sprints/SprintsPage";
import { KanbanBoard } from "./KanbanBoard";
import { EVERYONE, type ListGrouping, SPRINT_GROUPING, TASK_GROUPINGS, areaParts, currentSprint, deskNamesOf, deskSpacesOfPage, doneBetween, doneLately, type DropTarget, filterKey, followsManualOrder, involvedTasks, ledByChoice, localToday, ownDesks, matchesSearch, matchSummary, personChoices, searchWords, placeTask, sortTasks, sprintAnchorOf, statusChange, type TaskGrouping, type TaskSort, waitingLookup, withManualOrder, EPIC_GROUPING, epicPlaceKey, epicsIn, inSharedOrder, notInAnEpic, WORDS, capitalized } from "life-dashboard-task-rules";
import { TaskControls } from "./TaskControls";
import { TaskGroup, TaskList } from "./TaskList";
import { useHeldOrder } from "./useHeldOrder";
import { useTaskOrders } from "./useTaskOrders";
import { useTeamSpots } from "./useTeamSpots";
import { DeadlinePopup } from "./DeadlinePopup";
import { SprintPlanning } from "../sprints/SprintPlanning";
import { TaskPanel } from "./TaskPanel";
import type { TasksState } from "./useTasks";
import { Heading } from "../layout/Heading";

type View = "dashboard" | "list" | "kanban" | "sprints" | "deadlines" | "tracker" | "questions" | "chat" | "budget" | "documents" | "manager";

const VIEW_LABELS: Record<View, string> = {
  dashboard: "Dashboard",
  list: "List",
  kanban: WORDS.board,
  sprints: "Sprints",
  deadlines: "Deadlines",
  tracker: "Tracker",
  questions: "Questions",
  chat: "Chat",
  budget: "Budget",
  documents: "Documents",
  manager: "Manager",
};

interface TodosPageProps {
  tasksState: TasksState;
  /** Narrows the views to one Area or project; the form and task panel still see every task. */
  filter: TaskFilter;
  /** On a desk's page (DESKS.md): the desk, shown in place of the space's views. */
  deskId?: string | null;
  /** On an epic's page (EPICS.md): the epic, shown in place of its Workspace's views. */
  epicId?: string | null;
  currentUserId: string | null;
}

/** The To-Dos tab: add tasks, switch between List and Kanban, open one for its progress. */
export function TodosPage({ tasksState, filter, deskId = null, epicId = null, currentUserId }: TodosPageProps) {
  const { tasks, allTasks, directory, loading, error, addTask, updateTask, removeTask, createProject, showProject, showWorkspace, showArea, refresh, offerUndo } = tasksState;
  const budgetOn = usePreview("budget");
  const [view, setView] = useState<View>("kanban");
  const [adding, setAdding] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // List and Kanban's controls (ARCHITECTURE.md, To-Dos view switcher): Sort by and Group by stay as you move between pages; Show is the page's own.
  const [sort, setSort] = useState<TaskSort>("priority");
  const taskOrders = useTaskOrders();
  const [grouping, setGrouping] = useState<TaskGrouping>("project");
  // A Workspace Project's List groups by sprint unless another is picked there (LIST.md).
  const [sprintGrouping, setSprintGrouping] = useState<ListGrouping>(SPRINT_GROUPING.key);
  // A Workspace Project's List shows its tasks or its epics (LIST.md, The page, top to bottom).
  const [listSide, setListSide] = useState<"tasks" | "epics">("tasks");
  const [showKey, setShowKey] = useState("");
  // The sprint being planned on this page's List, if any (SPRINT-PLANNING.md).
  const [planning, setPlanning] = useState<string | null>(null);
  // The people switch, on a Workspace Project's List and Kanban (LIST.md, People switch).
  const [person, setPerson] = useState(EVERYONE);
  // The search box narrows List and Kanban; like Show, it's the page's own.
  const [query, setQuery] = useState("");
  // Kanban's archive, opened from its Done column.
  const [archiveOpen, setArchiveOpen] = useState(false);
  // A settings panel belongs to the page it was opened on.
  const page = hashFor(filter);
  useEffect(() => {
    setPlanning(null);
    setListSide("tasks");
  }, [page]);
  useEffect(() => {
    setSettingsOpen(false);
    setShowKey("");
    setQuery("");
    setPerson(EVERYONE);
    setArchiveOpen(false);
  }, [page]);
  // Only a space's page has Documents and a manager; leaving one goes back to its tasks.
  const space: DriveSpace | null = filter.kind === "area" || filter.kind === "project" || filter.kind === "workspace" ? { kind: filter.kind, id: filter.id } : null;
  // A desk's page shows in place of its Workspace's or project's views (DESKS.md).
  const deskSpace = filter.kind === "project" || filter.kind === "workspace" ? { kind: filter.kind, id: filter.id } : null;
  // The desks its tasks can be on, for Show, Group by and rows (DESKS.md, List and Kanban).
  const pageDesks = useDesksOf(api, deskSpace ? deskSpacesOfPage(deskSpace, directory) : []);
  const deskNames = useMemo(() => deskNamesOf(pageDesks), [pageDesks]);
  const deskParts = deskSpace ? ownDesks(pageDesks, deskSpace).map((desk) => ({ key: `desk:${desk.id}`, label: `${desk.name} desk`, matches: (task: Task) => task.deskId === desk.id })) : [];
  // The project or Workspace being viewed, if the page is narrowed to one.
  const project = filter.kind === "project" ? directory.project(filter.id) : undefined;
  const workspace = filter.kind === "workspace" ? directory.workspace(filter.id) : undefined;
  const workspaceOfProject = project?.workspaceId ? directory.workspace(project.workspaceId) : undefined;
  // A Workspace Project's epics, or the Workspace's own (no project), above the List (EPICS.md).
  const epicsHere = project?.shared && project.workspaceId
    ? { workspaceId: project.workspaceId, place: { kind: "project" as const, id: project.id }, newEpic: { projectId: project.id, deskId: null } }
    : workspace
      ? { workspaceId: workspace.id, place: { kind: "workspace" as const }, newEpic: { projectId: null, deskId: null } }
      : null;
  const projectEpics = useEpics(api, project?.shared && workspaceOfProject ? workspaceOfProject.id : null);
  const epicOrder = project
    ? inSharedOrder(
        epicsIn(projectEpics.epics ?? [], { kind: "project", id: project.id }).filter((epic) => epic.status === "Open"),
        projectEpics.orders[epicPlaceKey({ kind: "project", id: project.id })],
      )
    : [];
  const area = filter.kind === "area" ? directory.area(filter.id) : undefined;
  // A shared Project's programs (its tracker's Programs rows), for Show (DESKS.md, List and Kanban).
  const programParts = useProgramsOf(project?.shared ? project.id : null).map((row) => ({
    key: `program:${row.id}`,
    label: `${row.cells.name || "Untitled"} program`,
    matches: (task: Task) => task.programId === row.id,
  }));
  // A Workspace and its shared Projects have a project tracker (TRACKER.md), which their pages open on.
  const hasTracker = Boolean(workspace || project?.shared);
  // What the caller's role allows here, by section (PERMISSIONS.md); their own spaces allow everything.
  const may = accessFor(workspace ? workspace.role : project?.shared ? project.role : null);
  // The Workspace whose #general this page's Chat opens: its own, or its project's (CHAT.md, Dashboards).
  const chatWorkspaceId = workspace?.id ?? project?.workspaceId ?? null;
  // The page's views, in the wireframes' order (BUDGETS.md, Dashboards).
  const views = (
    [
      ["dashboard", space !== null],
      ["list", true],
      ["kanban", true],
      ["sprints", workspace !== undefined],
      ["deadlines", space !== null],
      ["tracker", hasTracker && space !== null],
      ["questions", Boolean(workspace || project || area)],
      ["chat", chatWorkspaceId !== null],
      ["budget", space !== null && may("budget", "view")],
      ["documents", space !== null],
      ["manager", space !== null && may("manager", "view")],
    ] as const
  ).flatMap(([each, shown]) => (shown ? [{ view: each, label: VIEW_LABELS[each] }] : []));
  // A Workspace's, a project's and an Area's page open on its dashboard (BUDGETS.md, Dashboards; AREAS.md), once it has loaded.
  const opensOnDashboard = Boolean(workspace || project || area);
  useEffect(() => {
    if (opensOnDashboard) setView("dashboard");
    else setView((current) => (views.some((each) => each.view === current) ? current : "kanban"));
  }, [page, hasTracker, opensOnDashboard]);
  // A shared Project's or Workspace's page shows all its tasks, by
  // in-project priority with no one's ladder (COLLABORATION.md); every
  // other view shows the user's own.
  const shownTasks =
    project?.shared || workspace
      ? allTasks.filter((task) => matchesFilter(task, filter, directory, currentUserId)).map((task) => ({ ...task, priorityLevelId: null }))
      : tasks.filter((task) => matchesFilter(task, filter, directory, currentUserId));
  const selectedTask = allTasks.find((task) => task.id === selectedTaskId) ?? null;
  // A Workspace's tasks are added on one of its Projects' pages.
  // On a Workspace page a task goes into one of its Projects, picked in the form.
  const workspaceProjects = workspace ? directory.projectsInWorkspace(workspace.id).filter((candidate) => accessFor(candidate.role)("tasks", "edit")) : undefined;
  const canAdd = workspace ? (workspaceProjects?.length ?? 0) > 0 : may("tasks", "edit");
  // The view showing: the one chosen while this page has it, otherwise Kanban.
  const showing: View = views.some((each) => each.view === view) ? view : "kanban";
  const onTasks = showing === "list" || showing === "kanban";
  // The archive closes as you switch views.
  useEffect(() => setArchiveOpen(false), [showing]);
  const projectPanelOpen = settingsOpen && project !== undefined;
  const workspacePanelOpen = settingsOpen && workspace !== undefined;
  const areaPanelOpen = settingsOpen && area !== undefined;

  // Chat is its own page: the Workspace's #general.
  function openView(next: View) {
    if (next === "chat" && chatWorkspaceId) window.location.hash = chatHash(chatWorkspaceId);
    else setView(next);
  }

  const moveTask = (taskId: string, status: TaskStatus) => void updateTask(taskId, statusChange(status));
  // One side panel at a time: opening a task closes the project's settings, and the other way round.
  const selectTask = (taskId: string | null) => {
    setSelectedTaskId(taskId);
    if (taskId) setSettingsOpen(false);
  };
  // Show narrows a Workspace's List and Kanban to one of its Projects or its own desks, a project's to one of its desks or programs (DESKS.md), and an Area's to a space filed under it or its own tasks (AREAS.md).
  const projectParts = [...deskParts, ...programParts];
  const showParts = workspace
    ? [...directory.projectsInWorkspace(workspace.id).map(({ id, name }) => ({ key: id, label: name, matches: (task: Task) => task.projectId === id })), ...deskParts]
    : area
      ? areaParts(area.id, directory)
      : projectParts.length > 0
        ? projectParts
        : undefined;
  const showOptions = showParts && [{ id: "", label: `All of ${filterTitle(filter, directory)}` }, ...showParts.map(({ key, label }) => ({ id: key, label }))];
  const shownPart = showParts?.find((part) => part.key === showKey);
  // What Show, the search and the people switch leave of a task list.
  const shows = (task: Task) => (!shownPart || shownPart.matches(task)) && matchesSearch(task, query, directory) && ledByChoice(task, person);
  // A Workspace Project's places, in the team's order (LIST.md).
  const places = useSprintPlaces(api, project, workspaceOfProject, shownTasks, shows, { moverId: currentUserId, afterMove: refresh, offerUndo });
  // Group by Desk where the page has desks; elsewhere it falls back to Project. A Workspace Project's List offers Sprint first and no Project.
  const withDesks = TASK_GROUPINGS.filter((option) => option.key !== "desk" || pageDesks.length > 0);
  const groupings = places ? [SPRINT_GROUPING, EPIC_GROUPING, ...withDesks.filter((option) => option.key !== "project")] : withDesks;
  const shownGrouping: ListGrouping = places ? sprintGrouping : withDesks.some((option) => option.key === grouping) ? grouping : "project";
  const bySprint = places !== null && shownGrouping === SPRINT_GROUPING.key;
  // Your own order for this list beats the default one, except grouped by person or on another sort (ARCHITECTURE.md, Reordering by hand).
  const listKey = filterKey(filter);
  const reorderable = followsManualOrder(sort, showing === "list" ? shownGrouping : null) && !places;
  const yourOrder = reorderable ? taskOrders.orders[listKey] : undefined;
  const teamSpots = useTeamSpots(filter.kind === "mine" && reorderable, shownTasks, directory);
  const inOrder = (list: Task[]) => teamSpots.fill(withManualOrder(sortTasks(list, sort, directory), yourOrder));
  const sortedTasks = useHeldOrder(
    inOrder(shownTasks.filter(shows)),
    selectedTaskId !== null,
    [page, sort, showKey, query, yourOrder?.join(",")].join("|"),
  );
  // A drag places the task among the whole list, Show and search aside, and every task in it gets a place.
  const reorder = (taskId: string, target: DropTarget) => {
    const inList = inOrder(shownTasks);
    void taskOrders.saveOrder(listKey, placeTask(inList.map((task) => task.id), taskId, target));
    teamSpots.follow(inList, taskId, target);
  };
  const searching = searchWords(query).length > 0;
  const openTasks = sortedTasks.filter((task) => !task.completed);
  // My tasks lists those you lead; the ones you're only Involved in are their own box below (COLLABORATION.md, Task people).
  const involved = filter.kind === "mine" ? sortTasks(involvedTasks(tasks, currentUserId).filter((task) => matchesSearch(task, query, directory)), sort, directory) : [];
  const setPriority = (taskId: string, importance: number | null) => void updateTask(taskId, { importance });
  const today = localToday();
  const viewProps = { directory, today, selectedTaskId, onSelect: selectTask, onPriority: setPriority };
  // What was done lately, under the List: this sprint on a Workspace and its Projects, the last 14 days elsewhere (LIST.md).
  const workspaceSprint = workspace && currentSprint(sprintAnchorOf(workspace), today).sprint;
  const doneUnderList = places
    ? { name: "Done this sprint", tasks: places.shown.done }
    : workspaceSprint
      ? { name: "Done this sprint", tasks: doneBetween(sortedTasks, workspaceSprint.start, workspaceSprint.end) }
      : { name: "Done in the last 14 days", tasks: doneLately(sortedTasks, today) };
  const canEditHere = may("tasks", "edit");
  const sprintListProps = places && { ...viewProps, places, allTasks, searching: searchWords(query).length > 0, canEdit: canEditHere, onUpdate: (taskId: string, fields: TaskInput) => void updateTask(taskId, fields), onComplete: (taskId: string) => moveTask(taskId, "Done"), onPlan: setPlanning };

  return (
    <DeskNamesContext.Provider value={deskNames}>
    <div className={`todos${selectedTask || projectPanelOpen || workspacePanelOpen || areaPanelOpen ? " with-panel" : ""}`}>
      <div className="todos-main">
        {deskSpace && deskId ? (
          <DeskPage
            key={`desk:${deskId}`}
            space={deskSpace}
            deskId={deskId}
            tasksState={tasksState}
            currentUserId={currentUserId}
            onOpenTask={selectTask}
            onOpenDocuments={() => {
              window.location.hash = page;
              setView("documents");
            }}
          />
        ) : workspace && epicId ? (
          <EpicPage key={`epic:${epicId}`} workspaceId={workspace.id} epicId={epicId} tasksState={tasksState} selectedTaskId={selectedTaskId} onOpenTask={selectTask} />
        ) : (
          <>
          <header className="space-header">
            {workspaceOfProject && (
              <p className="breadcrumb">
                <a href={hashFor({ kind: "workspace", id: workspaceOfProject.id })}>{workspaceOfProject.name}</a> / Project
              </p>
            )}
            <div className="space-title">
              <Heading level={1}>{filterTitle(filter, directory)}</Heading>
              {space && <span className="kind-badge">{workspace ? "Workspace" : project?.shared ? "Shared" : project ? "Project" : "Area"}</span>}
              {(project || workspace || area) && (
                <button
                  type="button"
                  className="link-button"
                  aria-expanded={settingsOpen}
                  onClick={() => {
                    setSettingsOpen((open) => !open);
                    setSelectedTaskId(null);
                  }}
                >
                  {workspace ? "Workspace settings" : area ? "Area settings" : "Project settings"}
                </button>
              )}
              {workspace && may("tasks", "edit") && <StartMeetingButton workspaceId={workspace.id} />}
              {project?.workspaceId && may("tasks", "edit") && <StartMeetingButton workspaceId={project.workspaceId} projectId={project.id} />}
            </div>
            <ViewSwitch views={views} current={showing} onChange={openView} />
          </header>
          {onTasks && (
            <TaskControls
              search={{ value: query, onChange: setQuery }}
              show={showOptions ? { options: showOptions, value: showKey, onChange: setShowKey } : undefined}
              grouping={showing === "list" ? { options: groupings, value: shownGrouping, onChange: places ? setSprintGrouping : (next) => setGrouping(next as TaskGrouping) } : undefined}
              sort={bySprint || (places && showing === "kanban") ? undefined : { value: sort, onChange: setSort, label: showing === "list" ? "Sort by" : "Sort cards by" }}
              summary={searching ? matchSummary(showing === "list" ? openTasks.length : sortedTasks.length, query) : showing === "list" && !bySprint ? `${openTasks.length} open task${openTasks.length === 1 ? "" : "s"}` : undefined}
            />
          )}
          {onTasks && places && project && <PeopleSwitch choices={personChoices(directory.membersOf(project.id))} value={person} onChange={setPerson} />}
          {places?.pending && project && <DeadlinePopup key={places.pending.task.id} pending={places.pending} people={directory.membersOf(project.id)} moverId={currentUserId} onAnswer={places.answer} />}
          {!onTasks || !canAdd ? null : adding ? (
            <AddTaskForm
              directory={directory}
              tasks={allTasks}
              sharedProject={project?.shared ? project : undefined}
              projectChoices={workspaceProjects}
              onAdd={async (task, placement) => {
                const added = await addTask(task, placement);
                if (added) setAdding(false);
                return added;
              }}
              onCancel={() => setAdding(false)}
            />
          ) : (
            <button type="button" className="primary add-task-button" onClick={() => setAdding(true)}>
              Add a task
            </button>
          )}
          {error && <p className="status error">{error}</p>}
          {(taskOrders.error ?? teamSpots.error) && <p className="status error">{taskOrders.error ?? teamSpots.error}</p>}
          {onTasks && <FilingCheck tasks={shownTasks} directory={directory} onUpdate={(taskId, fields) => void updateTask(taskId, fields)} />}
          {showing === "dashboard" && space ? (
            <DashboardPage
              key={`dashboard:${page}`}
              of={space}
              tasksState={tasksState}
              currentUserId={currentUserId}
              canSeeBudget={may("budget", "view")}
              onOpenTask={selectTask}
              onOpenChats={() => setView("manager")}
              onOpenQuestions={() => setView("questions")}
              onOpenSprints={() => setView("sprints")}
              onOpenList={(side) => {
                setView("list");
                setListSide(side ?? "tasks");
              }}
              onPlanSprint={
                canEditHere
                  ? (startDate) => {
                      setView("list");
                      setListSide("tasks");
                      setSprintGrouping(SPRINT_GROUPING.key);
                      setPlanning(startDate);
                    }
                  : undefined
              }
              canAddProjects={may("projects", "edit")}
              canAddPrograms={Boolean(project?.shared) && may("programs", "edit")}
            />
          ) : showing === "sprints" && workspace ? (
            <SprintsPage key={`sprints:${page}`} workspace={workspace} tasksState={tasksState} selectedTaskId={selectedTaskId} onOpenTask={selectTask} />
          ) : showing === "deadlines" && space && space.kind !== "home" ? (
            <DeadlinesPage key={`deadlines:${page}`} page={{ kind: space.kind, id: space.id }} tasksState={tasksState} onOpenTask={selectTask} />
          ) : showing === "questions" && space && space.kind !== "home" ? (
            <QuestionsPage
              key={`questions:${page}`}
              of={{ kind: space.kind, id: space.id }}
              tasksState={tasksState}
              spaceName={filterTitle(filter, directory)}
              onOpenTracker={(where) => (where.kind === filter.kind && where.id === space?.id ? setView("tracker") : (window.location.hash = hashFor(where)))}
            />
          ) : showing === "budget" && space ? (
            <BudgetView key={`budget:${page}`} scope={{ kind: space.kind as "workspace" | "project" | "area", id: space.id }} tasksState={tasksState} />
          ) : showing === "tracker" && space ? (
            <TrackerPage
              key={`tracker:${page}`}
              space={space}
              name={filterTitle(filter, directory)}
              canEdit={may("programs", "edit")}
              canSeeBudget={budgetOn && may("budget", "view")}
              canEditBudget={may("budget", "edit")}
              taskProjectId={project?.shared ? project.id : undefined}
              moveProjects={workspace ? directory.projectsInWorkspace(workspace.id) : undefined}
              onTasksMade={() => void refresh()}
            />
          ) : showing === "documents" && space ? (
            <DrivePage key={`documents:${page}`} space={space} canEdit={may("documents", "edit")} />
          ) : showing === "manager" && space ? (
            <ManagerPage
              key={`manager:${page}`}
              space={space}
              shared={Boolean(project?.shared || workspace)}
              canAsk={may("manager", "edit")}
              canChooseModel={may("settings", "edit")}
              currentUserId={currentUserId}
              onChanged={() => void refresh()}
            />
          ) : loading ? (
            <p className="empty">Loading…</p>
          ) : showing === "list" ? (
            <>
            {places && epicsHere && (
              <ViewSwitch
                label={`Tasks or ${WORDS.epics}`}
                views={[
                  { view: "tasks" as const, label: `Tasks ${openTasks.length}` },
                  { view: "epics" as const, label: `${capitalized(WORDS.epics)} ${epicOrder.length}` },
                ]}
                current={listSide}
                onChange={setListSide}
              />
            )}
            {epicsHere && !places && <EpicsSection key={`epics:${page}`} {...epicsHere} tasksState={tasksState} />}
            {places && places.error && <p className="status error">{places.error}</p>}
            {places && epicsHere && listSide === "epics" ? (
              <EpicsSection
                key={`epics:${page}`}
                {...epicsHere}
                tasksState={tasksState}
                side={{
                  notInEpic: notInAnEpic(shownTasks.filter(shows)).length,
                  onShowNotInEpic: () => {
                    setListSide("tasks");
                    setSprintGrouping(EPIC_GROUPING.key);
                  },
                  onOpenTask: selectTask,
                  done: (
                    <div className="task-list">
                      <DoneSection {...viewProps} name="Done this sprint" tasks={places.shown.done} onReopen={canEditHere ? (taskId) => moveTask(taskId, "To Do") : undefined} />
                    </div>
                  ),
                }}
              />
            ) : bySprint && sprintListProps && planning && project && workspaceOfProject ? (
              <SprintPlanning
                key={`planning:${page}:${planning}`}
                places={sprintListProps.places}
                startDate={planning}
                projectId={project.id}
                workspaceId={workspaceOfProject.id}
                people={directory.membersOf(project.id)}
                onUpdate={sprintListProps.onUpdate}
                onOpenTask={selectTask}
                onClose={() => setPlanning(null)}
              />
            ) : bySprint && sprintListProps ? (
              <SprintList key={`sprints:${page}`} {...sprintListProps} />
            ) : (
              <>
                <TaskList {...viewProps} tasks={openTasks} grouping={shownGrouping as TaskGrouping | "epic"} epics={epicOrder} emptyText={searching ? "No open tasks match." : undefined} onComplete={(taskId) => moveTask(taskId, "Done")} onReorder={reorderable ? reorder : undefined} />
                <div className="task-list">
                  <DoneSection {...viewProps} {...doneUnderList} onReopen={(taskId) => moveTask(taskId, "To Do")} />
                </div>
              </>
            )}
            </>
          ) : archiveOpen ? (
            <ArchiveView {...viewProps} tasks={sortedTasks} doneSince={places?.shown.thisSprint.sprint.start} onReopen={(taskId) => moveTask(taskId, "To Do")} onDelete={(taskId) => void removeTask(taskId)} onBack={() => setArchiveOpen(false)} />
          ) : places && sprintListProps ? (
            <KanbanBoard
              {...viewProps}
              tasks={[...places.cards, ...sortedTasks.filter((task) => task.completed)]}
              onMove={moveTask}
              onReorder={canEditHere ? places.reorderCard : undefined}
              onOpenArchive={() => setArchiveOpen(true)}
              sprint={{ doneSince: places.shown.thisSprint.sprint.start, footer: <SprintFooter {...sprintListProps} />, onDropCard: places.dropCard }}
            />
          ) : (
            <KanbanBoard {...viewProps} tasks={sortedTasks} onMove={moveTask} onReorder={reorderable ? reorder : undefined} onOpenArchive={() => setArchiveOpen(true)} />
          )}
          {onTasks && !archiveOpen && involved.length > 0 && (
            <div className="task-list involved-tasks">
              <TaskGroup {...viewProps} name="Involved" tasks={involved} waitingOn={waitingLookup(allTasks)} onComplete={(taskId) => moveTask(taskId, "Done")} />
            </div>
          )}
          </>
        )}
      </div>
      {projectPanelOpen && (
        <ProjectPanel
          key={project.id}
          project={project}
          directory={directory}
          currentUserId={currentUserId}
          onSaved={showProject}
          onMoved={refresh}
          onClose={() => setSettingsOpen(false)}
        />
      )}
      {workspacePanelOpen && (
        <WorkspacePanel
          key={workspace.id}
          workspace={workspace}
          directory={directory}
          currentUserId={currentUserId}
          onSaved={showWorkspace}
          onChanged={refresh}
          onClose={() => setSettingsOpen(false)}
        />
      )}
      {areaPanelOpen && (
        <AreaPanel key={area.id} area={area} directory={directory} onSaved={showArea} onArchived={refresh} onClose={() => setSettingsOpen(false)} />
      )}
      {selectedTask && (
        <TaskPanel
          task={selectedTask}
          tasks={allTasks}
          directory={directory}
          onMove={moveTask}
          onUpdate={updateTask}
          onRefresh={() => void refresh()}
          offerUndo={tasksState.offerUndo}
          onClose={() => setSelectedTaskId(null)}
        />
      )}
    </div>
    </DeskNamesContext.Provider>
  );
}
