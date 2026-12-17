import { TRACKER_TEMPLATE, type TrackerColumn, type TrackerRowInput, type TrackerTab } from "life-dashboard-shared-types";

/** One sheet of a spreadsheet, as text cells by row. */
export interface Sheet {
  name: string;
  rows: string[][];
}

const LED_BY = /^led by (.+)$/i;

function tabOf(sheetName: string): TrackerTab | null {
  const name = sheetName.toLowerCase();
  if (name.includes("program")) return "programs";
  if (name.includes("operation") || name.includes("to-do") || name.includes("todo")) return "operations";
  if (name.includes("asset")) return "assets";
  return null;
}

const normalized = (label: string) => label.toLowerCase().replace(/[^a-z]/g, "");

/** Which column each header cell is, by the template's labels; unknown headers are skipped. */
function headerMap(header: string[], columns: TrackerColumn[]): (string | null)[] {
  const byLabel = new Map(columns.map((column) => [normalized(column.label), column.id]));
  byLabel.set("name", "name");
  byLabel.set("asset", "name");
  return header.map((label) => byLabel.get(normalized(label)) ?? null);
}

/**
 * A tracker spreadsheet (like MAF's "Projects on the Table") as rows: one
 * sheet per tab, a header row, and on Programs a "Led by …" title row
 * followed by that section's own header.
 */
export function trackerRowsFromSheets(sheets: Sheet[]): TrackerRowInput[] {
  const rows: TrackerRowInput[] = [];
  for (const sheet of sheets) {
    const tab = tabOf(sheet.name);
    if (!tab) continue;
    const template = TRACKER_TEMPLATE[tab];
    let ledBy: string | null = null;
    let columns: (string | null)[] | null = null;
    for (const cells of sheet.rows) {
      const filled = cells.map((cell) => cell.trim());
      if (filled.every((cell) => !cell)) continue;
      const ledByTitle = filled.filter(Boolean).length === 1 ? LED_BY.exec(filled[0]) : null;
      if (ledByTitle && template.ledByColumns) {
        ledBy = ledByTitle[1].trim();
        columns = null;
        continue;
      }
      if (!columns) {
        columns = headerMap(filled, ledBy ? template.ledByColumns ?? template.columns : template.columns);
        continue;
      }
      const row: Record<string, string> = {};
      columns.forEach((id, index) => {
        if (id && filled[index]) row[id] = filled[index];
      });
      if (row.name) rows.push({ tab, ledBy, cells: row });
    }
  }
  return rows;
}
