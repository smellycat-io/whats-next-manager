import { useState } from "react";
import type { Project, Task, Workspace } from "life-dashboard-shared-types";
import {
  type DeadlineAnswer,
  type DeadlineQuestion,
  type DropTarget,
  type MoveChoice,
  type PlaceDays,
  type SprintLayout,
  type UndoOffer,
  currentSprint,
  deadlineOf,
  deadlineQuestion,
  inPlaceOrder,
  localToday,
  moveChoices,
  movedText,
  narrowLayout,
  openUnsorted,
  parsePlace,
  plannableSprints,
  plannedEarly,
  placeTask,
  quarterOf,
  rolledOverPlace,
  spotOf,
  sprintAfter,
  sprintAnchorOf,
  sprintLayout,
  stepTarget,
} from "life-dashboard-task-rules";
import { type ApiClient, messageOf } from "life-dashboard-api-client";
import { usePlaceOrders } from "./usePlaceOrders";
import { projectGoal, useProjectSprints } from "./useSprintGoals";

/** A move waiting for the deadline pop-up's answer (LIST.md, Deadlines). */
export interface PendingMove {
  task: Task;
  place: string;
  spot: DropTarget;
  /** The place's name, as Move offers it. */
  placeLabel: string;
  question: DeadlineQuestion;
}

/** What a move needs from the app: who's moving, the tasks to reload after, and its one Undo. */
export interface MoveSetup {
  moverId: string | null;
  afterMove: () => Promise<unknown>;
  offerUndo: (offer: UndoOffer) => void;
}

export interface SprintPlaces {
  /** The sections, with only the tasks shown: one person's, or a search's. */
  shown: SprintLayout<Task>;
  days: PlaceDays;
  goalOf: (startDate: string) => string | null;
  saveGoal: (startDate: string, goal: string) => Promise<boolean>;
  /** The sprints the team can plan today (SPRINT-PLANNING.md, Starting). */
  plannable: string[];
  /** Finishes planning a sprint, with one Undo that tells no one. */
  finishPlanning: (startDate: string) => Promise<boolean>;
  /**
   * Drops a task at a spot in a place (LIST.md, Moving a task): its own
   * place reorders it for the whole team, another moves it there. A move
   * past its deadline waits for `answer`, unless the deadline's answer is
   * given, as sprint planning does.
   */
  move: (taskId: string, place: string, spot: DropTarget, answer?: DeadlineAnswer) => void;
  /** Move's Up and Down, among the tasks shown. */
  step: (taskId: string, step: "up" | "down") => void;
  /** Every sprint and backlog Move offers. */
  choices: MoveChoice[];
  /** The deadline pop-up, while a move waits for it. */
  pending: PendingMove | null;
  /** The pop-up's answer; null doesn't move the task. */
  answer: (answer: DeadlineAnswer | null) => void;
  /** Kanban's open cards (LIST.md, Kanban): every open Unsorted task, wherever it is, then this sprint's. */
  cards: Task[];
  /** A drag within a Kanban column: the card moves in the order of the place it's in. */
  reorderCard: (taskId: string, target: DropTarget) => void;
  error: string | null;
}

/**
 * A Workspace Project's places (LIST.md): its tasks by sprint on the
 * person's own day, the team's order of each place, its sprint goals, and
 * moving tasks among them with one Undo for place, status, order and
 * deadline. Null on any other page. Both apps' List and Kanban use it.
 */
export function useSprintPlaces(api: ApiClient, project: Project | undefined, workspace: Workspace | undefined, tasks: Task[], shows: (task: Task) => boolean, setup: MoveSetup): SprintPlaces | null {
  const projectId = project?.shared && workspace ? project.id : null;
  const anchor = sprintAnchorOf(workspace);
  const today = localToday();
  const { sprint } = currentSprint(anchor, today);
  const through = quarterOf(anchor, sprintAfter(anchor, sprint).start).end;
  const projectSprints = useProjectSprints(api, projectId ? [projectId] : [], sprint.start, through);
  const placeOrders = usePlaceOrders(api, projectId ? [projectId] : []);
  // Moves on their way: shown where they're going until the tasks reload.
  const [moving, setMoving] = useState<ReadonlyMap<string, Partial<Task>>>(new Map());
  const [pending, setPending] = useState<PendingMove | null>(null);
  const [moveError, setMoveError] = useState<string | null>(null);
  if (!projectId) return null;

  const own = [...(projectSprints.sprints.get(projectId)?.values() ?? [])];
  // Nothing marks a quarter planned yet: quarterly planning isn't built.
  const planned = own.filter((each) => each.planned);
  const days: PlaceDays = {
    anchor,
    today,
    plannedSprints: new Set(planned.map((each) => each.startDate)),
    plannedEarly: new Set(planned.filter((each) => plannedEarly(each.plannedAt, each.startDate)).map((each) => each.startDate)),
    plannedQuarters: new Set(),
  };
  const orders = placeOrders.ordersOf(projectId);
  const placed = tasks.map((task) => (moving.has(task.id) ? { ...task, ...moving.get(task.id) } : task));
  const layout = sprintLayout(placed, days, orders);
  const shown = narrowLayout(layout, shows);
  const choices = moveChoices(layout);
  const idsIn = (place: string, list = placed) => inPlaceOrder(list, place, orders[place]).map((task) => task.id);

  async function save(task: Task, place: string, spot: DropTarget, answer: DeadlineAnswer | null) {
    const from = task.place ?? "backlog";
    const deadline = deadlineOf(answer);
    const undoPlace = place === from ? from : (rolledOverPlace(task) ?? from);
    const undoSpot = spotOf(idsIn(from), task.id);
    const expected = placeTask(idsIn(place).filter((id) => id !== task.id), task.id, spot);
    setMoving((now) => new Map(now).set(task.id, { place, ...(deadline !== undefined ? { deadline } : {}) }));
    placeOrders.show(projectId!, place, expected);
    try {
      const moved = await api.moveTask(projectId!, task.id, { place, spot, ...(deadline !== undefined ? { deadline } : {}) });
      if (moved.order) placeOrders.show(projectId!, moved.order.place, moved.order.taskIds);
      setMoveError(null);
      setup.offerUndo({
        text: place === from ? "Moved" : movedText(moved.task.place ?? place),
        task,
        undo: async () => {
          const back = await api.moveTask(projectId!, task.id, { place: undoPlace, spot: undoSpot, undoStatus: task.status, ...(deadline !== undefined ? { deadline: task.deadline } : {}) });
          if (back.order) placeOrders.show(projectId!, back.order.place, back.order.taskIds);
        },
      });
    } catch (failure) {
      setMoveError(`Couldn't move the task: ${messageOf(failure)}`);
    }
    await setup.afterMove();
    setMoving((now) => {
      const next = new Map(now);
      next.delete(task.id);
      return next;
    });
  }

  const move = (taskId: string, place: string, spot: DropTarget, answer?: DeadlineAnswer) => {
    const task = placed.find((each) => each.id === taskId);
    const to = parsePlace(place);
    if (!task || !to || to.kind === "questions") return;
    if (answer !== undefined) return void save(task, place, spot, answer);
    const question = place === task.place ? null : deadlineQuestion(task, to, days);
    if (question) setPending({ task, place, spot, placeLabel: choices.find((choice) => choice.place === place)?.label ?? "there", question });
    else void save(task, place, spot, null);
  };

  return {
    shown,
    days,
    goalOf: (startDate) => projectGoal(projectSprints.sprints, projectId, startDate),
    saveGoal: (startDate, goal) => projectSprints.saveGoal(projectId, startDate, goal),
    plannable: plannableSprints(days),
    finishPlanning: async (startDate) => {
      const saved = await projectSprints.savePlanning(projectId, startDate, true);
      if (saved) setup.offerUndo({ text: "Sprint planned", task: null, undo: () => projectSprints.savePlanning(projectId, startDate, false) });
      return saved;
    },
    move,
    step: (taskId, direction) => {
      const place = placed.find((task) => task.id === taskId)?.place;
      const target = place && stepTarget(idsIn(place, placed.filter(shows)), taskId, direction);
      if (place && target) move(taskId, place, target);
    },
    choices,
    pending,
    answer: (answer) => {
      const waiting = pending;
      setPending(null);
      // The place the person picked wins, whatever date they give.
      if (waiting && answer !== null) void save(waiting.task, waiting.place, waiting.spot, answer);
    },
    cards: [...openUnsorted(shown), ...shown.thisSprint.tasks],
    reorderCard: (taskId, target) => {
      const place = placed.find((task) => task.id === taskId)?.place;
      if (place) move(taskId, place, target);
    },
    error: projectSprints.error ?? placeOrders.error ?? moveError,
  };
}
