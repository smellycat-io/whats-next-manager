import { type ProjectCard, whenDue } from "life-dashboard-task-rules";
import { hashFor } from "../tasks/filter";

/** Projects on Home and a Workspace, programs on a Project (BUDGETS.md, Dashboards). */
export function ProjectCards({ title, cards, today }: { title: "Projects" | "Programs"; cards: ProjectCard[]; today: string }) {
  if (cards.length === 0) return null;
  return (
    <section className="dash-card project-cards" aria-labelledby="project-cards-title">
      <header className="dash-card-header">
        <h2 id="project-cards-title">{title}</h2>
      </header>
      <ul>
        {cards.map((card) => {
          const body = (
            <>
              <span className="project-card-top">
                <strong>{card.name}</strong>
                {card.progress.overdue > 0 && <span className="badge over">{card.progress.overdue} overdue</span>}
              </span>
              <span className="hint">{card.detail}</span>
              <progress value={card.progress.done} max={Math.max(card.progress.total, 1)} aria-label={`${card.progress.done} of ${card.progress.total} done`} />
              <span className="project-card-facts">
                <span>
                  {card.progress.done} of {card.progress.total} done
                </span>
                <span>{card.progress.nextDue ? `Next due ${whenDue(card.progress.nextDue, today)}` : "Nothing due"}</span>
                <span>{card.openQuestions === 0 ? "No open questions" : `${card.openQuestions} open question${card.openQuestions === 1 ? "" : "s"}`}</span>
              </span>
            </>
          );
          return (
            <li key={card.key}>
              <a className="project-card" href={hashFor({ kind: "project", id: card.projectId })}>
                {body}
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** "today", "tomorrow" or "Dec 22". */
