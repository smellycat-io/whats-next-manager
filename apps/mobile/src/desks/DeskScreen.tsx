import { useEffect, useState } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { Desk, DeskGap, DriveItem, Task } from "life-dashboard-shared-types";
import {
  type DeskSpace,
  deskAbout,
  deskPlace,
  deskReports,
  deskTaskProjects,
  deskTasks,
  mayInDeskSpace,
  reportFooter,
  shortDate,
  sourceName,
  statusChange,
  waitingLookup,
  webPage,
} from "life-dashboard-task-rules";
import { Badge } from "../Badge";
import { Button } from "../Button";
import { Card, TextLink } from "../dashboard/Card";
import { ManagerPrompt, type StartedChat } from "../dashboard/ManagerPrompt";
import { messageOf } from "../errors";
import { Heading } from "../Heading";
import { Pill } from "../Pill";
import { useServices } from "../services";
import { StatusMessage } from "../StatusMessage";
import { TaskRow } from "../tasks/TaskRow";
import type { TasksState } from "../tasks/useTasks";
import { TextField } from "../TextField";
import { ASSIGNEE_TONE, colors, spacing, type } from "../theme";
import { useDesks } from "./useDesks";

interface DeskScreenProps {
  space: DeskSpace;
  deskId: string;
  tasksState: TasksState;
  onOpenTask: (taskId: string) => void;
  onBack: () => void;
}

/**
 * A desk on the phone (DESKS.md, The desk page): one column, in the web's
 * order. Ask its manager, the latest report, gaps found, its tasks, its
 * reports (each opens read-only) and what it covers. Desks are made and
 * changed on the web.
 */
export function DeskScreen({ space, deskId, tasksState, onOpenTask, onBack }: DeskScreenProps) {
  const { allTasks, directory, updateTask, refresh } = tasksState;
  const { desks, documents, error, reload, checkGaps, handleGap, research } = useDesks(space);
  const [started, setStarted] = useState<StartedChat | null>(null);
  const [checking, setChecking] = useState(false);
  const [openReport, setOpenReport] = useState<DriveItem | null>(null);
  // A gap being turned into a task: Add a task opens with its text.
  const [taskFrom, setTaskFrom] = useState<DeskGap | null>(null);
  const desk = desks?.find((each) => each.id === deskId);
  const { spaceName, workspace } = deskPlace(space, directory);

  if (openReport) return <ReportScreen space={space} report={openReport} onBack={() => setOpenReport(null)} />;

  const header = (
    <View style={styles.header}>
      <Button label={`‹ ${spaceName}`} onPress={onBack} quiet />
      <Text style={styles.muted}>{[workspace?.name, spaceName, "Desks"].filter(Boolean).join(" / ")}</Text>
      {desk && (
        <View style={styles.titleRow}>
          <Heading level={1} style={styles.title}>
            {desk.name}
          </Heading>
          <Badge label="Desk" tone={ASSIGNEE_TONE} />
        </View>
      )}
    </View>
  );
  if (!desk) {
    return (
      <ScrollView contentContainerStyle={styles.content}>
        {header}
        <StatusMessage text={desks === null ? "Loading…" : (error ?? "This desk isn't here any more.")} error={desks !== null} />
      </ScrollView>
    );
  }

  const canAsk = mayInDeskSpace(space, directory, "manager", "edit");
  const tasks = deskTasks(desk, allTasks);
  const reports = deskReports(desk, documents);
  const waitingOn = waitingLookup(allTasks);
  const reloadAll = () => {
    setChecking(false);
    void reload();
    void refresh();
  };

  return (
    <ScrollView contentContainerStyle={styles.content}>
      {header}
      {error && <StatusMessage text={error} error />}
      {canAsk && <ManagerPrompt space={space} kind={space.kind} desk={{ id: desk.id, name: desk.name, about: deskAbout(desk.name, spaceName) }} started={started} onChanged={reloadAll} />}
      {reports[0] && <LatestReport report={reports[0]} documents={documents} tasks={allTasks} spaceName={spaceName} onOpen={() => setOpenReport(reports[0])} />}
      <Card
        title="Gaps found"
        sub={desk.gapsCheckedAt ? `Checked ${shortDate(desk.gapsCheckedAt)} against ${spaceName}'s Documents and tasks` : "Not checked yet."}
        link={
          canAsk && !checking
            ? {
                label: "Check for gaps",
                onPress: () =>
                  void checkGaps(desk.id).then((chat) => {
                    if (!chat) return;
                    setChecking(true);
                    setStarted({ chat: chat.chat, firstMessages: chat.messages });
                  }),
              }
            : undefined
        }
      >
        {checking && <Text style={styles.muted}>Checking… the manager's answer shows above.</Text>}
        {desk.gaps
          .filter((gap) => !gap.handledAt)
          .map((gap) => (
            <View key={gap.id} style={styles.gap}>
              <Text style={styles.body}>{gap.text}</Text>
              <View style={styles.links}>
                {canAsk && (
                  <TextLink
                    label="Research it"
                    onPress={() =>
                      void research(desk.id, gap.text).then((chat) => {
                        if (!chat) return;
                        setStarted({ chat: chat.chat, firstMessages: chat.messages });
                        void handleGap(desk.id, gap.id);
                      })
                    }
                  />
                )}
                {deskTaskProjects(space, directory).length > 0 && <TextLink label="Add a task" onPress={() => setTaskFrom(gap)} />}
              </View>
            </View>
          ))}
      </Card>
      <Card title="Tasks">
        {tasks.length === 0 && <Text style={styles.muted}>None on this desk yet.</Text>}
        {tasks.map((task) => (
          <TaskRow key={task.id} task={task} directory={directory} waiting={waitingOn(task)} onOpen={onOpenTask} onComplete={(done) => void updateTask(done, statusChange("Done"))} />
        ))}
        <AddDeskTask
          key={taskFrom?.id ?? "new"}
          desk={desk}
          space={space}
          tasksState={tasksState}
          initialName={taskFrom?.text}
          onAdded={() => {
            if (taskFrom) void handleGap(desk.id, taskFrom.id);
            setTaskFrom(null);
          }}
        />
      </Card>
      <Card title="Reports" sub={`In Documents › Desks › ${desk.name}`}>
        {reports.length === 0 && <Text style={styles.muted}>No reports yet.</Text>}
        {reports.map((report) => (
          <Pressable key={report.id} accessibilityRole="link" onPress={() => setOpenReport(report)} style={styles.reportRow}>
            <Text style={styles.reportName}>{report.name}</Text>
            <Text style={styles.muted}>{shortDate(report.createdAt)}</Text>
          </Pressable>
        ))}
      </Card>
      <Card title="What this desk covers" sub="The manager uses this to decide what counts as a gap.">
        <Text style={styles.body}>{desk.covers || "Nothing written yet."}</Text>
      </Card>
    </ScrollView>
  );
}

/** The newest report: its summary points with their sources, then what it read and cost. */
function LatestReport({ report, documents, tasks, spaceName, onOpen }: { report: DriveItem; documents: DriveItem[]; tasks: Task[]; spaceName: string; onOpen: () => void }) {
  const details = report.report;
  return (
    <Card title="Latest report" sub={`${report.name} · ${shortDate(report.createdAt)}`} link={{ label: "Open report", onPress: onOpen }}>
      {details?.summary.map((point) => {
        const page = webPage(point.sourceId, details);
        const source = sourceName(point.sourceId, documents, tasks);
        return (
          <Text key={point.text} style={styles.body}>
            • {point.text}
            {page ? (
              <Text style={styles.sourceLink} accessibilityRole="link" onPress={() => void Linking.openURL(page.url)}>
                {" "}
                · {page.title}
              </Text>
            ) : source ? (
              <Text style={styles.muted}> · {source}</Text>
            ) : null}
          </Text>
        );
      })}
      {details && <Text style={styles.muted}>{reportFooter(details, spaceName)}</Text>}
    </Card>
  );
}

/** A report, read-only: it's a note in Documents, edited on the web. */
function ReportScreen({ space, report, onBack }: { space: DeskSpace; report: DriveItem; onBack: () => void }) {
  const { api } = useServices();
  const [body, setBody] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.getDriveItem(space, report.id).then(
      (item) => setBody(item.body ?? ""),
      (loadError) => setError(`Couldn't open the report: ${messageOf(loadError)}`),
    );
  }, [api, space.kind, space.id, report.id]);
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <Button label="‹ Desk" onPress={onBack} quiet />
        <Heading level={1} style={styles.title}>
          {report.name}
        </Heading>
        <Text style={styles.muted}>{shortDate(report.createdAt)}</Text>
      </View>
      {error && <StatusMessage text={error} error />}
      <Text style={styles.body}>{body ?? "Loading…"}</Text>
    </ScrollView>
  );
}

/** Add a task straight onto the desk, into its project or one of a Workspace's; from a gap, with the gap's text. */
function AddDeskTask({ desk, space, tasksState, initialName, onAdded }: { desk: Desk; space: DeskSpace; tasksState: TasksState; initialName?: string; onAdded: () => void }) {
  const { api } = useServices();
  const choices = deskTaskProjects(space, tasksState.directory);
  const [name, setName] = useState(initialName ?? "");
  const [projectId, setProjectId] = useState(choices[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  if (choices.length === 0) return null;

  async function add() {
    const project = choices.find((each) => each.id === projectId) ?? choices[0];
    if (!name.trim()) return;
    try {
      const fields = { name: name.trim(), deskId: desk.id, source: "phone" as const };
      await (project.shared ? api.createTask(fields, project.id) : api.createTask({ ...fields, projectId: project.id }));
      setName("");
      setError(null);
      await tasksState.refresh();
      onAdded();
    } catch (addError) {
      setError(`Couldn't add it: ${messageOf(addError)}`);
    }
  }

  return (
    <View style={styles.add}>
      <TextField accessibilityLabel="Task name" placeholder="What needs doing for this desk?" value={name} onChangeText={setName} />
      {choices.length > 1 && (
        <View style={styles.links}>
          {choices.map((project) => (
            <Pill key={project.id} label={project.name} on={project.id === (projectId || choices[0].id)} onPress={() => setProjectId(project.id)} />
          ))}
        </View>
      )}
      <Button label="Add a task" onPress={() => void add()} disabled={!name.trim()} />
      {error && <StatusMessage text={error} error />}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.lg, paddingBottom: spacing.xl * 2 },
  header: { paddingHorizontal: spacing.xs, gap: spacing.sm, alignItems: "flex-start" },
  titleRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  title: { ...type.display, color: colors.text },
  body: { ...type.body, color: colors.text },
  muted: { ...type.small, color: colors.muted },
  sourceLink: { ...type.small, color: colors.accent, textDecorationLine: "underline" },
  gap: { gap: spacing.xs },
  links: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md },
  reportRow: { flexDirection: "row", justifyContent: "space-between", gap: spacing.md, paddingVertical: spacing.xs },
  reportName: { ...type.body, color: colors.accent, textDecorationLine: "underline", flex: 1 },
  add: { gap: spacing.sm },
});
