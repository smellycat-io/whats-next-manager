import type { TaskPerson } from "life-dashboard-task-rules";

interface PersonChipsProps {
  /** From taskPeople: the Lead (or NO_LEAD) first, then those Involved. */
  people: TaskPerson[];
  /** Initials only, as on List rows and Kanban cards; otherwise names. */
  compact?: boolean;
  /** Given, each named chip has a × to take that person off. */
  onRemove?: (userId: string) => void;
}

/** A task's people as chips (COLLABORATION.md, Task people), the one component for cards, rows and the task panel. */
export function PersonChips({ people, compact = false, onRemove }: PersonChipsProps) {
  return (
    <span className={`person-chips${compact ? " compact" : ""}`}>
      {people.map((person) => {
        const title = person.userId ? `${person.lead ? "Lead" : "Involved"}: ${person.name}` : person.name;
        const state = `${person.lead ? " lead" : ""}${person.pending ? " pending" : ""}${person.userId ? "" : " none"}`;
        return compact ? (
          <span key={person.userId || "no-lead"} className={`initial${state}`} title={title}>
            {person.initial}
          </span>
        ) : (
          <span key={person.userId || "no-lead"} className={`badge person-chip${state}`} title={title}>
            {person.name}
            {onRemove && person.userId && (
              <button type="button" className="quiet" aria-label={`Take ${person.name} off`} onClick={() => onRemove(person.userId)}>
                ×
              </button>
            )}
          </span>
        );
      })}
    </span>
  );
}
