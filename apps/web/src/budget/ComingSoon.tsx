import { BUDGET_PLANS } from "life-dashboard-task-rules";
import { BUDGET_HASH } from "./BudgetPage";

/** The Budget page while budgets are in preview. */
export function BudgetComingSoon() {
  const today = new Date();
  return (
    <div className="todos">
      <div className="todos-main budget-page">
        <header className="page-header">
          <div>
            <p className="hint">{today.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</p>
            <h1>Budget</h1>
          </div>
        </header>
        <section className="dash-card coming-soon" aria-labelledby="coming-soon-title">
          <span className="badge">Coming soon</span>
          <h2 id="coming-soon-title">Budgets are on the way</h2>
          <p className="hint">We’re still building budgets. Here’s what they’ll do.</p>
          <ul>
            {BUDGET_PLANS.map(({ name, about }) => (
              <li key={name}>
                <strong>{name}</strong>
                <span className="hint">{about}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

/** A dashboard's Budget card while budgets are in preview. */
export function BudgetComingSoonCard() {
  return (
    <section className="dash-card coming-soon-card" aria-labelledby="budget-soon-title">
      <header className="dash-card-header">
        <h2 id="budget-soon-title">Budget</h2>
        <span className="badge">Coming soon</span>
      </header>
      <div className="callout">
        <strong>Budgets are on the way</strong>
        <p className="hint">Track what you expect to earn and spend, and see what’s left over.</p>
      </div>
      <a className="button-link" href={BUDGET_HASH}>
        See what’s coming
      </a>
    </section>
  );
}
