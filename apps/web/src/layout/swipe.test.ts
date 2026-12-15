import { describe, expect, it } from "vitest";
import { isSwipeLeft } from "./swipe";

const start = { x: 200, y: 300 };

describe("isSwipeLeft", () => {
  it("takes a leftward move of 50 px or more", () => {
    expect(isSwipeLeft(start, { x: 150, y: 300 })).toBe(true);
    expect(isSwipeLeft(start, { x: 20, y: 330 })).toBe(true);
  });

  it("ignores short moves, rightward moves and taps", () => {
    expect(isSwipeLeft(start, { x: 160, y: 300 })).toBe(false);
    expect(isSwipeLeft(start, { x: 320, y: 300 })).toBe(false);
    expect(isSwipeLeft(start, start)).toBe(false);
  });

  it("ignores a move that's more up or down than across, like scrolling the menu", () => {
    expect(isSwipeLeft(start, { x: 120, y: 420 })).toBe(false);
  });
});
