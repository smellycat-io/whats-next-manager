import { type DragEvent, useRef, useState } from "react";
import type { DropTarget } from "life-dashboard-task-rules";

/** Which half of a row the pointer is over: drop before it or after it. */
export type DropEdge = "before" | "after";

interface DragReorderOptions {
  /** The dataTransfer type, so drags from elsewhere (files, other lists) are ignored. */
  type: string;
  /** A dragged item landed: next to another item, or (null target) at the end of `zone`. */
  onDrop: (id: string, target: DropTarget, zone: string) => void;
  /** Only within the zone it came from, as in a List's project boxes; Kanban columns take items from each other. */
  sameZoneOnly?: boolean;
  disabled?: boolean;
}

/**
 * Drag to reorder, the web's one drag hook (ARCHITECTURE.md, Reordering
 * by hand): List rows, Kanban cards and Priority Ladder levels. `item`
 * goes on each draggable row, `zone` on the box that holds them (a List
 * group, a Kanban column) so a drop on its empty space lands at its end.
 * The row being dropped next to gets `data-drop="before|after"`.
 */
export function useDragReorder({ type, onDrop, sameZoneOnly = false, disabled = false }: DragReorderOptions) {
  const [over, setOver] = useState<{ id: string | null; zone: string; edge: DropEdge } | null>(null);
  const from = useRef<{ id: string; zone: string } | null>(null);

  const accepts = (event: DragEvent, zone: string) => !disabled && event.dataTransfer.types.includes(type) && (!sameZoneOnly || from.current?.zone === zone);

  function land(event: DragEvent, target: DropTarget, zone: string) {
    event.preventDefault();
    event.stopPropagation();
    setOver(null);
    const dragged = event.dataTransfer.getData(type);
    from.current = null;
    if (dragged && !(target && ("before" in target ? target.before : target.after) === dragged)) onDrop(dragged, target, zone);
  }

  return {
    /** The zone being dropped into, for its highlight. */
    overZone: over?.zone ?? null,
    item(id: string, zone: string) {
      return {
        draggable: !disabled,
        "data-drop": over?.id === id ? over.edge : undefined,
        onDragStart(event: DragEvent) {
          event.dataTransfer.setData(type, id);
          event.dataTransfer.effectAllowed = "move";
          from.current = { id, zone };
        },
        onDragEnd() {
          from.current = null;
          setOver(null);
        },
        onDragOver(event: DragEvent) {
          if (!accepts(event, zone)) return;
          event.preventDefault();
          event.stopPropagation();
          const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
          setOver({ id, zone, edge: event.clientY < box.top + box.height / 2 ? "before" : "after" });
        },
        onDrop(event: DragEvent) {
          if (!accepts(event, zone)) return;
          land(event, over?.edge === "before" ? { before: id } : { after: id }, zone);
        },
      };
    },
    zone(zone: string) {
      return {
        onDragOver(event: DragEvent) {
          if (!accepts(event, zone)) return;
          event.preventDefault();
          if (over?.zone !== zone || over.id !== null) setOver({ id: null, zone, edge: "after" });
        },
        onDragLeave(event: DragEvent) {
          if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)) setOver(null);
        },
        onDrop(event: DragEvent) {
          if (accepts(event, zone)) land(event, null, zone);
        },
      };
    },
  };
}

export type DragItemProps = ReturnType<ReturnType<typeof useDragReorder>["item"]>;
