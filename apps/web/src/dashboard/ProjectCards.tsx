import { useState, type ReactNode } from "react";
import { type ProjectCard, whenDue } from "life-dashboard-task-rules";
import { hashFor } from "../tasks/filter";
import { Heading } from "../layout/Heading";

/** Programs the table shows before "Show all N programs". */
const PROGRAMS_SHOWN = 8;

interface ProjectCardsProps {
  /** "Projects", "Programs" (shown as a table), or "In Legal" on an Area. */
  title: string;
  cards: ProjectCard[];
  today: string;
  /** Add project or Add program in the header: its label, and the form it opens, given a way to close it. */
  add?: { label: string; form: (close: () => void) => ReactNode };
  /** A last tile after the cards: an Area's "File a project or Workspace here". */
  tile?: ReactNode;
}

/**
 * Projects on Home and a Workspace, and what's filed under an Area, as
 * cards; programs on a Project, as a compact table with the most open
 * questions first (BUDGETS.md, Dashboards; AREAS.md, Dashboard).
 */
export function ProjectCards({ title, cards, today, add, tile }: ProjectCardsProps) {
  const [adding, setAdding] = useState(false);
  const [all, setAll] = useState(false);
  if (cards.length === 0 && !add && !tile) return null;
  const shown = title === "Programs" && !all ? cards.slice(0, PROGRAMS_SHOWN) : cards;
  return (
    <section className="dash-card project-cards" aria-labelledby="project-cards-title">
      <header className="dash-card-header">
        <div>
          <Heading level={2} id="project-cards-title">{title}</Heading>
          {title === "Programs" && cards.length > 0 && (
            <p className="dash-card-sub">
              {cards.length} program{cards.length === 1 ? "" : "s"}, most open questions first
            </p>
          )}
        </div>
        {add && !adding && (
          <button type="button" className="outline-button small" onClick={() => setAdding(true)}>
            {add.label}
          </button>
        )}
      </header>
      {add && adding && add.form(() => setAdding(false))}
      {title === "Programs" ? <ProgramTable cards={shown} /> : <ProjectList cards={shown} today={today} tile={tile} />}
      {title === "Programs" && cards.length > PROGRAMS_SHOWN && (
        <button type="button" className="link-button" onClick={() => setAll((open) => !open)}>
          {all ? "Show fewer" : `Show all ${cards.length} programs`}
        </button>
      )}
    </section>
  );
}

/** "None yet", or "1 of 3 done". */
const doneOf = ({ progress }: ProjectCard) => (progress.total === 0 ? "None yet" : `${progress.done} of ${progress.total} done`);

function ProgramTable({ cards }: { cards: ProjectCard[] }) {
  if (cards.length === 0) return <p className="hint">No programs yet.</p>;
  return (
    <table className="program-table">
      <thead>
        <tr>
          <th scope="col">Program</th>
          <th scope="col">Tasks</th>
          <th scope="col">Questions</th>
        </tr>
      </thead>
      <tbody>
        {cards.map((card) => (
          <tr key={card.key}>
            <th scope="row">{card.name}</th>
            <td>
              {doneOf(card)}
              {card.progress.overdue > 0 && <span className="badge over">{card.progress.overdue} overdue</span>}
            </td>
            <td>{card.openQuestions}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ProjectList({ cards, today, tile }: { cards: ProjectCard[]; today: string; tile?: ReactNode }) {
  if (cards.length === 0 && !tile) return <p className="hint">No projects yet.</p>;
  return (
    <ul>
      {cards.map((card) => (
        <li key={card.key}>
          <a className="project-card" href={hashFor(card.opens)}>
            <span className="project-card-top">
              <strong>{card.name}</strong>
              {card.progress.overdue > 0 && <span className="badge over">{card.progress.overdue} overdue</span>}
            </span>
            <span className="hint">{card.detail}</span>
            <progress value={card.progress.done} max={Math.max(card.progress.total, 1)} aria-label={doneOf(card)} />
            <span className="project-card-facts">
              <span>{doneOf(card)}</span>
              <span>{card.progress.nextDue ? `Next due ${whenDue(card.progress.nextDue, today)}` : "Nothing due"}</span>
              <span>{card.openQuestions === 0 ? "No open questions" : `${card.openQuestions} open question${card.openQuestions === 1 ? "" : "s"}`}</span>
            </span>
          </a>
        </li>
      ))}
      {tile && <li>{tile}</li>}
    </ul>
  );
}
