import { BUDGET_PLANS } from "life-dashboard-task-rules";
import { usePreview } from "../previews/Previews";
import type { TasksState } from "../tasks/useTasks";
import { BUDGET_HASH, BudgetPage, type BudgetScope } from "./BudgetPage";
import { Heading } from "../layout/Heading";

/** The Budget page while budgets are in preview. */
export function BudgetComingSoon() {
  const today = new Date();
  return (
    <div className="todos">
      <div className="todos-main budget-page">
        <header className="page-header">
          <div>
            <p className="hint">{today.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</p>
            <Heading level={1}>Budget</Heading>
          </div>
        </header>
        <BudgetPlans />
      </div>
    </div>
  );
}

/** A space's Budget view: its budget, or what budgets will do while they're in preview. */
export function BudgetView({ scope, tasksState }: { scope: BudgetScope; tasksState: TasksState }) {
  return usePreview("budget") ? <BudgetPage scope={scope} tasksState={tasksState} embedded /> : <BudgetPlans />;
}

/** What budgets will do, with its Coming soon badge. */
function BudgetPlans() {
  return (
    <section className="dash-card coming-soon" aria-labelledby="coming-soon-title">
      <span className="badge">Coming soon</span>
      <Heading level={2} id="coming-soon-title">Budgets are on the way</Heading>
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
  );
}

/** An Area dashboard's Goals and habits card, until goals are built (AREAS.md, Dashboard). */
export function GoalsComingSoonCard() {
  return (
    <section className="dash-card coming-soon-card" aria-labelledby="goals-soon-title">
      <header className="dash-card-header">
        <Heading level={2} id="goals-soon-title">Goals and habits</Heading>
        <span className="badge">Coming soon</span>
      </header>
      <div className="callout">
        <strong>Goals are on the way</strong>
        <p className="hint">Set what you’re working toward in this Area, and the habits that get you there.</p>
      </div>
    </section>
  );
}

/** A dashboard's Budget card while budgets are in preview. */
export function BudgetComingSoonCard() {
  return (
    <section className="dash-card coming-soon-card" aria-labelledby="budget-soon-title">
      <header className="dash-card-header">
        <Heading level={2} id="budget-soon-title">Budget</Heading>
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
