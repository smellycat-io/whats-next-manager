import type { Task } from "life-dashboard-shared-types";
import { type DropTarget, type TaskDirectory, placeTask, teamMoveOf, withTeamSpots } from "life-dashboard-task-rules";
import { messageOf } from "life-dashboard-api-client";
import { usePlaceOrders } from "life-dashboard-app-hooks";
import { useState } from "react";
import { api } from "../api";

/**
 * My tasks' own order, with each Project and place's spots filled in the
 * team's order (LIST.md, My tasks). A drag past a task of the same Project
 * and place moves it on that Project's List too, if the person can edit
 * its tasks; past any other, only their own list changes. Off elsewhere.
 */
export function useTeamSpots(on: boolean, tasks: Task[], directory: TaskDirectory) {
  const projectIds = on ? [...new Set(tasks.filter((task) => task.place && task.projectId).map((task) => task.projectId as string))] : [];
  const orders = usePlaceOrders(api, projectIds);
  const [error, setError] = useState<string | null>(null);
  const teamOrder = (task: Task) => orders.ordersOf(task.projectId as string)[task.place as string];

  return {
    fill: (list: Task[]) => (on ? withTeamSpots(list, teamOrder) : list),
    follow: (list: Task[], taskId: string, target: DropTarget) => {
      const team = on ? teamMoveOf(list, taskId, target) : null;
      const task = list.find((each) => each.id === taskId);
      if (!team || !task?.projectId || !directory.may(task, "tasks", "edit")) return;
      const projectId = task.projectId;
      orders.show(projectId, team.place, placeTask(teamOrder(task) ?? [], taskId, team.target));
      api.moveTask(projectId, taskId, { place: team.place, spot: team.target }).then(
        (moved) => {
          if (moved.order) orders.show(projectId, moved.order.place, moved.order.taskIds);
          setError(null);
        },
        (failure) => setError(`Couldn't change the Project's order: ${messageOf(failure)}`),
      );
    },
    error: orders.error ?? error,
  };
}
