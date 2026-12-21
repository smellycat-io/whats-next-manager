import type { DriveItem, Task } from "life-dashboard-shared-types";
import { reportFooter, sourceName } from "life-dashboard-task-rules";
import { shortDate } from "../dates";
import { Heading } from "../layout/Heading";

interface LatestReportProps {
  /** The desk's newest report. */
  report: DriveItem;
  /** The space's Documents and the person's tasks, for naming each point's source. */
  documents: DriveItem[];
  tasks: Task[];
  spaceName: string;
  onOpen: () => void;
}

/**
 * The desk's latest report (DESKS.md, The desk page): its title and date,
 * Open report, its summary points with their sources, then what it read
 * and what it cost. A note filed by hand has no summary: just its title.
 */
export function LatestReport({ report, documents, tasks, spaceName, onOpen }: LatestReportProps) {
  return (
    <section className="dash-card latest-report" aria-labelledby="latest-report">
      <header className="dash-card-header">
        <div>
          <Heading level={2} id="latest-report">
            Latest report
          </Heading>
          <p className="hint">
            {report.name} · {shortDate(report.createdAt)}
          </p>
        </div>
        <button type="button" className="link-button" onClick={onOpen}>
          Open report
        </button>
      </header>
      {report.report && (
        <>
          <ul className="report-points">
            {report.report.summary.map((point) => {
              const source = sourceName(point.sourceId, documents, tasks);
              return (
                <li key={point.text}>
                  {point.text}
                  {source && <span className="hint"> · {source}</span>}
                </li>
              );
            })}
          </ul>
          <p className="hint">{reportFooter(report.report, spaceName)}</p>
        </>
      )}
    </section>
  );
}
