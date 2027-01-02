import { type ReactNode, useEffect, useState } from "react";
import type { MoveSetup } from "life-dashboard-app-hooks";
import { MoveSetupContext } from "./tasks/moveSetup";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Desk, Epic, Task } from "life-dashboard-shared-types";
import { type DeskSpace, deskNamesOf, filterKey, type SpaceItem, type TaskFilter, WORDS } from "life-dashboard-task-rules";
import { DeskNamesContext, useDesksOf } from "life-dashboard-app-hooks";
import { useServices } from "./services";
import { chatSummary, useWorkspaceChats } from "life-dashboard-team-chat";
import { badgeText } from "life-dashboard-task-rules";
import { BudgetComingSoon } from "./budget/ComingSoon";
import { ChatScreen } from "./chat/ChatScreen";
import { chatsHost } from "./chat/host";
import { BudgetScreen, type BudgetScope } from "./budget/BudgetScreen";
import { usePreviews } from "./usePreviews";
import { type DashboardOf, DashboardScreen } from "./dashboard/DashboardScreen";
import { DeskScreen } from "./desks/DeskScreen";
import { EpicScreen } from "./epics/EpicScreen";
import { LadderScreen } from "./ladder/LadderScreen";
import { TaskScreen } from "./tasks/TaskScreen";
import { OpenedTaskContext } from "./tasks/opened-task";
import { TodosScreen } from "./tasks/TodosScreen";
import { UndoMessage } from "./UndoMessage";
import { useListVisits } from "./tasks/useListVisits";
import { useTasks } from "./tasks/useTasks";
import { colors, radiusPill, spacing, type } from "./theme";

/** The bottom tabs (ARCHITECTURE.md, Navigation). Calendar joins once its screen exists. */
const TABS = [
  { key: "home", label: "Home" },
  { key: "todos", label: "To-dos" },
  { key: "chat", label: "Chat" },
  { key: "budget", label: "Budget" },
] as const;
type Tab = (typeof TABS)[number]["key"];

/**
 * The signed-in app: Home (the dashboards), To-dos, Chat and Budget, sharing one
 * set of tasks. A task opened anywhere shows over the tabs, as do the
 * Priority Ladder and a desk.
 */
export function MainScreen({ onSignOut }: { onSignOut: () => void }) {
  const tasksState = useTasks();
  const listVisits = useListVisits();
  const currentUserId = useCurrentUserId();
  const budgetOn = usePreviews().has("budget");
  const [tab, setTab] = useState<Tab>("home");
  const [dashboard, setDashboard] = useState<DashboardOf>({ kind: "home" });
  const [todosStart, setTodosStart] = useState<TaskFilter | undefined>();
  const [budgetScope, setBudgetScope] = useState<BudgetScope>(null);
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  // Kept after going back, so the list marks the row you were on.
  const [lastOpenedTaskId, setLastOpenedTaskId] = useState<string | null>(null);
  const [editingLadder, setEditingLadder] = useState(false);
  // A desk opened from a dashboard shows over Home; a task opened from it shows over the desk.
  const [openDesk, setOpenDesk] = useState<{ space: Desk["space"]; deskId: string } | null>(null);
  // An epic opened from a dashboard or desk shows over it (EPICS.md).
  const [openEpic, setOpenEpic] = useState<Pick<Epic, "workspaceId" | "id"> | null>(null);
  const { allTasks, directory, error, updateTask } = tasksState;
  // Moving a task anywhere: who's moving, reloading after, and its one Undo (LIST.md, Moving a task).
  const moveSetup: MoveSetup = { moverId: currentUserId, afterMove: tasksState.refresh, offerUndo: tasksState.offerUndo };
  const { api } = useServices();
  const workspaces = directory.workspacesByName();
  const teamChats = useWorkspaceChats(api, workspaces.map((workspace) => workspace.id), chatsHost);
  // The tab's badge: unread private messages and @mentions (CHAT.md, In the apps).
  const chatBadge = chatSummary(teamChats.chats.values()).badge;
  const openTask = allTasks.find((task) => task.id === openTaskId);
  // Every desk's name, for task rows' "where" line: the Workspaces' and projects' desks.
  const deskSpaces: DeskSpace[] = [...workspaces.map(({ id }) => ({ kind: "workspace" as const, id })), ...directory.projectsByName().map(({ id }) => ({ kind: "project" as const, id }))];
  const deskNames = deskNamesOf(useDesksOf(api, deskSpaces));
  const withDeskNames = (screen: ReactNode) => <DeskNamesContext.Provider value={deskNames}>{screen}</DeskNamesContext.Provider>;

  function openTaskScreen(taskId: string) {
    setOpenTaskId(taskId);
    setLastOpenedTaskId(taskId);
  }

  // A task turned into an epic opens the epic, over Home, with Undo (EPICS.md, From a task).
  function turnedIntoEpic(task: Task, epic: Epic) {
    void tasksState.refresh();
    setOpenTaskId(null);
    setTab("home");
    setOpenEpic({ workspaceId: epic.workspaceId, id: epic.id });
    tasksState.offerUndo({
      text: `Turned into ${WORDS.anEpic}`,
      task,
      undo: async () => {
        await api.undoTaskToEpic(epic.workspaceId, epic.id);
        setOpenEpic(null);
        openTaskScreen(task.id);
      },
    });
  }

  function openSpace(item: Pick<SpaceItem, "kind" | "id">) {
    listVisits.recordVisit(filterKey(item));
    // An Area has no dashboard of its own here: it opens its to-do list.
    if (item.kind === "area") {
      setTodosStart({ kind: "area", id: item.id });
      setTab("todos");
    } else {
      setDashboard({ kind: item.kind, id: item.id });
      setTab("home");
    }
  }

  // A task opens over the screen it came from, which stays as it was (its list's scroll and page) for when you go back.
  return (
    <OpenedTaskContext.Provider value={lastOpenedTaskId}>
    <MoveSetupContext.Provider value={moveSetup}>
      <View style={styles.screen}>
        <View style={styles.screen} accessibilityElementsHidden={Boolean(openTask)} importantForAccessibility={openTask ? "no-hide-descendants" : "auto"}>
          {editingLadder ? (
            <LadderScreen tasksState={tasksState} onBack={() => setEditingLadder(false)} />
          ) : openEpic && (tab === "home" || tab === "todos") ? (
            withDeskNames(<EpicScreen key={openEpic.id} workspaceId={openEpic.workspaceId} epicId={openEpic.id} tasksState={tasksState} onOpenTask={openTaskScreen} onBack={() => setOpenEpic(null)} currentUserId={currentUserId} />)
          ) : openDesk && tab === "home" ? (
            withDeskNames(
              <DeskScreen key={openDesk.deskId} space={openDesk.space} deskId={openDesk.deskId} tasksState={tasksState} currentUserId={currentUserId} onOpenTask={openTaskScreen} onOpenEpic={setOpenEpic} onBack={() => setOpenDesk(null)} />,
            )
          ) : (
            tabs()
          )}
        </View>
        {openTask && (
          <View style={styles.overlay}>
            <TaskScreen
              task={openTask}
              tasks={allTasks}
              directory={directory}
              error={error}
              onUpdate={(fields) => updateTask(openTask, fields)}
              onRefresh={() => void tasksState.refresh()}
              onBack={() => setOpenTaskId(null)}
              currentUserId={currentUserId}
              onTurnedIntoEpic={(epic) => turnedIntoEpic(openTask, epic)}
            />
          </View>
        )}
        <UndoMessage offer={tasksState.undoOffer} onUndo={tasksState.undoLast} />
      </View>
    </MoveSetupContext.Provider>
    </OpenedTaskContext.Provider>
  );

  /** The tabs and the screen of the one showing. */
  function tabs() {
    return withDeskNames(
      <View style={styles.screen}>
        <View style={styles.body}>
          {tab === "home" && (
            <DashboardScreen
              key={dashboard.kind === "home" ? "home" : filterKey(dashboard)}
              of={dashboard}
              tasksState={tasksState}
              currentUserId={currentUserId}
              budgetOn={budgetOn}
              visits={listVisits.visits}
              onOpenTask={openTaskScreen}
              onOpenSpace={openSpace}
              onOpenBudget={(scope) => {
                setBudgetScope(scope);
                setTab("budget");
              }}
              onEditLadder={() => setEditingLadder(true)}
              onOpenList={(item) => {
                listVisits.recordVisit(filterKey(item));
                setTodosStart(item);
                setTab("todos");
              }}
              onBack={dashboard.kind === "home" ? undefined : () => setDashboard({ kind: "home" })}
              onOpenDesk={(desk) => setOpenDesk({ space: desk.space, deskId: desk.id })}
              onOpenEpic={setOpenEpic}
            />
          )}
          {tab === "todos" && <TodosScreen key={todosStart ? filterKey(todosStart) : "todos"} tasksState={tasksState} onOpenEpic={setOpenEpic} currentUserId={currentUserId} listVisits={listVisits} startAt={todosStart} onOpenTask={openTaskScreen} onSignOut={onSignOut} />}
          {tab === "chat" && <ChatScreen workspaces={workspaces} chats={teamChats.chats} onChatsChanged={teamChats.reload} currentUserId={currentUserId} />}
          {tab === "budget" && (budgetOn ? <BudgetScreen scope={budgetScope} directory={directory} onScope={setBudgetScope} /> : <BudgetComingSoon />)}
        </View>
        <View style={styles.tabs} accessibilityRole="tablist">
          {TABS.map(({ key, label }) => (
            <Pressable
              key={key}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === key }}
              accessibilityLabel={key === "chat" && chatBadge > 0 ? `${label}, ${chatBadge} unread` : label}
              onPress={() => {
                // Home always opens on Home's own dashboard; To-dos on the most visited list.
                if (key === "home") {
                  setDashboard({ kind: "home" });
                  setOpenDesk(null);
                }
                if (key === "todos") setTodosStart(undefined);
                setTab(key);
              }}
              style={styles.tab}
            >
              <View style={[styles.tabMark, tab === key && styles.tabMarkOn]} />
              <Text style={[styles.tabLabel, tab === key && styles.tabLabelOn]}>{label}</Text>
              {key === "chat" && chatBadge > 0 && <Text style={styles.tabBadge}>{badgeText(chatBadge)}</Text>}
            </Pressable>
          ))}
        </View>
      </View>
    );
  }
}

/** The signed-in user's id, for "Your tasks"; null until it's read. */
function useCurrentUserId(): string | null {
  const { authSession } = useServices();
  const [userId, setUserId] = useState<string | null>(null);
  useEffect(() => {
    void authSession.getUserId().then(setUserId, () => setUserId(null));
  }, [authSession]);
  return userId;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  overlay: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.bg },
  body: { flex: 1 },
  tabs: { flexDirection: "row", borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface, paddingTop: spacing.sm },
  tab: { flex: 1, alignItems: "center", gap: spacing.xs, paddingBottom: spacing.xs },
  tabMark: { width: 24, height: 3, borderRadius: 2, backgroundColor: "transparent" },
  tabMarkOn: { backgroundColor: colors.accent },
  tabLabel: { ...type.small, color: colors.muted },
  tabLabelOn: { color: colors.accent, fontWeight: "600" },
  tabBadge: { position: "absolute", top: -spacing.xs, right: "22%", ...type.label, fontSize: 11, lineHeight: 16, color: colors.accentText, backgroundColor: colors.accent, borderRadius: radiusPill, overflow: "hidden", paddingHorizontal: 6 },
});
