import { describe, expect, it } from "vitest";
import { SETTINGS_TABS, settingsHash, settingsTabOf } from "./settings-tabs";

describe("settings tabs", () => {
  it("opens Profile at #account and at the old #profile", () => {
    expect(settingsTabOf("#account")).toBe("profile");
    expect(settingsTabOf("#profile")).toBe("profile");
  });

  it("opens each tab at its own address", () => {
    for (const { view } of SETTINGS_TABS) expect(settingsTabOf(settingsHash(view))).toBe(view);
    expect(settingsHash("tasks")).toBe("#account/tasks");
  });

  it("opens Profile for a tab it doesn't know", () => {
    expect(settingsTabOf("#account/billing")).toBe("profile");
  });

  it("isn't the settings page anywhere else", () => {
    expect(settingsTabOf("#accounts")).toBeNull();
    expect(settingsTabOf("#home")).toBeNull();
    expect(settingsTabOf("")).toBeNull();
  });
});
