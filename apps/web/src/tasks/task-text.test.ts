import { describe, expect, it } from "vitest";
import { changedText } from "./task-text";

describe("changedText", () => {
  it("saves changed text, trimmed", () => {
    expect(changedText("  Call Sam ", "Email Sam", true)).toBe("Call Sam");
    expect(changedText("Bring the deck", null, false)).toBe("Bring the deck");
  });

  it("saves nothing when the text is the same", () => {
    expect(changedText("Call Sam ", "Call Sam", true)).toBeUndefined();
    expect(changedText("", null, false)).toBeUndefined();
  });

  it("never saves a blank name", () => {
    expect(changedText("   ", "Call Sam", true)).toBeUndefined();
  });

  it("clears a description left blank", () => {
    expect(changedText(" ", "Old notes", false)).toBeNull();
  });
});
