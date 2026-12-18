import type { Budget } from "life-dashboard-shared-types";
import { dollars as money, mostOver } from "life-dashboard-task-rules";
import { Heading } from "../layout/Heading";

interface BudgetPreviewProps {
  budget: Budget;
  /** The Budget page, scoped to this space. */
  href: string;
}

/**
 * The budget card (BUDGETS.md, Dashboards): what's left over so far,
 * income and expenses against their budgets, and the line most over.
 */
export function BudgetPreview({ budget, href }: BudgetPreviewProps) {
  const { income, expense } = budget.total;
  const over = mostOver(budget.placed);
  return (
    <section className="dash-card budget-preview" aria-labelledby="budget-preview-title">
      <header className="dash-card-header">
        <Heading level={2} id="budget-preview-title">Budget</Heading>
        <a className="dash-card-link" href={href}>
          Open budget
        </a>
      </header>
      <p className="budget-left">
        <strong className={income.actual - expense.actual < 0 ? "over" : undefined}>{money(income.actual - expense.actual)}</strong>
        <span className="hint">Left over so far</span>
      </p>
      <Meter label="Income" actual={income.actual} budgeted={income.budgeted} />
      <Meter label="Expenses" actual={expense.actual} budgeted={expense.budgeted} />
      {over && (
        <p className="budget-over">
          <span className="badge over">Over</span> {over.category}, by {money((over.actual ?? 0) - over.budgeted)}
        </p>
      )}
    </section>
  );
}

export function Meter({ label, actual, budgeted }: { label: string; actual: number; budgeted: number }) {
  return (
    <div className="meter">
      <div className="meter-label">
        <span>{label}</span>
        <span>
          <strong>{money(actual)}</strong> of {money(budgeted)}
        </span>
      </div>
      <progress value={Math.min(actual, budgeted || actual)} max={budgeted || Math.max(actual, 1)} aria-label={`${label}: ${money(actual)} of ${money(budgeted)}`} />
    </div>
  );
}
