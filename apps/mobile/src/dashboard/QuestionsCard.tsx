import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import type { Task, TaskInput } from "life-dashboard-shared-types";
import { addDays, CONFIRM_FILING, type DashboardQuestion, type DashboardTracker, moveTargets, moveTo, type OpenQuestion, type QuestionGroup, type TaskDirectory, type TaskQuestion } from "life-dashboard-task-rules";
import { Button } from "../Button";
import { Pill } from "../Pill";
import { TextField } from "../TextField";
import { colors, spacing, type } from "../theme";
import { TextLink } from "./Card";
import { SwipeCard } from "./SwipeCard";

/** Questions shown in a group before "See N more". */
const SHOWN = 2;

interface QuestionsCardProps {
  groups: QuestionGroup[];
  directory: TaskDirectory;
  today: string;
  onUpdateTask: (task: Task, fields: TaskInput) => void;
  onRemoveTask: (task: Task) => void;
  /** Saves a typed answer on the tracker row the question is on. */
  onAnswerTracker: (space: DashboardTracker["space"], question: OpenQuestion, answer: string) => Promise<boolean>;
}

/**
 * Open questions (BUDGETS.md, Dashboards): What's Next's first, then each
 * Project's, swiped between and answered right on the card.
 */
export function QuestionsCard({ groups, ...answers }: QuestionsCardProps) {
  if (groups.length === 0) return null;
  return <SwipeCard what="Open questions" pages={groups} keyOf={(group) => group.key} titleOf={(group) => group.label} renderPage={(group) => <Group questions={group.questions} {...answers} />} />;
}

function Group({ questions, ...answers }: { questions: DashboardQuestion[] } & Omit<QuestionsCardProps, "groups">) {
  const [all, setAll] = useState(false);
  return (
    <View style={styles.group}>
      {(all ? questions : questions.slice(0, SHOWN)).map((each) =>
        each.kind === "task" ? (
          <TaskQuestionRow key={`${each.question.kind}/${each.question.task.id}`} question={each.question} {...answers} />
        ) : (
          <TrackerQuestionRow key={`${each.question.rowId}/${each.question.column}/${each.question.text}`} space={each.space} question={each.question} onAnswer={answers.onAnswerTracker} />
        ),
      )}
      {questions.length > SHOWN && <TextLink label={all ? "See fewer" : `See ${questions.length - SHOWN} more`} onPress={() => setAll((open) => !open)} />}
    </View>
  );
}

function TaskQuestionRow({ question, directory, today, onUpdateTask, onRemoveTask }: { question: TaskQuestion } & Omit<QuestionsCardProps, "groups" | "onAnswerTracker">) {
  const { task } = question;
  const [moving, setMoving] = useState(question.kind === "unfiled");
  const targets = (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.answers}>
      {moveTargets(directory).map((target) => (
        <Pill key={`${target.kind}:${target.id}`} label={target.name} onPress={() => onUpdateTask(task, moveTo(target))} />
      ))}
    </ScrollView>
  );

  if (question.kind === "filing" || question.kind === "unfiled") {
    return (
      <View style={styles.question}>
        <Text style={styles.text}>{question.kind === "filing" ? `I filed “${task.name}” under ${directory.filedUnder(task) || "nothing yet"}. Is that right?` : `“${task.name}” has no project. Where does it go?`}</Text>
        {!moving && (
          <View style={styles.answers}>
            <Pill label="Right" onPress={() => onUpdateTask(task, CONFIRM_FILING)} />
            <Pill label="Move it" onPress={() => setMoving(true)} />
          </View>
        )}
        {moving && targets}
      </View>
    );
  }
  if (question.kind === "cost") {
    return (
      <View style={styles.question}>
        <Text style={styles.text}>How much will “{task.name}” cost?</Text>
        <CostAnswer taskName={task.name} onSave={(estimatedCost) => onUpdateTask(task, { estimatedCost, costUnknown: false })} />
      </View>
    );
  }
  if (question.kind === "overdue") {
    const shared = directory.sharedProjectOf(task);
    const others = shared ? directory.membersOf(shared.id).filter((member) => member.role !== "none" && member.userId !== task.assignedToUserId) : [];
    return (
      <View style={styles.question}>
        <Text style={styles.text}>“{task.name}” is overdue. What should happen to it?</Text>
        <View style={styles.answers}>
          {others.map((member) => (
            <Pill key={member.userId} label={`Give it to ${member.displayName ?? member.email ?? "someone"}`} onPress={() => onUpdateTask(task, { assignedToUserId: member.userId })} />
          ))}
          <Pill label="Move it to tomorrow" onPress={() => onUpdateTask(task, { deadline: addDays(today, 1) })} />
        </View>
      </View>
    );
  }
  return (
    <View style={styles.question}>
      <Text style={styles.text}>Nobody has touched “{task.name}” in three weeks. Is it still happening?</Text>
      <View style={styles.answers}>
        <Pill label="Keep it" onPress={() => onUpdateTask(task, {})} />
        <Pill label="Remove it" onPress={() => onRemoveTask(task)} />
      </View>
    </View>
  );
}

/** An estimate for a task whose cost was unknown; saving it answers the question. */
function CostAnswer({ taskName, onSave }: { taskName: string; onSave: (amount: number) => void }) {
  const [text, setText] = useState("");
  const amount = Number(text.replace(/[$,\s]/g, ""));
  const valid = text.trim() !== "" && Number.isFinite(amount) && amount >= 0;
  return (
    <>
      <TextField accessibilityLabel={`Estimated cost of "${taskName}"`} placeholder="$ Estimate" keyboardType="decimal-pad" value={text} onChangeText={setText} />
      <Button label="Save estimate" disabled={!valid} onPress={() => onSave(amount)} />
    </>
  );
}

function TrackerQuestionRow({ space, question, onAnswer }: { space: DashboardTracker["space"]; question: OpenQuestion; onAnswer: QuestionsCardProps["onAnswerTracker"] }) {
  const [answer, setAnswer] = useState("");
  const [saved, setSaved] = useState(false);
  if (saved) return <Text style={styles.saved}>Saved your answer on “{question.rowName}”.</Text>;
  return (
    <View style={styles.question}>
      <Text style={styles.text}>
        <Text style={styles.bold}>{question.rowName}</Text>: {question.text}
      </Text>
      <TextField accessibilityLabel={`Answer about ${question.rowName}`} placeholder="Your answer" value={answer} onChangeText={setAnswer} multiline />
      <Button label="Save answer" disabled={!answer.trim()} onPress={() => void onAnswer(space, question, answer.trim()).then((done) => done && setSaved(true))} />
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.lg },
  question: { gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.md },
  text: { ...type.body, color: colors.text },
  bold: { fontWeight: "600" },
  answers: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  saved: { ...type.small, color: colors.muted },
});
