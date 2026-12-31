import { useMemo, useRef, useState } from "react";
import { PanResponder } from "react-native";
import type { DropTarget } from "life-dashboard-task-rules";

/** Which half of a row the finger is over: drop before it or after it. */
export type DropEdge = "before" | "after";

/** What a target's view must do: say where it is on screen. */
interface Measurable {
  measureInWindow(callback: (x: number, y: number, width: number, height: number) => void): void;
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface DragReorderOptions {
  /** A dragged item landed: next to another item, or (null target) at the end of `zone`. */
  onDrop: (id: string, target: DropTarget, zone: string) => void;
  /** Only within the zone it came from, as in a list's project sections; Kanban's columns take items from each other. */
  sameZoneOnly?: boolean;
}

const key = (zone: string, id: string | null) => `${zone}\u0000${id ?? ""}`;

/**
 * Drag to reorder, the phone's one drag hook (ARCHITECTURE.md, Reordering
 * by hand). Long-press a row to pick it up (`start`), move, let go.
 * `target(id, zone)` goes on each row, and `target(null, zone)` on a
 * zone's drop area (a Kanban column's chip), whose drop lands at its end.
 * `panHandlers` go on the view around them all, which takes the finger
 * over once something's picked up; scrolling should pause while
 * `dragging` is set.
 */
export function useDragReorder({ onDrop, sameZoneOnly = false }: DragReorderOptions) {
  const views = useRef(new Map<string, Measurable>());
  const boxes = useRef(new Map<string, Box>());
  const picked = useRef<{ id: string; zone: string } | null>(null);
  // Whether the finger has moved since the pick-up, so this view took it over.
  const moving = useRef(false);
  const overRef = useRef<{ id: string | null; zone: string; edge: DropEdge } | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOverState] = useState<{ id: string | null; zone: string; edge: DropEdge } | null>(null);
  const drop = useRef(onDrop);
  drop.current = onDrop;

  function setOver(next: typeof over) {
    overRef.current = next;
    setOverState(next);
  }

  function finish(land: boolean) {
    const from = picked.current;
    const to = overRef.current;
    picked.current = null;
    moving.current = false;
    setDragging(null);
    setOver(null);
    if (!land || !from || !to || to.id === from.id) return;
    drop.current(from.id, to.id === null ? null : to.edge === "before" ? { before: to.id } : { after: to.id }, to.zone);
  }

  function find(pageX: number, pageY: number) {
    const from = picked.current;
    if (!from) return null;
    for (const [entry, box] of boxes.current) {
      const [zone, id] = entry.split("\u0000");
      if (sameZoneOnly && zone !== from.zone) continue;
      if (pageX < box.x || pageX > box.x + box.width || pageY < box.y || pageY > box.y + box.height) continue;
      return { id: id || null, zone, edge: (pageY < box.y + box.height / 2 ? "before" : "after") as DropEdge };
    }
    return null;
  }

  const responder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: () => picked.current !== null,
        onPanResponderGrant: () => {
          moving.current = true;
        },
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: (_, gesture) => {
          const next = find(gesture.moveX, gesture.moveY);
          const now = overRef.current;
          if (next?.id !== now?.id || next?.zone !== now?.zone || next?.edge !== now?.edge) setOver(next);
        },
        onPanResponderRelease: () => finish(true),
        onPanResponderTerminate: () => finish(false),
      }),
    // The handlers read refs, so one responder serves every render.
    [],
  );

  return {
    /** The id picked up, while a drag is on. */
    dragging,
    panHandlers: responder.panHandlers,
    /** Picks a row up; every target's place on screen is read now, as nothing scrolls during the drag. */
    start(id: string, zone: string) {
      picked.current = { id, zone };
      setDragging(id);
      boxes.current.clear();
      for (const [entry, view] of views.current) {
        view.measureInWindow((x: number, y: number, width: number, height: number) => boxes.current.set(entry, { x, y, width, height }));
      }
    },
    /**
     * For the row's onPressOut: a finger lifted without moving puts the row
     * back. Moving also ends the row's press, so this waits a moment to see
     * whether the drag took over first.
     */
    released() {
      setTimeout(() => {
        if (picked.current && !moving.current) finish(false);
      }, 80);
    },
    /** For a row (`id`) or a zone's drop area (null): its ref, and which edge a drop would land on, if it's the one under the finger. */
    target(id: string | null, zone: string) {
      const entry = key(zone, id);
      return {
        ref: (view: Measurable | null) => {
          if (view) views.current.set(entry, view);
          else views.current.delete(entry);
        },
        over: over && over.zone === zone && over.id === id ? over.edge : null,
      };
    },
  };
}

export type DragReorder = ReturnType<typeof useDragReorder>;
