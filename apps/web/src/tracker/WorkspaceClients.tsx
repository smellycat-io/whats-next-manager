import { useEffect, useState } from "react";
import type { BudgetTotals, Project, TrackerRow } from "life-dashboard-shared-types";
import { assetTotals, dollars, openQuestions } from "life-dashboard-task-rules";
import { api } from "../api";
import { hashFor } from "../tasks/filter";

interface ClientSummary {
  project: Project;
  rows: TrackerRow[] | null;
  /** Its budget, added up (BUDGETS.md). */
  budget: BudgetTotals | null;
}

/**
 * A Workspace's dashboard: each of its Projects' trackers at a glance
 * (programs, open questions, assets) and its budget, each linking to that
 * Project's own.
 */
export function WorkspaceClients({ projects, showBudgets }: { projects: Project[]; showBudgets: boolean }) {
  const [summaries, setSummaries] = useState<ClientSummary[]>(projects.map((project) => ({ project, rows: null, budget: null })));
  const ids = projects.map((project) => project.id).join(",");

  useEffect(() => {
    let current = true;
    setSummaries(projects.map((project) => ({ project, rows: null, budget: null })));
    void Promise.all(
      projects.map(async (project) => {
        const space = { kind: "project", id: project.id } as const;
        const [rows, budget] = await Promise.all([api.listTrackerRows(space).catch(() => []), showBudgets ? api.budget(space).then((loaded) => loaded.total, () => null) : Promise.resolve(null)]);
        return { project, rows, budget };
      }),
    ).then((loaded) => current && setSummaries(loaded));
    return () => {
      current = false;
    };
  }, [ids, showBudgets]);

  if (projects.length === 0) return null;
  return (
    <section className="workspace-clients" aria-label="Projects">
      {summaries.map(({ project, rows, budget }) => {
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
                    Owned {dollars(totals.owned)} · Promised {dollars(totals.promised)}
                  </p>
                )}
              </>
            )}
            {budget && (budget.income.budgeted > 0 || budget.expense.budgeted > 0) && (
              <p className="hint">
                Budget {dollars(budget.income.budgeted)} in · {dollars(budget.expense.budgeted)} out
              </p>
            )}
          </a>
        );
      })}
    </section>
  );
}
