import type { HTMLAttributes } from "react";
import type { Epic } from "life-dashboard-shared-types";
import { type EpicSummary, progressLabel } from "life-dashboard-task-rules";
import { epicHash } from "../tasks/filter";
import { EpicNextLines } from "./EpicHeader";

interface EpicRowProps {
  epic: Epic;
  summary: EpicSummary;
  /** From useDragReorder, where the place's epics can be reordered. */
  drag?: HTMLAttributes<HTMLLIElement> & { draggable: boolean };
}

/** One epic in a list (EPICS.md): its name, opening its page, "2 of 6 done", and the next step or what's waiting. */
export function EpicRow({ epic, summary, drag }: EpicRowProps) {
  return (
    <li className="epic-row" {...drag}>
      <div className="epic-row-when">
        <a className="epic-row-name" href={epicHash(epic.workspaceId, epic.id)}>
          {epic.name}
        </a>
        <span className="count">{progressLabel(summary.progress)}</span>
      </div>
      <EpicNextLines summary={summary} />
    </li>
  );
}
