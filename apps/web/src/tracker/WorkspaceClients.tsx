import { useEffect, useState } from "react";
import type { Project, TrackerRow } from "life-dashboard-shared-types";
import { assetTotals, formatCurrency, openQuestions } from "life-dashboard-task-rules";
import { api } from "../api";
import { hashFor } from "../tasks/filter";

interface ClientSummary {
  project: Project;
  rows: TrackerRow[] | null;
}

/**
 * A Workspace's dashboard: each of its Projects' trackers at a glance
 * (programs, open questions, assets), each linking to that Project's own.
 */
export function WorkspaceClients({ projects }: { projects: Project[] }) {
  const [summaries, setSummaries] = useState<ClientSummary[]>(projects.map((project) => ({ project, rows: null })));
  const ids = projects.map((project) => project.id).join(",");

  useEffect(() => {
    let current = true;
    setSummaries(projects.map((project) => ({ project, rows: null })));
    void Promise.all(
      projects.map(async (project) => ({ project, rows: await api.listTrackerRows({ kind: "project", id: project.id }).catch(() => []) })),
    ).then((loaded) => current && setSummaries(loaded));
    return () => {
      current = false;
    };
  }, [ids]);

  if (projects.length === 0) return null;
  return (
    <section className="workspace-clients" aria-label="Projects">
      {summaries.map(({ project, rows }) => {
        const totals = rows ? assetTotals(rows) : null;
        const count = (tab: TrackerRow["tab"]) => rows?.filter((row) => row.tab === tab).length ?? 0;
        return (
          <a key={project.id} className="client-card" href={hashFor({ kind: "project", id: project.id })}>
            <h3>{project.name}</h3>
            {rows === null ? (
              <p className="hint">Loading…</p>
            ) : rows.length === 0 ? (
              <p className="hint">No tracker yet</p>
            ) : (
              <>
                <p>
                  {count("programs")} programs · {count("operations")} to-dos · {count("assets")} assets
                </p>
                <p className="ask">{openQuestions(rows).length} open questions</p>
                {totals && (totals.owned > 0 || totals.promised > 0) && (
                  <p className="hint">
                    Owned {formatCurrency(String(totals.owned))} · Promised {formatCurrency(String(totals.promised))}
                  </p>
                )}
              </>
            )}
          </a>
        );
      })}
    </section>
  );
}
