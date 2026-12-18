import { useState, type FormEvent } from "react";
import type { DriveSpace } from "life-dashboard-api-client";
import { BUDGET_LINE_KINDS, type BudgetAmounts, type BudgetLine, type BudgetLineKind, type BudgetPart, type BudgetTotals } from "life-dashboard-shared-types";
import { dollars } from "life-dashboard-task-rules";
import { hashFor } from "../tasks/filter";
import { MoneyField } from "./MoneyField";
import { useBudget } from "./useBudget";
import { Heading } from "../layout/Heading";

const KIND_LABELS: Record<BudgetLineKind, string> = { income: "Income", expense: "Expenses" };
const PART_LABELS: Record<BudgetPart["kind"], string> = { program: "Program", project: "Project", task: "Task", area: "Area", workspace: "Workspace" };

interface BudgetSectionProps {
  space: DriveSpace;
  /** A program's budget, within the space; the space's own when absent. */
  programId?: string;
  canEdit: boolean;
  /** Opens a task the budget counts, where the page can. */
  onOpenTask?: (taskId: string) => void;
}

const net = (totals: BudgetTotals): BudgetAmounts => ({
  budgeted: totals.income.budgeted - totals.expense.budgeted,
  actual: totals.income.actual - totals.expense.actual,
});

function Amounts({ amounts }: { amounts: BudgetAmounts }) {
  return (
    <>
      <span>{dollars(amounts.budgeted)}</span>
      <span className="muted"> budgeted · </span>
      <span>{dollars(amounts.actual)}</span>
      <span className="muted"> actual</span>
    </>
  );
}

/**
 * A dashboard's budget (BUDGETS.md): what it all adds up to, its own
 * income and expense lines, and the programs, projects and tasks whose
 * totals add into it.
 */
export function BudgetSection({ space, programId, canEdit, onOpenTask }: BudgetSectionProps) {
  const { budget, error, add, update, remove } = useBudget(space, programId);

  return (
    <section className="budget" aria-label="Budget">
      <Heading level={2}>Budget</Heading>
      {error && <p className="status error">{error}</p>}
      {!budget ? (
        !error && <p className="empty">Loading…</p>
      ) : (
        <>
          <dl className="budget-totals">
            <dt>Income</dt>
            <dd>
              <Amounts amounts={budget.total.income} />
            </dd>
            <dt>Expenses</dt>
            <dd>
              <Amounts amounts={budget.total.expense} />
            </dd>
            <dt>Net</dt>
            <dd className={net(budget.total).budgeted < 0 ? "negative" : undefined}>
              <Amounts amounts={net(budget.total)} />
            </dd>
          </dl>

          {BUDGET_LINE_KINDS.map((kind) => {
            const lines = budget.lines.filter((line) => line.kind === kind);
            if (lines.length === 0) return null;
            return (
              <table key={kind} className="budget-lines">
                <caption>{KIND_LABELS[kind]}</caption>
                <thead>
                  <tr>
                    <th>Category</th>
                    <th>Budgeted</th>
                    <th>Actual</th>
                    <th>Notes</th>
                    {canEdit && <th aria-label="Delete" />}
                  </tr>
                </thead>
                <tbody>
                  {lines.map((line) => (
                    <LineRow key={line.id} line={line} canEdit={canEdit} onUpdate={(fields) => void update(line.id, fields)} onDelete={() => void remove(line.id)} />
                  ))}
                </tbody>
              </table>
            );
          })}
          {canEdit && <NewLine onAdd={add} />}

          {budget.parts.length > 0 && (
            <>
              <Heading level={3}>Adds up from</Heading>
              <ul className="budget-parts">
                {budget.parts.map((part) => (
                  <li key={`${part.kind}-${part.id}`}>
                    <span className="muted">{PART_LABELS[part.kind]}</span> <PartName part={part} onOpenTask={onOpenTask} />
                    <span className="budget-part-amounts">
                      {(part.totals.income.budgeted > 0 || part.totals.income.actual > 0) && (
                        <span>
                          In <Amounts amounts={part.totals.income} />
                        </span>
                      )}
                      <span>
                        Out <Amounts amounts={part.totals.expense} />
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  );
}

function PartName({ part, onOpenTask }: { part: BudgetPart; onOpenTask?: (taskId: string) => void }) {
  if (part.kind === "project" || part.kind === "area" || part.kind === "workspace") return <a href={hashFor({ kind: part.kind, id: part.id })}>{part.name}</a>;
  if (part.kind === "task" && onOpenTask) {
    return (
      <button type="button" className="link-button" onClick={() => onOpenTask(part.id)}>
        {part.name}
      </button>
    );
  }
  return <strong>{part.name}</strong>;
}

function LineRow({ line, canEdit, onUpdate, onDelete }: { line: BudgetLine; canEdit: boolean; onUpdate: (fields: Partial<BudgetLine>) => void; onDelete: () => void }) {
  const [category, setCategory] = useState(line.category);
  const [notes, setNotes] = useState(line.notes ?? "");
  if (!canEdit) {
    return (
      <tr>
        <td>{line.category}</td>
        <td>{dollars(line.budgeted)}</td>
        <td>{line.actual === null ? "" : dollars(line.actual)}</td>
        <td>{line.notes}</td>
      </tr>
    );
  }
  return (
    <tr>
      <td>
        <input aria-label="Category" value={category} onChange={(event) => setCategory(event.target.value)} onBlur={() => category.trim() && category !== line.category && onUpdate({ category })} />
      </td>
      <td>
        <MoneyField label="Budgeted" value={line.budgeted} onCommit={(budgeted) => onUpdate({ budgeted: budgeted ?? 0 })} />
      </td>
      <td>
        <MoneyField label="Actual" value={line.actual} onCommit={(actual) => onUpdate({ actual })} />
      </td>
      <td>
        <input aria-label="Notes" value={notes} onChange={(event) => setNotes(event.target.value)} onBlur={() => notes !== (line.notes ?? "") && onUpdate({ notes: notes || null })} />
      </td>
      <td>
        <button type="button" className="quiet" aria-label={`Delete ${line.category}`} onClick={onDelete}>
          ×
        </button>
      </td>
    </tr>
  );
}

/** A form for one new line: income or expense, its category and budgeted amount. */
export function NewLine({ onAdd }: { onAdd: (line: Partial<BudgetLine>) => Promise<boolean> }) {
  const [kind, setKind] = useState<BudgetLineKind>("expense");
  const [category, setCategory] = useState("");
  const [budgeted, setBudgeted] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    const amount = Number(budgeted.replace(/[$,\s]/g, ""));
    if (!category.trim() || !Number.isFinite(amount) || amount < 0) return;
    if (await onAdd({ kind, category: category.trim(), budgeted: amount })) {
      setCategory("");
      setBudgeted("");
    }
  }

  return (
    <form className="budget-new-line" onSubmit={submit} aria-label="New budget line">
      <select aria-label="Kind" value={kind} onChange={(event) => setKind(event.target.value as BudgetLineKind)}>
        <option value="income">Income</option>
        <option value="expense">Expense</option>
      </select>
      <input aria-label="New line's category" placeholder="Category, e.g. Venue or Grant" value={category} onChange={(event) => setCategory(event.target.value)} />
      <input aria-label="New line's budgeted amount" inputMode="decimal" placeholder="$ Budgeted" value={budgeted} onChange={(event) => setBudgeted(event.target.value)} />
      <button type="submit" disabled={!category.trim() || !budgeted.trim()}>
        Add line
      </button>
    </form>
  );
}
