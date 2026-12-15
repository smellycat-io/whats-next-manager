import { useRef, type TouchEvent } from "react";

/** Where a touch is, in screen pixels. */
export interface TouchPoint {
  x: number;
  y: number;
}

// Far enough to be deliberate rather than a tap, or a scroll that drifted.
const MIN_SWIPE_PX = 50;

/** Whether a touch moved left by at least MIN_SWIPE_PX, more across than up or down. */
export function isSwipeLeft(start: TouchPoint, end: TouchPoint): boolean {
  const across = end.x - start.x;
  const down = end.y - start.y;
  return across <= -MIN_SWIPE_PX && Math.abs(across) > Math.abs(down);
}

/** Touch handlers that call onSwipe when a touch on the element swipes left. */
export function useSwipeLeft(onSwipe: () => void) {
  const start = useRef<TouchPoint | null>(null);
  return {
    onTouchStart(event: TouchEvent) {
      const touch = event.touches[0];
      start.current = { x: touch.clientX, y: touch.clientY };
    },
    onTouchEnd(event: TouchEvent) {
      const touch = event.changedTouches[0];
      if (start.current && isSwipeLeft(start.current, { x: touch.clientX, y: touch.clientY })) onSwipe();
      start.current = null;
    },
  };
}
