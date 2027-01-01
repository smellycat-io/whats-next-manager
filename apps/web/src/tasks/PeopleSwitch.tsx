import type { PersonChoice } from "life-dashboard-task-rules";

interface PeopleSwitchProps {
  /** From personChoices: Everyone, each person, No one yet. */
  choices: PersonChoice[];
  value: string;
  onChange: (id: string) => void;
}

/** Everyone, then each person on the Project, one click each (LIST.md, People switch): the List and Kanban by Lead. */
export function PeopleSwitch({ choices, value, onChange }: PeopleSwitchProps) {
  return (
    <div className="segmented people-switch" role="group" aria-label="Whose tasks">
      {choices.map((choice) => (
        <button key={choice.id || "everyone"} type="button" aria-pressed={choice.id === value} onClick={() => onChange(choice.id)}>
          {choice.label}
        </button>
      ))}
    </div>
  );
}
