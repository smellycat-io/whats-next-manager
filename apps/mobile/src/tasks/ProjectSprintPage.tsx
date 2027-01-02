import { type ReactNode, useState } from "react";
import { StyleSheet, View } from "react-native";
import type { Project, Task, TaskInput, TaskStatus, Workspace } from "life-dashboard-shared-types";
import { EVERYONE, ledByChoice, notInAnEpic, personChoices, type TaskDirectory, WORDS, capitalized } from "life-dashboard-task-rules";
import { useSprintPlaces } from "life-dashboard-app-hooks";
import { useServices } from "../services";
import { StatusMessage } from "../StatusMessage";
import { spacing } from "../theme";
import { ViewSwitch } from "../ViewSwitch";
import { KanbanBoard } from "./KanbanBoard";
import { SprintPlanningScreen } from "../sprints/SprintPlanningScreen";
import { DeadlinePopup } from "./DeadlinePopup";
import { useMoveSetup } from "./moveSetup";
import { PeopleSwitch } from "./PeopleSwitch";
import { SprintFooter, SprintList, type SprintListProps } from "./SprintList";

export interface ProjectSprintPageProps {
  project: Project;
  workspace: Workspace;
  /** Every loaded task. */
  tasks: Task[];
  directory: TaskDirectory;
  /** The search, and which tasks are the Project's. */
  shows: (task: Task) => boolean;
  searching: boolean;
  view: "list" | "kanban";
  onOpen: (taskId: string) => void;
  onComplete: (task: Task) => void;
  onMove: (task: Task, status: TaskStatus) => void;
  onUpdate: (task: Task, fields: TaskInput) => void;
  onRefresh: () => Promise<void>;
  /** The List's Epics side, given how many open tasks are in no epic and how to show them (LIST.md, The Epics side). */
  epics?: (project: Project, side: { notInEpic: number; onShowNotInEpic: () => void }) => ReactNode;
}

/**
 * A Workspace Project's List or Kanban, as on the web (LIST.md): by
 * sprint, in the team's order, with the people switch above.
 */
export function ProjectSprintPage({ project, workspace, tasks, directory, shows, searching, view, onOpen, onComplete, onMove, onUpdate, onRefresh, epics }: ProjectSprintPageProps) {
  const { api } = useServices();
  const [person, setPerson] = useState(EVERYONE);
  // The sprint being planned, if any (SPRINT-PLANNING.md).
  const [planning, setPlanning] = useState<string | null>(null);
  // The List shows its tasks or its epics (LIST.md, The page, top to bottom).
  const [side, setSide] = useState<"tasks" | "epics">("tasks");
  const setup = useMoveSetup();
  const own = tasks.filter((task) => task.projectId === project.id);
  const places = useSprintPlaces(api, project, workspace, own, (task) => shows(task) && ledByChoice(task, person), setup);
  if (!places) return null;
  const canEdit = directory.canEdit({ projectId: project.id });
  const listProps: SprintListProps = { places, tasks, directory, searching, canEdit, onOpen, onComplete, onUpdate, onRefresh, onPlan: setPlanning };
  const thisSprint = places.shown.thisSprint;
  return (
    <View style={styles.page}>
      <View style={styles.people}>
        <PeopleSwitch choices={personChoices(directory.membersOf(project.id))} value={person} onChange={setPerson} />
      </View>
      {places.error && <StatusMessage text={places.error} error />}
      {places.pending && <DeadlinePopup pending={places.pending} people={directory.membersOf(project.id)} moverId={setup.moverId} onAnswer={places.answer} />}
      {view === "list" && epics && (
        <View style={styles.people}>
          <ViewSwitch
            views={[
              { view: "tasks" as const, label: "Tasks" },
              { view: "epics" as const, label: capitalized(WORDS.epics) },
            ]}
            current={side}
            onChange={setSide}
          />
        </View>
      )}
      {view === "kanban" ? (
        <KanbanBoard
          tasks={tasks}
          show={() => true}
          directory={directory}
          onOpen={onOpen}
          onComplete={onComplete}
          onMove={onMove}
          onReorder={(taskId, target) => canEdit && places.reorderCard(taskId, target)}
          sprint={{
            cards: [...places.cards, ...own.filter((task) => task.completed && shows(task) && ledByChoice(task, person))],
            doneSince: thisSprint.sprint.start,
            footer: <SprintFooter {...listProps} />,
            onDropCard: places.dropCard,
          }}
        />
      ) : epics && side === "epics" ? (
        epics(project, { notInEpic: notInAnEpic(own.filter(shows)).length, onShowNotInEpic: () => setSide("tasks") })
      ) : planning ? (
        <SprintPlanningScreen
          places={places}
          startDate={planning}
          projectId={project.id}
          workspaceId={workspace.id}
          people={directory.membersOf(project.id)}
          onUpdate={onUpdate}
          onOpen={onOpen}
          onClose={() => setPlanning(null)}
        />
      ) : (
        <SprintList {...listProps} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  people: { paddingHorizontal: spacing.md, paddingTop: spacing.sm },
});
