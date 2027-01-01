import { type ListGrouping, type ListGroupingOption, TASK_SORTS, type TaskSort } from "life-dashboard-task-rules";

export interface ShowOption {
  /** "" for the whole space. */
  id: string;
  label: string;
}

interface TaskControlsProps {
  /** Narrows the tasks to those matching every word (matchesSearch). */
  search: { value: string; onChange: (query: string) => void };
  /** What Show can narrow to; left out when there's only the whole space. */
  show?: { options: ShowOption[]; value: string; onChange: (id: string) => void };
  /** Left out on Kanban, whose columns are its grouping. Desk is offered only where the page has desks, Sprint only on a Workspace Project. */
  grouping?: { options: readonly ListGroupingOption[]; value: ListGrouping; onChange: (grouping: ListGrouping) => void };
  /** Left out where the order is the team's (LIST.md): grouped by Sprint, and a Workspace Project's Kanban. */
  sort?: { value: TaskSort; onChange: (sort: TaskSort) => void; label: string };
  /** "14 open tasks". */
  summary?: string;
}

/** List and Kanban's search, Show, Group by and Sort by (ARCHITECTURE.md, To-Dos view switcher). */
export function TaskControls({ search, show, grouping, sort, summary }: TaskControlsProps) {
  return (
    <div className="task-controls">
      <input
        type="search"
        className="task-search"
        aria-label="Search tasks"
        placeholder="Search tasks"
        value={search.value}
        onChange={(event) => search.onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") search.onChange("");
        }}
      />
      {show && (
        <label>
          Show
          <select value={show.value} onChange={(event) => show.onChange(event.target.value)}>
            {show.options.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {grouping && (
        <label>
          Group by
          <select value={grouping.value} onChange={(event) => grouping.onChange(event.target.value as ListGrouping)}>
            {grouping.options.map((option) => (
              <option key={option.key} value={option.key}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {sort && (
        <label>
          {sort.label}
          <select value={sort.value} onChange={(event) => sort.onChange(event.target.value as TaskSort)}>
            {TASK_SORTS.map((option) => (
              <option key={option.key} value={option.key}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {summary && <span className="hint">{summary}</span>}
    </div>
  );
}
