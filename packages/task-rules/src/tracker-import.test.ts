import { describe, expect, it } from "vitest";
import { trackerRowsFromSheets } from "./tracker-import";

describe("importing a tracker spreadsheet", () => {
  it("reads each tab's header, a Led by section, and skips unknown sheets and blank rows", () => {
    const rows = trackerRowsFromSheets([
      {
        name: "Programs",
        rows: [
          ["Name", "Q'S TO FILL IN", "Description", "Funding needed"],
          ["Grateful Dead big band", "WHAT YEAR?", "17-piece band", "$2M–$3M"],
          ["", "", "", ""],
          ["Led by PIN"],
          ["Name", "PROGRESS NOTES", "Description"],
          ["Utah conference", "Artists not approached", "Showcase"],
        ],
      },
      { name: "Assets", rows: [["Asset", "Value", "Owned or promised", "Mystery"], ["Sole East art", "180000", "Promised", "x"]] },
      { name: "Dropdown options", rows: [["Owned"], ["Promised"]] },
    ]);
    expect(rows).toEqual([
      { tab: "programs", ledBy: null, cells: { name: "Grateful Dead big band", questions: "WHAT YEAR?", description: "17-piece band", fundingNeeded: "$2M–$3M" } },
      { tab: "programs", ledBy: "PIN", cells: { name: "Utah conference", progressNotes: "Artists not approached", description: "Showcase" } },
      { tab: "assets", ledBy: null, cells: { name: "Sole East art", value: "180000", ownership: "Promised" } },
    ]);
  });
});
