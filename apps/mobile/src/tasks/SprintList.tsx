import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import type { Task, TaskInput } from "life-dashboard-shared-types";
import { type SprintSection, type TaskDirectory, answerQuestion, placeKey, questionReason, rangeLabel, rolledOverLabel, sprintCounts, statusChange, waitingLookup, withoutUnsorted, WORDS } from "life-dashboard-task-rules";
import type { SprintPlaces } from "life-dashboard-app-hooks";
import { Button } from "../Button";
import { SprintGoalLine } from "../sprints/SprintGoalLine";
import { colors, QUESTION_BORDER, QUESTION_BUTTON, QUESTION_TONE, radiusPill, spacing, type } from "../theme";
import { useDragReorder } from "../useDragReorder";
import { DoneSection } from "./DoneSection";
import { ListSection } from "./ListSection";
import { TaskRow } from "./TaskRow";
import { SprintInfo } from "../sprints/SprintInfo";

export interface SprintListProps {
  places: SprintPlaces;
  /** Every loaded task, so a waiting task can name what it waits on. */
  tasks: Task[];
  directory: TaskDirectory;
  /** Whether a search is narrowing it: the sections with a match open. */
  searching: boolean;
  /** Whether the person can edit the Project's tasks: move them, answer open questions, set goals. */
  canEdit: boolean;
  onOpen: (taskId: string) => void;
  onComplete: (task: Task) => void;
  onUpdate: (task: Task, fields: TaskInput) => void;
  onRefresh: () => Promise<void>;
  /** Opens planning for a sprint the team can plan (SPRINT-PLANNING.md, Starting). */
  onPlan: (startDate: string) => void;
}

/** Which sections are open, and where rows drag, shared by the List and Kanban's foot. */
function useSections({ places, tasks, searching, canEdit }: SprintListProps) {
  // Sections opened or closed by hand; the rest are as they start.
  const [toggled, setToggled] = useState<ReadonlySet<string>>(new Set());
  // A drop in its own section reorders it; in another, or on its heading, moves it there (LIST.md, Moving a task).
  const drag = useDragReorder({ onDrop: (taskId, target, zone) => places.move(taskId, zone, target) });
  return {
    drag,
    waitingOn: waitingLookup(tasks),
    /** A section that is a place: it opens and closes, and its heading takes a drop, which lands last. */
    place: (key: string, shown: Task[], startsOpen = true) => ({
      ...section(key, shown, startsOpen),
      dropTarget: canEdit ? drag.target(null, key) : undefined,
    }),
    section,
  };

  function section(key: string, shown: Task[], startsOpen = true) {
    return {
      open: searching ? shown.length > 0 : toggled.has(key) !== startsOpen,
      onToggle: () =>
        setToggled((now) => {
          const next = new Set(now);
          if (!next.delete(key)) next.add(key);
          return next;
        }),
    };
  }
}

type Sections = ReturnType<typeof useSections>;

/**
 * A Workspace Project's List grouped by sprint, as on the web (LIST.md,
 * When the quarter has no plan): this sprint with its open questions and
 * backlog, the coming sprints, the Backlog, and Done this sprint. Each
 * section collapses; long-press a row to move it to any section or spot,
 * in the team's order.
 */
export function SprintList(props: SprintListProps) {
  const { places, canEdit, onUpdate } = props;
  const { shown } = places;
  const sections = useSections(props);
  const [refreshing, setRefreshing] = useState(false);
  async function refresh() {
    setRefreshing(true);
    await props.onRefresh();
    setRefreshing(false);
  }

  function sprintBox(name: string, each: SprintSection<Task>, current: boolean, startsOpen = true) {
    const { sprint } = each;
    const key = placeKey({ kind: "sprint", start: sprint.start });
    const questions = <OpenQuestions {...props} section={each} sections={sections} />;
    return (
      <ListSection
        key={sprint.start}
        title={name}
        info={current ? <SprintInfo sprint={sprint} /> : undefined}
        count={sprintCounts(each.tasks.length, current ? shown.done.length : 0)}
        {...sections.place(key, [...each.tasks, ...each.questions, ...each.backlog], startsOpen)}
      >
        {canEdit && places.plannable.includes(sprint.start) && <Button label="Plan this sprint" onPress={() => props.onPlan(sprint.start)} />}
        <Text style={styles.dates}>{rangeLabel(sprint.start, sprint.end)}</Text>
        <SprintGoalLine goal={places.goalOf(sprint.start)} onSave={canEdit ? (goal) => places.saveGoal(sprint.start, goal) : undefined} />
        {!each.planned && questions}
        <Rows {...props} tasks={each.tasks} zone={key} current={current} sections={sections} />
        {each.tasks.length === 0 && <Text style={styles.hint}>Nothing in this sprint yet.</Text>}
        {each.planned && questions}
        <SprintBacklog {...props} section={each} sections={sections} />
      </ListSection>
    );
  }

  return (
    <View style={styles.fill} {...sections.drag.panHandlers}>
      <ScrollView scrollEnabled={sections.drag.dragging === null} contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} colors={[colors.accent]} />}>
        {sprintBox("This sprint", shown.thisSprint, true)}
        {shown.quarter ? (
          <ListSection title={`${shown.quarter.label} sprints`} count="" {...sections.section(`quarter-box:${shown.quarter.start}`, shown.coming.flatMap((each) => each.tasks))}>
            {shown.coming.map((each, index) => sprintBox(`Sprint ${each.sprint.number}`, each, false, index === 0))}
            {shown.planning && <Text style={styles.hint}>Planning week, {rangeLabel(shown.planning.start, shown.planning.end)}</Text>}
            {shown.quarterBacklog && (
              <PlaceSection {...props} title={WORDS.quarterBacklog(shown.quarter)} tasks={shown.quarterBacklog} zone={placeKey({ kind: "quarter", start: shown.quarter.start })} sections={sections} />
            )}
          </ListSection>
        ) : (
          shown.coming.map((each) => sprintBox("Next sprint", each, false))
        )}
        <PlaceSection {...props} title="Backlog" tasks={shown.backlog} zone="backlog" sections={sections} />
        <DoneSection name="Done this sprint" tasks={shown.done} directory={props.directory} onOpen={props.onOpen} onReopen={canEdit ? (task) => onUpdate(task, statusChange("To Do")) : undefined} />
        {canEdit && <Text style={styles.hint}>Long-press a row and drop it in any section, or on a heading, to change its place or the team's order. Move on the task does the same.</Text>}
      </ScrollView>
    </View>
  );
}

/** Under Kanban's column: this sprint's open questions and backlog, the List's own sections (LIST.md, Kanban). */
export function SprintFooter(props: SprintListProps) {
  const sections = useSections(props);
  // Unsorted tasks are in the Unsorted column above, so they aren't repeated here.
  const section = withoutUnsorted(props.places.shown.thisSprint);
  return (
    <View style={styles.footer} {...sections.drag.panHandlers}>
      <OpenQuestions {...props} section={section} sections={sections} />
      <SprintBacklog {...props} section={section} sections={sections} />
    </View>
  );
}

/** A place's rows: each drags, says where it rolled over from, and shows its status only in This sprint. */
function Rows({ tasks, zone, current, sections, directory, canEdit, onOpen, onComplete }: SprintListProps & { zone: string; current: boolean; sections: Sections }) {
  const rows = tasks.map((task) => {
    const rolled = rolledOverLabel(task);
    return (
      <TaskRow
        key={task.id}
        task={task}
        directory={directory}
        waiting={sections.waitingOn(task)}
        onOpen={onOpen}
        onComplete={onComplete}
        hideStatus={!current}
        note={rolled ? { tone: "amber", label: rolled } : null}
        drag={canEdit ? { hook: sections.drag, zone } : undefined}
      />
    );
  });
  return <>{rows}</>;
}

/** A place that is its own section: the Backlog, or a quarter's. */
function PlaceSection(props: SprintListProps & { title: string; zone: string; sections: Sections }) {
  const { title, tasks, zone, sections } = props;
  return (
    <ListSection title={title} count={String(tasks.length)} {...sections.place(zone, tasks)}>
      <Rows {...props} current={false} />
    </ListSection>
  );
}

/** A sprint's backlog, inside it under its tasks; hidden when empty. */
function SprintBacklog(props: SprintListProps & { section: SprintSection<Task>; sections: Sections }) {
  const { section } = props;
  if (section.backlog.length === 0) return null;
  return <PlaceSection {...props} title={WORDS.sprintBacklog} tasks={section.backlog} zone={placeKey({ kind: "sprint-backlog", start: section.sprint.start })} />;
}

/**
 * A sprint's open questions, as on the web (LIST.md): each says why it's
 * there, and goes into the sprint or its backlog in one tap, with Undo.
 * Hidden when empty, and not a place to drop a task.
 */
function OpenQuestions({ section, sections, directory, canEdit, onOpen, onUpdate }: SprintListProps & { section: SprintSection<Task>; sections: Sections }) {
  if (section.questions.length === 0) return null;
  const answer = (task: Task, into: "sprint" | "sprint-backlog") => {
    const fields = answerQuestion(task, into);
    if (fields) onUpdate(task, fields);
  };
  return (
    <ListSection
      title="Open questions"
      count={String(section.questions.length)}
      style={styles.questions}
      titleColor={QUESTION_TONE.color}
      {...sections.section(placeKey({ kind: "questions", start: section.sprint.start }), section.questions)}
    >
      {section.questions.map((task) => (
        <TaskRow
          key={task.id}
          task={task}
          directory={directory}
          waiting={sections.waitingOn(task)}
          onOpen={onOpen}
          note={{ tone: "question", label: questionReason(task) }}
          actions={
            canEdit && directory.canEdit(task) ? (
              <View style={styles.answers}>
                <Pressable accessibilityRole="button" onPress={() => answer(task, "sprint")} style={[styles.answer, styles.answerMain]}>
                  <Text style={[styles.answerLabel, styles.answerMainLabel]}>Add to the sprint</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={() => answer(task, "sprint-backlog")} style={styles.answer}>
                  <Text style={styles.answerLabel}>{WORDS.sprintBacklog}</Text>
                </Pressable>
              </View>
            ) : undefined
          }
        />
      ))}
    </ListSection>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { gap: spacing.md, paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: spacing.xl },
  footer: { gap: spacing.md, marginTop: spacing.md },
  dates: { ...type.small, color: colors.muted },
  hint: { ...type.small, color: colors.muted },
  questions: { backgroundColor: QUESTION_TONE.backgroundColor, borderColor: QUESTION_BORDER },
  answers: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: spacing.xs },
  answer: { minHeight: 36, paddingHorizontal: spacing.md, borderRadius: radiusPill, borderWidth: 1, borderColor: QUESTION_BUTTON, justifyContent: "center" },
  answerMain: { backgroundColor: QUESTION_BUTTON },
  answerLabel: { ...type.label, color: QUESTION_BUTTON },
  answerMainLabel: { color: QUESTION_TONE.backgroundColor },
});
