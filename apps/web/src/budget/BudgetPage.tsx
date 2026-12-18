import { useEffect, useState } from "react";
import type { DriveSpace } from "life-dashboard-api-client";
import { type Budget, type BudgetLine, type BudgetPart, can, type PlacedBudgetLine } from "life-dashboard-shared-types";
import { dollars, type TaskDirectory } from "life-dashboard-task-rules";
import { api } from "../api";
import { messageOf } from "../errors";
import { Meter } from "../dashboard/BudgetPreview";
import { CostAnswer } from "../dashboard/OpenQuestions";
import type { TasksState } from "../tasks/useTasks";
import { NewLine } from "./BudgetSection";

export const BUDGET_HASH = "#budget";

/** What the Budget page covers: everything (null), or one Workspace, project or Area. */
export type BudgetScope = { kind: "workspace" | "project" | "area"; id: string } | null;

/** The Budget page's address for a scope. */
export function budgetHash(scope: BudgetScope): string {
  return scope ? `${BUDGET_HASH}/${scope.kind}/${encodeURIComponent(scope.id)}` : BUDGET_HASH;
}

/** The Budget page's scope from the address, or undefined when it isn't the Budget page. */
export function budgetScopeFromHash(hash: string): BudgetScope | undefined {
  if (hash === BUDGET_HASH) return null;
  const match = /^#budget\/(workspace|project|area)\/(.+)$/.exec(hash);
  return match ? { kind: match[1] as "workspace" | "project" | "area", id: decodeURIComponent(match[2]) } : undefined;
}

interface ScopeChoice {
  scope: NonNullable<BudgetScope>;
  name: string;
  canEdit: boolean;
}

/** Every space whose budget the person can see: Workspaces with their Projects, other projects, then Areas. */
function scopeChoices(directory: TaskDirectory): ScopeChoice[] {
  const sees = (role: Parameters<typeof can>[0] | null) => role === null || can(role, "budget", "view");
  const edits = (role: Parameters<typeof can>[0] | null) => role === null || can(role, "budget", "edit");
  const projectChoice = (project: ReturnType<TaskDirectory["projectsByName"]>[number]): ScopeChoice => ({ scope: { kind: "project", id: project.id }, name: project.name, canEdit: edits(project.role) });
  return [
    ...directory.workspacesByName().flatMap((workspace) => [
      ...(sees(workspace.role) ? [{ scope: { kind: "workspace" as const, id: workspace.id }, name: workspace.name, canEdit: edits(workspace.role) }] : []),
      ...directory.projectsInWorkspace(workspace.id).filter((project) => sees(project.role)).map(projectChoice),
    ]),
    ...directory.projectsByName().filter((project) => !project.workspaceId && sees(project.role)).map(projectChoice),
    ...directory.areasByName().map((area) => ({ scope: { kind: "area" as const, id: area.id }, name: area.name, canEdit: true })),
  ];
}

/**
 * The Budget page (BUDGETS.md, Budget page): totals for income, expenses
 * and left over, where it comes from, and every line, for everything the
 * person can see or one space.
 */
export function BudgetPage({ scope, tasksState }: { scope: BudgetScope; tasksState: TasksState }) {
  const { directory } = tasksState;
  const choices = scopeChoices(directory);
  const chosen = scope && choices.find((choice) => choice.scope.kind === scope.kind && choice.scope.id === scope.id);
  const space: DriveSpace = scope ?? { kind: "home", id: "me" };
  const [budget, setBudget] = useState<Budget | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  // Where a new line goes on Everything: the first space the person can edit.
  const editable = choices.filter((choice) => choice.canEdit);
  const [addTo, setAddTo] = useState<string>("");
  const target = chosen?.canEdit ? chosen : editable.find((choice) => `${choice.scope.kind}/${choice.scope.id}` === addTo) ?? (scope ? undefined : editable[0]);

  async function load() {
    try {
      setBudget(await api.budget(space));
      setError(null);
    } catch (loadError) {
      setError(`Couldn't load the budget: ${messageOf(loadError)}`);
    }
  }
  useEffect(() => {
    setBudget(null);
    void load();
  }, [space.kind, space.id]);

  async function add(line: Partial<BudgetLine>): Promise<boolean> {
    if (!target) return false;
    try {
      await api.addBudgetLine(target.scope, line);
      await load();
      setAdding(false);
      return true;
    } catch (addError) {
      setError(`Couldn't add the line: ${messageOf(addError)}`);
      return false;
    }
  }

  const today = new Date();
  return (
    <div className="todos">
      <div className="todos-main budget-page">
        <header className="page-header">
          <div>
            <p className="hint">{today.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</p>
            <h1>Budget</h1>
          </div>
          {(chosen?.canEdit || (!scope && editable.length > 0)) && (
            <button type="button" className="primary" onClick={() => setAdding((open) => !open)} aria-expanded={adding}>
              Add a line
            </button>
          )}
        </header>
        <nav className="scope-chips" aria-label="What the budget covers">
          <a className="chip" href={budgetHash(null)} aria-current={scope === null ? "page" : undefined}>
            Everything
          </a>
          {choices.map((choice) => (
            <a key={`${choice.scope.kind}/${choice.scope.id}`} className="chip" href={budgetHash(choice.scope)} aria-current={chosen === choice ? "page" : undefined}>
              {choice.name}
            </a>
          ))}
        </nav>
        {adding && (
          <div className="dash-card">
            {!scope && (
              <label className="field inline">
                Where
                <select value={target ? `${target.scope.kind}/${target.scope.id}` : ""} onChange={(event) => setAddTo(event.target.value)}>
                  {editable.map((choice) => (
                    <option key={`${choice.scope.kind}/${choice.scope.id}`} value={`${choice.scope.kind}/${choice.scope.id}`}>
                      {choice.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <NewLine onAdd={add} />
          </div>
        )}
        {error && <p className="status error">{error}</p>}
        {scope && !chosen && <p className="status error">You can't see this space's budget.</p>}
        {!budget ? (
          !error && <p className="empty">Loading…</p>
        ) : (
          <>
            <Totals budget={budget} />
            <UnknownCosts rows={budget.placed.filter((row) => row.costUnknown)} tasksState={tasksState} onAnswered={() => void load()} />
            {(scope === null || scope.kind === "workspace") && <WhereItComesFrom parts={budget.parts} />}
            <LinesTable title="Income" rows={budget.placed.filter((row) => row.kind === "income")} leftLabel="Still to come" />
            <LinesTable title="Expenses" rows={budget.placed.filter((row) => row.kind === "expense" && !row.costUnknown)} leftLabel="Left" />
          </>
        )}
      </div>
    </div>
  );
}

function Totals({ budget }: { budget: Budget }) {
  const { income, expense } = budget.total;
  const left = income.actual - expense.actual;
  return (
    <div className="budget-totals">
      <section className="dash-card">
        <h2>Income</h2>
        <p className="budget-figure">{dollars(income.actual)}</p>
        <Meter label="Income" actual={income.actual} budgeted={income.budgeted} />
      </section>
      <section className="dash-card">
        <h2>Expenses</h2>
        <p className="budget-figure">{dollars(expense.actual)}</p>
        <Meter label="Expenses" actual={expense.actual} budgeted={expense.budgeted} />
      </section>
      <section className="dash-card">
        <h2>Left over</h2>
        <p className={`budget-figure${left < 0 ? " over" : ""}`}>{dollars(left)}</p>
        <p className="hint">{dollars(income.budgeted - expense.budgeted)} budgeted</p>
      </section>
    </div>
  );
}

/** Each space under Everything or a Workspace, with its income, expenses and left over so far. */
function WhereItComesFrom({ parts }: { parts: BudgetPart[] }) {
  const spaces = parts.filter((part) => part.kind !== "task");
  if (spaces.length === 0) return null;
  return (
    <section className="budget-table-section" aria-labelledby="where-title">
      <h2 id="where-title">Where it comes from</h2>
      <table className="budget-table">
        <thead>
          <tr>
            <th>Space</th>
            <th className="money">Income so far</th>
            <th className="money">Expenses so far</th>
            <th className="money">Left over</th>
          </tr>
        </thead>
        <tbody>
          {spaces.map((part) => {
            const left = part.totals.income.actual - part.totals.expense.actual;
            return (
              <tr key={`${part.kind}/${part.id}`}>
                <td>{part.kind === "program" ? part.name : <a href={budgetHash({ kind: part.kind as "workspace" | "project" | "area", id: part.id })}>{part.name}</a>}</td>
                <td className="money">{dollars(part.totals.income.actual)}</td>
                <td className="money">{dollars(part.totals.expense.actual)}</td>
                <td className={`money${left < 0 ? " over" : ""}`}>{dollars(left)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

/**
 * Questions to be answered: tasks whose cost is unknown, each with a box for
 * the estimate when the person can edit that budget. An estimate takes it
 * off the list and into Expenses.
 */
function UnknownCosts({ rows, tasksState, onAnswered }: { rows: PlacedBudgetLine[]; tasksState: TasksState; onAnswered: () => void }) {
  const { allTasks, directory, updateTask } = tasksState;
  if (rows.length === 0) return null;
  return (
    <section className="dash-card" aria-labelledby="unknown-costs-title">
      <header className="dash-card-header">
        <div>
          <h2 id="unknown-costs-title">Questions to be answered</h2>
          <p className="dash-card-sub">
            {rows.length} cost{rows.length === 1 ? "" : "s"} not known yet
          </p>
        </div>
      </header>
      <ul className="question-list">
        {rows.map((row) => {
          const task = allTasks.find((each) => each.id === row.taskId);
          return (
            <li key={`${row.where.kind}/${row.where.id}/${row.taskId}`}>
              <p>
                How much will “{row.category}” cost? <span className="hint">{row.where.name}</span>
              </p>
              {task && directory.may(task, "budget", "edit") ? (
                <CostAnswer taskName={row.category} onSave={(estimatedCost) => void updateTask(task.id, { estimatedCost, costUnknown: false }).then(onAnswered)} />
              ) : (
                <p className="hint">Someone who can edit this budget can give the estimate.</p>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function LinesTable({ title, rows, leftLabel }: { title: string; rows: PlacedBudgetLine[]; leftLabel: string }) {
  return (
    <section className="budget-table-section" aria-labelledby={`${title}-title`}>
      <h2 id={`${title}-title`}>{title}</h2>
      {rows.length === 0 ? (
        <p className="hint">No {title.toLowerCase()} lines yet.</p>
      ) : (
        <table className="budget-table">
          <thead>
            <tr>
              <th>Category</th>
              <th>Where</th>
              <th className="money">Budgeted</th>
              <th className="money">Actual</th>
              <th className="money">{leftLabel}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const left = row.budgeted - (row.actual ?? 0);
              return (
                <tr key={`${row.where.kind}/${row.where.id}/${row.taskId ?? row.category}/${index}`}>
                  <td>{row.category}</td>
                  <td className="hint">{row.where.name}</td>
                  <td className="money">{dollars(row.budgeted)}</td>
                  <td className="money">{dollars(row.actual ?? 0)}</td>
                  <td className={`money${left < 0 ? " over" : ""}`}>{dollars(left)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}
