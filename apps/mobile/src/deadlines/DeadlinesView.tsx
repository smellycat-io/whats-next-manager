import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Task } from "life-dashboard-shared-types";
import {
  byDate,
  countdown,
  dateBlock,
  deadlineSpaces,
  doneCount,
  dueLabel,
  linkableTasks,
  linkedTasks,
  linksLine,
  linkWarning,
  localToday,
  mayEditDeadlines,
  statusChange,
  suggestedTasks,
  type TaskDirectory,
  weekdayDate,
  whenDue,
} from "life-dashboard-task-rules";
import { type DeadlinesState, type ShownDeadline, useDeadlines } from "life-dashboard-app-hooks";
import { Badge } from "../Badge";
import { Button } from "../Button";
import { TextLink } from "../TextLink";
import { Heading } from "../Heading";
import { StatusMessage } from "../StatusMessage";
import { colors, DUE_TONES, ERROR_TONE, NEUTRAL_TONE, radius, radiusCard, spacing, WAITING_TONE } from "../theme";
import type { TasksState } from "../tasks/useTasks";
import { DeadlineForm } from "./DeadlineForm";
import { useServices } from "../services";

interface DeadlinesViewProps {
  /** The Workspace or Project whose dashboard this is. */
  of: { kind: "workspace" | "project"; id: string };
  tasksState: TasksState;
  onOpenTask: (taskId: string) => void;
}

/**
 * A space's Deadlines view on the phone (DEADLINES.md, wireframes p26):
 * soonest first, each card with its date block, countdown, description,
 * progress and linked tasks; past ones folded away.
 */
export function DeadlinesView({ of, tasksState, onOpenTask }: DeadlinesViewProps) {
  const { api } = useServices();
  const { allTasks, directory } = tasksState;
  const spaces = deadlineSpaces(of, directory);
  const state = useDeadlines(api, spaces);
  const own = spaces[0];
  const canAdd = own !== undefined && mayEditDeadlines(own, directory);
  const [adding, setAdding] = useState(false);
  const today = localToday();
  const { upcoming, past } = byDate(state.deadlines ?? [], today);
  const [showPast, setShowPast] = useState(false);
  const cardProps = { of, tasks: allTasks, directory, today, state, tasksState, onOpenTask };

  return (
    <View style={styles.view}>
      <Text style={styles.intro}>A deadline is a date with a description of what has to be true by then. The manager reads the description and suggests the tasks that match; nothing is linked until you confirm it.</Text>
      {canAdd &&
        (adding ? (
          <View style={styles.card}>
            <DeadlineForm
              submitLabel="Add deadline"
              onSave={async (fields) => {
                const added = await state.add(own, fields);
                if (added) setAdding(false);
                return added;
              }}
              onCancel={() => setAdding(false)}
            />
          </View>
        ) : (
          <Button label="Add a deadline" onPress={() => setAdding(true)} />
        ))}
      {state.error && <StatusMessage text={state.error} error />}
      {state.deadlines === null ? (
        <Text style={styles.muted}>Loading…</Text>
      ) : upcoming.length === 0 && past.length === 0 ? (
        <Text style={styles.muted}>No deadlines yet.{canAdd ? " Add the first one." : ""}</Text>
      ) : (
        <>
          {upcoming.map((deadline) => (
            <DeadlineCard key={deadline.id} deadline={deadline} {...cardProps} />
          ))}
          {past.length > 0 && <TextLink label={showPast ? "Hide past deadlines" : `Past deadlines (${past.length})`} onPress={() => setShowPast((shown) => !shown)} />}
          {showPast && past.map((deadline) => <DeadlineCard key={deadline.id} deadline={deadline} {...cardProps} />)}
        </>
      )}
    </View>
  );
}

interface DeadlineCardProps {
  deadline: ShownDeadline;
  of: DeadlinesViewProps["of"];
  tasks: Task[];
  directory: TaskDirectory;
  today: string;
  state: DeadlinesState;
  tasksState: TasksState;
  onOpenTask: (taskId: string) => void;
}

/** One deadline, as on the web: linked tasks with Unlink, then Undo; the manager's suggestions with Link. */
function DeadlineCard({ deadline, of, tasks, directory, today, state, tasksState, onOpenTask }: DeadlineCardProps) {
  const [picking, setPicking] = useState(false);
  const [editing, setEditing] = useState(false);
  // Tasks unlinked here, offered back with Undo until the view is left.
  const [unlinked, setUnlinked] = useState<Task[]>([]);
  const canEdit = mayEditDeadlines(deadline.space, directory);
  const linked = linkedTasks(deadline, tasks);
  const suggested = suggestedTasks(deadline, tasks);
  const elsewhere = deadline.space.kind !== of.kind || deadline.space.id !== of.id;
  const done = linked.filter((task) => task.completed).length;

  async function unlink(task: Task) {
    if (await state.unlink(deadline, task.id)) setUnlinked((shown) => [...shown, task]);
  }

  async function undo(task: Task) {
    if (await state.link(deadline, task.id)) setUnlinked((shown) => shown.filter((each) => each.id !== task.id));
  }

  return (
    <View style={[styles.card, deadline.date < today && styles.past]} accessibilityLabel={`Deadline: ${deadline.name}`}>
      {editing ? (
        <DeadlineForm
          initial={deadline}
          submitLabel="Save"
          onSave={async (fields) => {
            const saved = await state.update(deadline, fields);
            if (saved) setEditing(false);
            return saved;
          }}
          onCancel={() => setEditing(false)}
          onDelete={() => void state.remove(deadline)}
        />
      ) : (
        <DeadlineHead deadline={deadline} elsewhere={elsewhere} today={today} onEdit={canEdit ? () => setEditing(true) : undefined} />
      )}

      <View style={styles.meterLabel}>
        <Text style={styles.small}>{doneCount(linked)}</Text>
        <Text style={[styles.small, styles.meterRight]}>{linksLine(deadline, linked)}</Text>
      </View>
      <View style={styles.meter} accessibilityLabel={doneCount(linked)}>
        <View style={[styles.meterFill, { flex: done }]} />
        <View style={{ flex: Math.max(linked.length - done, linked.length === 0 ? 1 : 0) }} />
      </View>

      {linked.map((task) => (
        <LinkedTask
          key={task.id}
          task={task}
          warning={linkWarning(task, deadline)?.label ?? null}
          today={today}
          canEdit={canEdit && directory.canEdit(task)}
          onOpen={() => onOpenTask(task.id)}
          onComplete={() => void tasksState.updateTask(task, statusChange("Done"))}
          onUnlink={canEdit ? () => void unlink(task) : undefined}
        />
      ))}
      {unlinked.map((task) => (
        <View key={task.id} style={styles.line}>
          <Text style={[styles.small, styles.grow]}>Unlinked “{task.name}”.</Text>
          <TextLink label="Undo" onPress={() => void undo(task)} />
        </View>
      ))}

      {canEdit && suggested.length > 0 && (
        <View style={styles.mightFit} accessibilityLabel="Suggested by the manager">
          <View style={styles.line}>
            <Text style={[styles.mightFitTitle, styles.grow]}>Suggested by the manager</Text>
            {suggested.length > 1 && (
              <TextLink
                label={`Link all ${suggested.length}`}
                onPress={async () => {
                  for (const task of suggested) if (!(await state.link(deadline, task.id))) return;
                }}
              />
            )}
          </View>
          {suggested.map((task) => (
            <View key={task.id} style={styles.line}>
              <Text style={[styles.small, styles.grow]}>
                {task.name}
                {task.deadline && <Text style={styles.muted}> · Due {whenDue(task.deadline, today)}</Text>}
              </Text>
              <Button label="Link" quiet onPress={() => void state.link(deadline, task.id)} />
            </View>
          ))}
        </View>
      )}

      {canEdit &&
        (picking ? (
          <LinkPicker
            choices={linkableTasks(deadline, tasks, directory)}
            onLink={async (taskId) => {
              if (await state.link(deadline, taskId)) setPicking(false);
            }}
            onCancel={() => setPicking(false)}
          />
        ) : (
          <View style={styles.more}>
            <TextLink label={linked.length === 0 ? "Link a task" : "Link another task"} onPress={() => setPicking(true)} />
            {deadline.matching === null && <TextLink label="Re-check matches" onPress={() => void state.recheck(deadline)} />}
          </View>
        ))}
    </View>
  );
}

/** A deadline's date block, name, countdown, date and description, with Edit for those who may. */
function DeadlineHead({ deadline, elsewhere, today, onEdit }: { deadline: ShownDeadline; elsewhere: boolean; today: string; onEdit?: () => void }) {
  const { month, day } = dateBlock(deadline.date);
  return (
    <View style={styles.head}>
      <View style={styles.dateBlock} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Text style={styles.month}>{month}</Text>
        <Text style={styles.day}>{day}</Text>
      </View>
      <View style={styles.about}>
        <View style={styles.titleRow}>
          <Heading level={2} style={styles.name}>
            {deadline.name}
          </Heading>
          <Text style={styles.countdown}>{countdown(deadline.date, today)}</Text>
        </View>
        <Text style={styles.muted}>
          {weekdayDate(deadline.date)}
          {elsewhere && ` · ${deadline.spaceName}`}
        </Text>
        {deadline.description && <Text style={styles.description}>{deadline.description}</Text>}
        {onEdit && <TextLink label="Edit" onPress={onEdit} />}
      </View>
    </View>
  );
}

interface LinkedTaskProps {
  task: Task;
  /** "Due after this deadline" or "Give it a date before Jan 15". */
  warning: string | null;
  today: string;
  canEdit: boolean;
  onOpen: () => void;
  onComplete: () => void;
  onUnlink?: () => void;
}

/** A linked task: its circle marks it done, tapping it opens it; its due date, any warning, and Unlink. */
function LinkedTask({ task, warning, today, canEdit, onOpen, onComplete, onUnlink }: LinkedTaskProps) {
  const due = task.completed ? { label: "Done", tone: NEUTRAL_TONE } : task.deadline ? (({ label, urgency }) => ({ label, tone: DUE_TONES[urgency] }))(dueLabel(task.deadline, today)) : { label: "No deadline", tone: NEUTRAL_TONE };
  return (
    <View style={styles.task}>
      {canEdit && !task.completed ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`Mark "${task.name}" done`} hitSlop={spacing.md} onPress={onComplete} style={({ pressed }) => [styles.circle, pressed && styles.circlePressed]} />
      ) : (
        <View style={[styles.circle, task.completed && styles.circleDone]} />
      )}
      <Pressable accessibilityRole="button" onPress={onOpen} style={styles.grow}>
        <Text style={[styles.taskName, task.completed && styles.taskDone]}>{task.name}</Text>
        {warning && <Text style={[styles.warning, { color: warning.startsWith("Due after") ? ERROR_TONE.color : WAITING_TONE.color }]}>{warning}</Text>}
      </Pressable>
      <Badge label={due.label} tone={due.tone} />
      {onUnlink && <TextLink label="Unlink" onPress={onUnlink} />}
    </View>
  );
}

/** Picks one of the space's tasks to link by hand. */
function LinkPicker({ choices, onLink, onCancel }: { choices: Task[]; onLink: (taskId: string) => Promise<void>; onCancel: () => void }) {
  return (
    <View style={styles.mightFit} accessibilityLabel="Task to link">
      {choices.length === 0 ? (
        <Text style={styles.small}>Every task here is linked already.</Text>
      ) : (
        choices.map((task) => (
          <Pressable key={task.id} accessibilityRole="button" onPress={() => void onLink(task.id)} style={({ pressed }) => [styles.choice, pressed && styles.choicePressed]}>
            <Text style={styles.small}>
              {task.name}
              {task.completed ? " (done)" : ""}
            </Text>
          </Pressable>
        ))
      )}
      <TextLink label={choices.length === 0 ? "OK" : "Cancel"} onPress={onCancel} />
    </View>
  );
}

const styles = StyleSheet.create({
  view: { gap: spacing.md },
  intro: { fontSize: 15, lineHeight: 21, color: colors.muted },
  muted: { fontSize: 13, color: colors.muted },
  small: { fontSize: 14, color: colors.text },
  grow: { flex: 1 },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderLeftWidth: 4,
    borderLeftColor: colors.error,
    borderRadius: radiusCard,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  past: { borderLeftColor: colors.border },
  head: { flexDirection: "row", gap: spacing.md },
  dateBlock: { backgroundColor: colors.errorBg, borderRadius: radius, paddingVertical: spacing.sm, width: 56, alignItems: "center" },
  month: { fontSize: 12, fontWeight: "700", color: colors.error },
  day: { fontSize: 26, fontWeight: "700", color: colors.error },
  about: { flex: 1, gap: 2 },
  titleRow: { flexDirection: "row", gap: spacing.sm, alignItems: "flex-start" },
  name: { flex: 1, fontSize: 17, fontWeight: "700", color: colors.text },
  countdown: { fontSize: 13, fontWeight: "700", color: colors.error },
  description: { fontSize: 15, lineHeight: 21, color: colors.text, marginTop: spacing.xs },
  meterLabel: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.xs },
  meterRight: { flex: 1, textAlign: "right", color: colors.muted },
  meter: { flexDirection: "row", height: 6, borderRadius: 3, overflow: "hidden", backgroundColor: colors.surfaceSunk },
  meterFill: { backgroundColor: colors.accent },
  task: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border },
  circle: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.muted },
  circlePressed: { borderColor: colors.accent, backgroundColor: colors.accent },
  circleDone: { borderColor: colors.accent, backgroundColor: colors.accent },
  taskName: { fontSize: 15, color: colors.text },
  taskDone: { textDecorationLine: "line-through", color: colors.muted },
  warning: { fontSize: 13, fontWeight: "600" },
  line: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  mightFit: { backgroundColor: colors.surfaceSunk, borderRadius: radius, padding: spacing.md, gap: spacing.sm },
  mightFitTitle: { fontSize: 13, fontWeight: "700", color: colors.text },
  choice: { paddingVertical: spacing.sm },
  choicePressed: { opacity: 0.6 },
  more: { flexDirection: "row", gap: spacing.lg, marginTop: spacing.xs },
});
