import { useState } from "react";
import { ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import type { ProjectMember, Task, TaskInput } from "life-dashboard-shared-types";
import { deadlineIntoSprint, takeOutOf, isReviewed, memberName, pickFrom, questionReason, rangeLabel, reviewedCount, rollOverChoices, rollOverTasks, sectionOf, shortDate, WORDS } from "life-dashboard-task-rules";
import { type SprintPlaces, useEpics } from "life-dashboard-app-hooks";
import { Button } from "../Button";
import { Card } from "../dashboard/Card";
import { useServices } from "../services";
import { StatusMessage } from "../StatusMessage";
import { PeopleSwitch } from "../tasks/PeopleSwitch";
import { TextLink } from "../TextLink";
import { ViewSwitch } from "../ViewSwitch";
import { colors, spacing, type } from "../theme";
import { SprintGoalLine } from "./SprintGoalLine";
import { SprintInfo } from "./SprintInfo";

type Step = "roll-over" | "goal" | "pick" | "finish";
const STEPS: { view: Step; label: string }[] = [
  { view: "roll-over", label: "Roll over" },
  { view: "goal", label: "Goal" },
  { view: "pick", label: "Pick" },
  { view: "finish", label: "Finish" },
];
const NO_LEAD = "";

interface SprintPlanningScreenProps {
  places: SprintPlaces;
  startDate: string;
  projectId: string;
  workspaceId: string;
  people: ProjectMember[];
  onUpdate: (task: Task, fields: TaskInput) => void;
  onOpen: (taskId: string) => void;
  onClose: () => void;
}

/** Planning a Project's sprint, as on the web (SPRINT-PLANNING.md): four steps in any order, each change saved as it happens. */
export function SprintPlanningScreen({ places, startDate, projectId, workspaceId, people, onUpdate, onOpen, onClose }: SprintPlanningScreenProps) {
  const [step, setStep] = useState<Step>("roll-over");
  const section = sectionOf(places.shown, startDate);
  if (!section) return null;
  const { sprint } = section;
  const sprintPlace = `sprint:${startDate}`;
  const intoSprint = (task: Task) => {
    const deadline = deadlineIntoSprint(task, sprint);
    places.move(task.id, sprintPlace, null, deadline ? { deadline } : "keep");
  };
  const takeOut = (task: Task) => {
    const { place, answer } = takeOutOf(startDate);
    places.move(task.id, place, null, answer);
  };
  const review = (task: Task, fields: TaskInput = {}) => onUpdate(task, { ...fields, reviewedFor: startDate });
  const name = (task: Task) => <TextLink label={task.name} onPress={() => onOpen(task.id)} />;

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <View style={styles.top}>
        <Text style={styles.title} accessibilityRole="header">
          Plan the sprint, {rangeLabel(sprint.start, sprint.end)}
        </Text>
        <SprintInfo sprint={sprint} />
        <Button label="Back" quiet onPress={onClose} />
      </View>
      <Text style={styles.hint}>Everything is saved as you go. Do the steps in any order; anything you don&apos;t decide stays where it is.</Text>
      <ViewSwitch views={STEPS} current={step} onChange={setStep} />
      {places.error && <StatusMessage text={places.error} error />}
      {step === "roll-over" && <RollOver places={places} startDate={startDate} name={name} onMove={(task, place) => (place === sprintPlace ? intoSprint(task) : places.move(task.id, place, null, "keep"))} />}
      {step === "goal" && <GoalStep places={places} startDate={startDate} projectId={projectId} workspaceId={workspaceId} />}
      {step === "pick" && <PickTasks places={places} startDate={startDate} people={people} name={name} onAdd={(task) => (intoSprint(task), review(task))} onTakeOut={(task) => (takeOut(task), review(task))} onReview={review} onUnreview={(task) => onUpdate(task, { reviewedFor: null })} />}
      {step === "finish" && <Finish places={places} startDate={startDate} onClose={onClose} />}
    </ScrollView>
  );
}

function RollOver({ places, startDate, name, onMove }: { places: SprintPlaces; startDate: string; name: (task: Task) => React.ReactNode; onMove: (task: Task, place: string) => void }) {
  const { tasks, forInformation } = rollOverTasks(places.shown, startDate);
  const choices = rollOverChoices(places.shown, startDate);
  const sprint = sectionOf(places.shown, startDate)!.sprint;
  if (forInformation) {
    return (
      <Card title="Still open in this sprint" sub="Whatever is unfinished when it ends goes into the next sprint's open questions.">
        {tasks.length === 0 ? <Text style={styles.hint}>Nothing is open in this sprint.</Text> : tasks.map((task) => <View key={task.id}>{name(task)}</View>)}
      </Card>
    );
  }
  return (
    <Card title="Roll over" sub="A task past its deadline gets the sprint's last day as it goes in, and the people on it hear.">
      {tasks.length === 0 && <Text style={styles.hint}>Nothing rolled over into this sprint.</Text>}
      {tasks.map((task) => {
        const newDeadline = deadlineIntoSprint(task, sprint);
        return (
          <View key={task.id} style={styles.row}>
            {name(task)}
            <Text style={styles.hint}>{questionReason(task)}</Text>
            <View style={styles.buttons}>
              {choices
                .filter((choice) => choice.place !== task.place)
                .map((choice, index) => (
                  <Button key={choice.place} label={`${choice.label}${index === 0 && newDeadline ? `, due ${shortDate(newDeadline)}` : ""}`} quiet={index > 0} onPress={() => onMove(task, choice.place)} />
                ))}
            </View>
          </View>
        );
      })}
    </Card>
  );
}

function GoalStep({ places, startDate, projectId, workspaceId }: { places: SprintPlaces; startDate: string; projectId: string; workspaceId: string }) {
  const { api } = useServices();
  const { epics } = useEpics(api, workspaceId);
  const open = (epics ?? []).filter((epic) => epic.projectId === projectId && epic.status === "Open");
  return (
    <Card title="Sprint goal">
      <SprintGoalLine goal={places.goalOf(startDate)} onSave={(goal) => places.saveGoal(startDate, goal)} />
      <Text style={styles.label}>The Project&apos;s {WORDS.epics}</Text>
      {open.length === 0 ? <Text style={styles.hint}>No open {WORDS.epics}.</Text> : open.map((epic) => <Text key={epic.id} style={styles.text}>{epic.name}</Text>)}
    </Card>
  );
}

interface PickProps {
  places: SprintPlaces;
  startDate: string;
  people: ProjectMember[];
  name: (task: Task) => React.ReactNode;
  onAdd: (task: Task) => void;
  /** Out of the sprint into its backlog, deadline kept (SPRINT-PLANNING.md, Pick tasks). */
  onTakeOut: (task: Task) => void;
  onReview: (task: Task, fields?: TaskInput) => void;
  onUnreview: (task: Task) => void;
}

function PickTasks(props: PickProps) {
  const { places, startDate } = props;
  const section = sectionOf(places.shown, startDate)!;
  const { sprintBacklog, later, laterLabel } = pickFrom(places.shown, startDate);
  return (
    <>
      <Text style={styles.hint}>{reviewedCount([...section.tasks, ...sprintBacklog, ...later], startDate)}. Changing a task marks it reviewed.</Text>
      <PickGroup {...props} title="In the sprint" tasks={section.tasks} inSprint />
      <PickGroup {...props} title={WORDS.sprintBacklog} tasks={sprintBacklog} inSprint={false} />
      <PickGroup {...props} title={laterLabel} tasks={later} inSprint={false} />
    </>
  );
}

function PickGroup({ title, tasks, inSprint, startDate, people, name, onAdd, onTakeOut, onReview, onUnreview }: PickProps & { title: string; tasks: Task[]; inSprint: boolean }) {
  const leads = [{ id: NO_LEAD, label: "No one yet" }, ...people.map((person) => ({ id: person.userId, label: memberName(person) }))];
  return (
    <Card title={title}>
      {tasks.length === 0 && <Text style={styles.hint}>Nothing here.</Text>}
      {tasks.map((task) => (
        <View key={task.id} style={styles.row}>
          {name(task)}
          <PeopleSwitch label={`Lead for ${task.name}`} choices={leads} value={task.assignedToUserId ?? NO_LEAD} onChange={(id) => onReview(task, { assignedToUserId: id || null })} />
          <View style={styles.buttons}>
            <View style={styles.toggle}>
              <Switch accessibilityLabel={`Reviewed: ${task.name}`} value={isReviewed(task, startDate)} onValueChange={(on) => (on ? onReview(task) : onUnreview(task))} />
              <Text style={styles.text}>Reviewed</Text>
            </View>
            <Button label={inSprint ? "Take out" : "Add to the sprint"} onPress={() => (inSprint ? onTakeOut : onAdd)(task)} quiet={inSprint} />
          </View>
        </View>
      ))}
    </Card>
  );
}

function Finish({ places, startDate, onClose }: { places: SprintPlaces; startDate: string; onClose: () => void }) {
  const [approved, setApproved] = useState(false);
  const [asked, setAsked] = useState(false);
  const section = sectionOf(places.shown, startDate)!;
  async function finish() {
    if (!approved) return setAsked(true);
    if (await places.finishPlanning(startDate)) onClose();
  }
  const questions = section.questions.length;
  return (
    <Card title="Finish" sub="Finishing tells everyone on the Project the sprint is planned.">
      <Text style={styles.text}>
        {section.tasks.length} task{section.tasks.length === 1 ? "" : "s"} in the sprint{questions > 0 ? `, ${questions} open question${questions === 1 ? "" : "s"} left; they move to the bottom` : ""}.
      </Text>
      <View style={styles.toggle}>
        <Switch accessibilityLabel="Team approved" value={approved} onValueChange={setApproved} />
        <Text style={styles.text}>Team approved</Text>
      </View>
      {asked && !approved && <StatusMessage text="Check Team approved to finish planning." error />}
      <Button label="Finish planning" onPress={() => void finish()} />
    </Card>
  );
}

const styles = StyleSheet.create({
  page: { gap: spacing.md, padding: spacing.md },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  title: { ...type.label, fontSize: 17, color: colors.text, flex: 1 },
  label: { ...type.label, color: colors.text },
  text: { ...type.body, color: colors.text },
  hint: { ...type.small, color: colors.muted },
  row: { gap: spacing.xs, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
  buttons: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.sm },
  toggle: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
});
