import { useState } from "react";
import { type DeskSpace, deskReports, openTasksLine } from "life-dashboard-task-rules";
import { Heading } from "../layout/Heading";
import { deskHash } from "../tasks/filter";
import { DeskForm } from "./DeskForm";
import { useDesks } from "./useDesks";
import { shortDate } from "./DeskPage";

interface DesksCardProps {
  space: DeskSpace;
  spaceName: string;
  /** Owners and managers make desks (PERMISSIONS.md). */
  canEdit: boolean;
}

/**
 * Desks on a Workspace's or Project's dashboard (DESKS.md, Where desks
 * show), where Home shows the spaces menu: each desk's name, what it
 * covers, its latest report and open tasks, then New desk.
 */
export function DesksCard({ space, spaceName, canEdit }: DesksCardProps) {
  const { desks, documents, error, add } = useDesks(space);
  const [adding, setAdding] = useState(false);
  if (desks === null && !error) return null;
  if (desks?.length === 0 && !canEdit) return null;

  return (
    <section className="dash-card desks-card" aria-labelledby="desks-title">
      <header className="dash-card-header">
        <div>
          <Heading level={2} id="desks-title">
            Desks
          </Heading>
          <p className="dash-card-sub">Research, reports and drafts for {spaceName}. Each desk has its own manager.</p>
        </div>
        {canEdit && !adding && (
          <button type="button" className="outline-button small" onClick={() => setAdding(true)}>
            New desk
          </button>
        )}
      </header>
      {adding && (
        <DeskForm
          submitLabel="Add desk"
          onSave={async (fields) => {
            const added = await add(fields);
            if (added) setAdding(false);
            return added !== null;
          }}
          onCancel={() => setAdding(false)}
        />
      )}
      {error && <p className="status error">{error}</p>}
      {desks && desks.length === 0 && !adding && <p className="hint">No desks yet. A desk researches one area of {spaceName}, like trust formation or accounting.</p>}
      {desks && desks.length > 0 && (
        <ul>
          {desks.map((desk) => {
            const latest = deskReports(desk, documents)[0];
            return (
              <li key={desk.id}>
                <a className="project-card desk-card" href={deskHash(space, desk.id)}>
                  <strong>{desk.name}</strong>
                  {desk.covers && <span className="hint desk-covers">{desk.covers}</span>}
                  {latest ? (
                    <span className="desk-latest">
                      <span className="hint">Latest report · {shortDate(latest.createdAt)}</span>
                      <span>{latest.name}</span>
                    </span>
                  ) : (
                    <span className="desk-latest hint">No reports yet.</span>
                  )}
                  <span className="project-card-facts">{openTasksLine(desk)}</span>
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
