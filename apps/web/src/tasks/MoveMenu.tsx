import { useRef } from "react";
import type { Task } from "life-dashboard-shared-types";
import type { SprintPlaces } from "life-dashboard-app-hooks";

/**
 * Move on a List row (LIST.md, Moving a task): what a drag does, without
 * dragging. Up, Down, and every other sprint or backlog the List shows.
 * How keyboard users reorder.
 */
export function MoveMenu({ task, places }: { task: Task; places: SprintPlaces }) {
  const menu = useRef<HTMLDetailsElement>(null);
  const choose = (act: () => void) => {
    menu.current?.removeAttribute("open");
    act();
  };
  return (
    <details className="move-menu" ref={menu}>
      <summary aria-label={`Move "${task.name}"`}>Move</summary>
      <div className="move-menu-list">
        <button type="button" onClick={() => choose(() => places.step(task.id, "up"))}>
          Up
        </button>
        <button type="button" onClick={() => choose(() => places.step(task.id, "down"))}>
          Down
        </button>
        {places.choices
          .filter((choice) => choice.place !== task.place)
          .map((choice) => (
            <button key={choice.place} type="button" onClick={() => choose(() => places.move(task.id, choice.place, null))}>
              {choice.label}
            </button>
          ))}
      </div>
    </details>
  );
}
