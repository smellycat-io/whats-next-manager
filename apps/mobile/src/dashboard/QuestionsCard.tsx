import { useState } from "react";
import { ScrollView, Share, StyleSheet, Text, View } from "react-native";
import type { Task, TaskInput } from "life-dashboard-shared-types";
import {
  addDays,
  CONFIRM_FILING,
  type DashboardQuestion,
  type DashboardTracker,
  moveTargets,
  moveTo,
  type OpenQuestion,
  type QuestionGroup,
  QUESTIONS_COLUMN,
  questionParts,
  questionsMessage,
  type TaskDirectory,
  type TaskQuestion,
  taskQuestionText,
  leadChoices,
} from "life-dashboard-task-rules";
import { Button } from "../Button";
import { Pill } from "../Pill";
import { TextField } from "../TextField";
import { colors, spacing, type } from "../theme";
import { Card } from "./Card";
import { TextLink } from "../TextLink";
import { SwipeCard } from "./SwipeCard";

/** Questions shown in a group before "See N more", and on the dashboard's preview. */
const SHOWN = 3;
const PREVIEWED = 2;

interface QuestionsCardProps {
  groups: QuestionGroup[];
  directory: TaskDirectory;
  today: string;
  onUpdateTask: (task: Task, fields: TaskInput) => void;
  onRemoveTask: (task: Task) => void;
  /** Saves a typed answer on the tracker row the question is on. */
  onAnswerTracker: (space: DashboardTracker["space"], question: OpenQuestion, answer: string) => Promise<boolean>;
  /** The space's name, for "Copy all as one message". */
  spaceName: string;
}

/**
 * The dashboard's open questions (BUDGETS.md, Dashboards): how many, how
 * many from each source, the first two, and Answer questions, which opens
 * the Questions view.
 */
export function QuestionsPreview({ groups, directory, onOpen }: { groups: QuestionGroup[]; directory: TaskDirectory; onOpen: () => void }) {
  const total = groups.reduce((sum, group) => sum + group.questions.length, 0);
  if (total === 0) return null;
  const first = groups.flatMap((group) => group.questions.map((question) => ({ group, question }))).slice(0, PREVIEWED);
  return (
    <Card title="Open questions" sub={`${total} to answer`} link={{ label: "Open Questions", onPress: onOpen }}>
      <View style={styles.answers}>
        {groups.map((group) => (
          <Text key={group.key} style={styles.chip}>
            {group.label.replace(/^From /, "")} {group.questions.length}
          </Text>
        ))}
      </View>
      {first.map(({ group, question }) =>
        question.kind === "task" ? (
          <Text key={`${group.key}/${question.question.task.id}`} style={styles.text}>
            {taskQuestionText(question.question, directory)}
          </Text>
        ) : (
          <View key={`${group.key}/${question.question.rowId}/${question.question.text}`}>
            <Text style={styles.source}>{question.question.rowName}</Text>
            <Text style={styles.text}>{question.question.text}</Text>
          </View>
        ),
      )}
      <Button label="Answer questions" onPress={onOpen} quiet />
    </Card>
  );
}

/**
 * The Questions view: What's Next's questions first, then each tracker's,
 * swiped between and answered right there.
 */
export function QuestionsCard({ groups, ...answers }: QuestionsCardProps) {
  if (groups.length === 0) return <Text style={styles.saved}>No open questions.</Text>;
  return <SwipeCard what="Open questions" pages={groups} keyOf={(group) => group.key} titleOf={(group) => group.label} renderPage={(group) => <Group questions={group.questions} {...answers} />} />;
}

function Group({ questions, spaceName, ...answers }: { questions: DashboardQuestion[] } & Omit<QuestionsCardProps, "groups">) {
  const [all, setAll] = useState(false);
  const trackerQuestions = questions.flatMap((each) => (each.kind === "tracker" ? [each.question] : []));
  return (
    <View style={styles.group}>
      {(all ? questions : questions.slice(0, SHOWN)).map((each) =>
        each.kind === "task" ? (
          <TaskQuestionRow key={`${each.question.kind}/${each.question.task.id}`} question={each.question} {...answers} />
        ) : (
          <TrackerQuestionRow key={`${each.question.rowId}/${each.question.column}/${each.question.text}`} space={each.space} question={each.question} onAnswer={answers.onAnswerTracker} />
        ),
      )}
      {questions.length > SHOWN && <TextLink label={all ? "See fewer" : `See all ${questions.length}`} onPress={() => setAll((open) => !open)} />}
      {trackerQuestions.length > 0 && <TextLink label="Copy all as one message" onPress={() => void Share.share({ message: questionsMessage(spaceName, trackerQuestions) })} />}
    </View>
  );
}

function TaskQuestionRow({ question, directory, today, onUpdateTask, onRemoveTask }: { question: TaskQuestion } & Omit<QuestionsCardProps, "groups" | "onAnswerTracker" | "spaceName">) {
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
        <Text style={styles.text}>{taskQuestionText(question, directory)}</Text>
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
        <Text style={styles.text}>{taskQuestionText(question, directory)}</Text>
        <CostAnswer taskName={task.name} onSave={(estimatedCost) => onUpdateTask(task, { estimatedCost, costUnknown: false })} />
      </View>
    );
  }
  if (question.kind === "overdue") {
    const shared = directory.sharedProjectOf(task);
    const others = shared ? leadChoices(directory.membersOf(shared.id), task.involvedUserIds).filter((member) => member.userId !== task.assignedToUserId) : [];
    return (
      <View style={styles.question}>
        <Text style={styles.text}>{taskQuestionText(question, directory)}</Text>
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
      <Text style={styles.text}>{taskQuestionText(question, directory)}</Text>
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

/** A tracker question: its row as a small label, each part a bullet, and Answer opening a four-line box. */
function TrackerQuestionRow({ space, question, onAnswer }: { space: DashboardTracker["space"]; question: OpenQuestion; onAnswer: QuestionsCardProps["onAnswerTracker"] }) {
  const [answering, setAnswering] = useState(false);
  const [answer, setAnswer] = useState("");
  const [saved, setSaved] = useState(false);
  if (saved) return <Text style={styles.saved}>Saved your answer on “{question.rowName}”.</Text>;
  return (
    <View style={styles.question}>
      <Text style={styles.source}>{question.rowName}</Text>
      {questionParts(question.text).map((part) => (
        <Text key={part} style={styles.text}>
          ◦ {part}
        </Text>
      ))}
      {question.column !== QUESTIONS_COLUMN && <Text style={styles.saved}>In {question.column}</Text>}
      {answering ? (
        <>
          <TextField
            accessibilityLabel={`Answer about ${question.rowName}`}
            placeholder="Answer each part. It's saved to the tracker row."
            value={answer}
            onChangeText={setAnswer}
            multiline
            numberOfLines={4}
            style={styles.answerBox}
          />
          <View style={styles.answers}>
            <Button label="Save answer" disabled={!answer.trim()} onPress={() => void onAnswer(space, question, answer.trim()).then((done) => done && setSaved(true))} />
            <Button label="Cancel" quiet onPress={() => setAnswering(false)} />
          </View>
        </>
      ) : (
        <View style={styles.answers}>
          <Pill label="Answer" onPress={() => setAnswering(true)} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.lg },
  question: { gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.md },
  text: { ...type.body, color: colors.text },
  source: { ...type.small, color: colors.muted, fontWeight: "600" },
  chip: { ...type.small, fontWeight: "600", color: colors.text, backgroundColor: colors.surfaceSunk, borderRadius: 999, overflow: "hidden", paddingHorizontal: spacing.sm, paddingVertical: 2 },
  answerBox: { minHeight: 96, textAlignVertical: "top" },
  answers: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  saved: { ...type.small, color: colors.muted },
});
