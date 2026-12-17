import type { TrackerColumn } from "life-dashboard-shared-types";
import { formatCurrency, isAsk } from "life-dashboard-task-rules";

/** One cell as the tracker shows it: questions and asks in bold red caps, money as money, ownership as a colored tag. */
export function TrackerCell({ column, value }: { column: TrackerColumn; value: string | undefined }) {
  if (!value) return null;
  if (column.kind === "ownership") return <span className={`ownership ${value.toLowerCase()}`}>{value}</span>;
  const text = column.kind === "currency" ? formatCurrency(value) : value;
  return column.kind === "questions" || (column.id !== "name" && column.id !== "progressNotes" && isAsk(value)) ? <span className="ask">{text.toUpperCase()}</span> : <>{text}</>;
}
