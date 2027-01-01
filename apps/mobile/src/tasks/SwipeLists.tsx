import { useMemo, useRef, useState } from "react";
import { FlatList, type NativeScrollEvent, type NativeSyntheticEvent, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import type { Task, TaskInput, TaskStatus } from "life-dashboard-shared-types";
import { byMostVisited, currentSprint, localToday, doneBetween, doneLately, type DropTarget, filterKey, filterTitle, isSameFilter, matchesFilter, matchesSearch, matchSummary, placeTask, searchWords, sortForList, sprintAnchorOf, statusChange, swipeLists, type TaskDirectory, type TaskFilter, withManualOrder } from "life-dashboard-task-rules";
import { colors, spacing } from "../theme";
import { DoneSection } from "./DoneSection";
import { KanbanBoard } from "./KanbanBoard";
import { ProjectSprintPage, type ProjectSprintPageProps } from "./ProjectSprintPage";
import { TaskList } from "./TaskList";
import type { TaskOrdersState } from "./useTaskOrders";
import type { ListVisits } from "./useListVisits";

/** How the To-dos show each list. */
export type TodosView = "list" | "kanban";

// How much of the next list shows at the right edge, hinting there's more to swipe to.
const PEEK = 28;

interface SwipeListsProps {
  tasks: Task[];
  /** Every task the user can see, for a Workspace Project's page, which shows all its tasks. */
  allTasks: Task[];
  directory: TaskDirectory;
  onOpen: (taskId: string) => void;
  onComplete: (task: Task) => void;
  onRefresh: () => Promise<void>;
  /** How often each list was opened on this phone; shared with the dashboards' Most used. */
  listVisits: ListVisits;
  /** The list to open on; the most visited otherwise. */
  startAt?: TaskFilter;
  /** The search box's words; each list shows only its open tasks that match. */
  query: string;
  /** Each list as a List (by sprint on a Workspace Project, by project elsewhere) or a Kanban board. */
  view: TodosView;
  /** The person's own order for each list, and saving a new one. */
  taskOrders: TaskOrdersState;
  /** A Kanban card dropped on another column. */
  onMove: (task: Task, status: TaskStatus) => void;
  /** Any other change, such as answering an open question. */
  onUpdate: (task: Task, fields: TaskInput) => void;
  /** A Workspace Project List's Epics side. */
  epics?: ProjectSprintPageProps["epics"];
}

/**
 * The to-dos as lists to swipe between, most visited first: tabs on top,
 * dots below them, the next list's name, and its edge peeking in.
 */
export function SwipeLists({ tasks, allTasks, directory, onOpen, onComplete, onRefresh, listVisits, startAt, query, view, taskOrders, onMove, onUpdate, epics }: SwipeListsProps) {
  const { width } = useWindowDimensions();
  const pageWidth = width - PEEK;
  const { visits, loaded, recordVisit } = listVisits;
  const pages = useRef<FlatList<TaskFilter>>(null);

  // Ordered once the visits are read, and again only when lists come or go,
  // so a visit never reshuffles the tabs under the user's thumb.
  // A Project opened from its dashboard's List joins the lists while it's open.
  const base = swipeLists(directory);
  const all = startAt && !base.some((list) => isSameFilter(list, startAt)) ? [...base, startAt] : base;
  const listKeys = all.map(filterKey).join("|");
  const lists = useMemo(() => byMostVisited(all, visits), [listKeys, loaded]);
  const [at, setAt] = useState(() => Math.max(0, startAt ? lists.findIndex((list) => isSameFilter(list, startAt)) : 0));
  const current = Math.min(at, lists.length - 1);
  const next = lists[(current + 1) % lists.length];
  const searching = searchWords(query).length > 0;
  const shows = (list: TaskFilter) => (task: Task) => matchesFilter(task, list, directory) && matchesSearch(task, query, directory);
  const openIn = (list: TaskFilter) => tasks.filter((task) => !task.completed && shows(list)(task)).length;
  // A drag places the task among the whole list, search aside, and every task in it gets a place (ARCHITECTURE.md, Reordering by hand).
  const reorderIn = (list: TaskFilter) => (taskId: string, target: DropTarget) => {
    const key = filterKey(list);
    const inList = withManualOrder(sortForList(tasks.filter((task) => matchesFilter(task, list, directory)), directory), taskOrders.orders[key]);
    void taskOrders.saveOrder(key, placeTask(inList.map((task) => task.id), taskId, target));
  };

  // What was done lately, under a List: this sprint on a Workspace, the last 14 days elsewhere (LIST.md).
  function doneUnder(list: TaskFilter) {
    const done = tasks.filter(shows(list));
    const workspace = list.kind === "workspace" ? directory.workspace(list.id) : undefined;
    const sprint = workspace && currentSprint(sprintAnchorOf(workspace), localToday()).sprint;
    return sprint ? { name: "Done this sprint", tasks: doneBetween(done, sprint.start, sprint.end) } : { name: "Done in the last 14 days", tasks: doneLately(done) };
  }
  // A Workspace Project's page shows its List and Kanban by sprint.
  function sprintPageOf(list: TaskFilter) {
    const project = list.kind === "project" ? directory.project(list.id) : undefined;
    const workspace = project?.shared && project.workspaceId ? directory.workspace(project.workspaceId) : undefined;
    return project && workspace ? { project, workspace } : null;
  }

  function show(index: number) {
    if (index !== current) recordVisit(filterKey(lists[index]));
    setAt(index);
  }

  function go(index: number) {
    pages.current?.scrollToOffset({ offset: index * pageWidth, animated: true });
    show(index);
  }

  function settled(event: NativeSyntheticEvent<NativeScrollEvent>) {
    show(Math.round(event.nativeEvent.contentOffset.x / pageWidth));
  }

  if (!loaded) return null;

  return (
    <View style={styles.screen}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
        {lists.map((list, index) => {
          const on = index === current;
          const count = openIn(list);
          return (
            <Pressable
              key={filterKey(list)}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              onPress={() => go(index)}
              style={[styles.tab, on && styles.tabOn]}
            >
              <Text style={[styles.tabLabel, on && styles.tabLabelOn]}>
                {list.kind === "all" ? "All" : filterTitle(list, directory)} <Text style={styles.count}>{count}</Text>
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={styles.dotsRow}>
        <View style={styles.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {lists.map((list, index) => (
            <View key={filterKey(list)} style={[styles.dot, index === current && styles.dotOn]} />
          ))}
        </View>
        {lists.length > 1 && (
          <Pressable accessibilityRole="button" accessibilityLabel={`Next list: ${filterTitle(next, directory)}`} onPress={() => go((current + 1) % lists.length)}>
            <Text style={styles.nextLabel}>{next.kind === "all" ? "All" : filterTitle(next, directory)} ›</Text>
          </Pressable>
        )}
      </View>

      {searching && lists[current] && <Text style={styles.summary}>{matchSummary(openIn(lists[current]), query)}</Text>}

      <FlatList
        ref={pages}
        extraData={[query, view, taskOrders.orders]}
        data={lists}
        keyExtractor={filterKey}
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={pageWidth}
        decelerationRate="fast"
        disableIntervalMomentum
        onMomentumScrollEnd={settled}
        initialScrollIndex={current > 0 ? current : undefined}
        getItemLayout={(_, index) => ({ length: pageWidth, offset: pageWidth * index, index })}
        renderItem={({ item }) => {
          const sprintPage = sprintPageOf(item);
          const done = doneUnder(item);
          return (
          <View style={{ width: pageWidth }}>
            {sprintPage ? (
              <ProjectSprintPage
                {...sprintPage}
                tasks={allTasks}
                directory={directory}
                shows={shows(item)}
                searching={searching}
                view={view}
                onOpen={onOpen}
                onComplete={onComplete}
                onMove={onMove}
                onUpdate={onUpdate}
                onRefresh={onRefresh}
                epics={epics}
              />
            ) : view === "kanban" ? (
              <KanbanBoard tasks={tasks} show={shows(item)} directory={directory} order={taskOrders.orders[filterKey(item)]} onOpen={onOpen} onComplete={onComplete} onMove={onMove} onReorder={reorderIn(item)} />
            ) : (
              <TaskList
                tasks={tasks}
                show={shows(item)}
                emptyText={searching ? `No open tasks match “${query.trim()}” here.` : undefined}
                directory={directory}
                onOpen={onOpen}
                onComplete={onComplete}
                onRefresh={onRefresh}
                order={taskOrders.orders[filterKey(item)]}
                onReorder={reorderIn(item)}
                footer={<DoneSection {...done} directory={directory} onOpen={onOpen} onReopen={(task) => onUpdate(task, statusChange("To Do"))} />}
              />
            )}
          </View>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  tabs: { gap: spacing.sm, paddingHorizontal: spacing.md, paddingTop: spacing.md },
  tab: { height: 36, paddingHorizontal: 14, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, justifyContent: "center" },
  tabOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  tabLabel: { fontSize: 14, color: colors.text },
  tabLabelOn: { color: colors.accentText, fontWeight: "600" },
  count: { opacity: 0.75 },
  dotsRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.md, paddingTop: spacing.sm },
  dots: { flexDirection: "row", gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.border },
  dotOn: { width: 18, backgroundColor: colors.accent },
  summary: { fontSize: 13, color: colors.muted, paddingHorizontal: spacing.md, paddingTop: spacing.sm },
  nextLabel: { fontSize: 13, fontWeight: "600", color: colors.accent },
});
