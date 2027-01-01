import { useState } from "react";
import { Text } from "react-native";
import type { Task } from "life-dashboard-shared-types";
import { DONE_SHOWN, type TaskDirectory, waitingLookup } from "life-dashboard-task-rules";
import { TextLink } from "../TextLink";
import { colors, type } from "../theme";
import { ListSection } from "./ListSection";
import { TaskRow } from "./TaskRow";

interface DoneSectionProps {
  /** "Done this sprint", or "Done in the last 14 days". */
  name: string;
  /** Done tasks, newest first. */
  tasks: Task[];
  directory: TaskDirectory;
  onOpen: (taskId: string) => void;
  /** Given, each row can be reopened; on a sprint's List it goes back in this sprint. */
  onReopen?: (task: Task) => void;
}

/**
 * What was done lately, at the bottom of the List, as on the web (LIST.md,
 * Done this sprint; Places with no fixed sprint): newest first, with the
 * Lead and the day, the latest five and then Show all.
 */
export function DoneSection({ name, tasks, directory, onOpen, onReopen }: DoneSectionProps) {
  const [open, setOpen] = useState(true);
  const [all, setAll] = useState(false);
  const waitingOn = waitingLookup(tasks);
  return (
    <ListSection title={name} count={String(tasks.length)} open={open} onToggle={() => setOpen((now) => !now)}>
      {tasks.length === 0 && <Text style={{ ...type.small, color: colors.muted }}>Nothing yet.</Text>}
      {(all ? tasks : tasks.slice(0, DONE_SHOWN)).map((task) => (
        <TaskRow
          key={task.id}
          task={task}
          directory={directory}
          waiting={waitingOn(task)}
          onOpen={onOpen}
          hideStatus
          actions={onReopen && directory.canEdit(task) ? <TextLink label="Reopen" onPress={() => onReopen(task)} /> : undefined}
        />
      ))}
      {tasks.length > DONE_SHOWN && <TextLink label={all ? "Show the latest five" : `Show all ${tasks.length}`} onPress={() => setAll((now) => !now)} />}
    </ListSection>
  );
}
