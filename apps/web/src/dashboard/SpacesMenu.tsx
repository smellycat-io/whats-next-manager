import { useState } from "react";
import { filterKey, ladderLayout, spacesByMostUsed, type SpaceItem, type TaskDirectory } from "life-dashboard-task-rules";
import { hashFor } from "../tasks/filter";
import { LADDER_HASH } from "../ladder/LadderPage";
import { useSpaceVisits } from "./useSpaceVisits";

interface SpacesMenuProps {
  items: SpaceItem[];
  directory: TaskDirectory;
  /** The space whose dashboard this is, highlighted; none on Home. */
  current?: { kind: SpaceItem["kind"]; id: string };
}

/**
 * "Areas, workspaces and projects" (BUDGETS.md, Dashboards): every space
 * in Priority Ladder order (spaces with no level in a callout first, empty
 * levels named in one line), or by most used on this device.
 */
export function SpacesMenu({ items, directory, current }: SpacesMenuProps) {
  const [order, setOrder] = useState<"ladder" | "used">("ladder");
  const { visits } = useSpaceVisits();
  const layout = ladderLayout(items, directory);
  const levelName = (item: SpaceItem) => directory.levelsByUrgency().find((level) => level.id === item.levelId)?.name ?? "No level";
  const chip = (item: SpaceItem, showLevel: boolean) => (
    <li key={filterKey(item)}>
      <a className={`space-chip${current && filterKey(current) === filterKey(item) ? " current" : ""}`} href={hashFor(item)} aria-current={current && filterKey(current) === filterKey(item) ? "page" : undefined}>
        <span>
          <span className="space-chip-name">{item.name}</span>
          <span className="space-chip-detail">{showLevel ? `${item.detail} · ${levelName(item)}` : item.detail}</span>
        </span>
        <span className="space-chip-count" aria-label={`${item.openCount} open`}>
          {item.openCount}
        </span>
      </a>
    </li>
  );

  return (
    <section className="dash-card spaces-menu" aria-labelledby="spaces-menu-title">
      <header className="dash-card-header">
        <div>
          <h2 id="spaces-menu-title">Areas, workspaces and projects</h2>
          <p className="dash-card-sub">{order === "ladder" ? "Most basic needs first" : "Most visited first"}</p>
        </div>
        <div className="segmented" role="group" aria-label="Order">
          <button type="button" aria-pressed={order === "ladder"} onClick={() => setOrder("ladder")}>
            Ladder order
          </button>
          <button type="button" aria-pressed={order === "used"} onClick={() => setOrder("used")}>
            Most used
          </button>
        </div>
      </header>
      {order === "ladder" ? (
        <>
          {layout.unplaced.length > 0 && (
            <div className="unplaced-callout">
              <div className="unplaced-text">
                <strong>
                  {layout.unplaced.length} space{layout.unplaced.length === 1 ? " isn’t" : "s aren’t"} on your ladder yet
                </strong>
                <span className="hint">Until {layout.unplaced.length === 1 ? "it is, its" : "they are, their"} tasks sort after everything else.</span>
              </div>
              <a className="button-link primary-link" href={LADDER_HASH}>
                Place {layout.unplaced.length === 1 ? "it" : "them"}
              </a>
              <ul className="space-chips">{layout.unplaced.map((item) => chip(item, false))}</ul>
            </div>
          )}
          <ol className="ladder-groups">
            {layout.levels.map((group) => (
              <li key={group.levelId}>
                <div className="ladder-level">
                  <span className="ladder-position">{group.position}</span>
                  {group.name}
                </div>
                <ul className="space-chips">{group.items.map((item) => chip(item, false))}</ul>
              </li>
            ))}
          </ol>
          {layout.emptyLine && <p className="hint">{layout.emptyLine}</p>}
        </>
      ) : (
        <ul className="space-chips most-used">{spacesByMostUsed(items, visits).map((item) => chip(item, true))}</ul>
      )}
      <a className="dash-card-link" href={LADDER_HASH}>
        Edit ladder
      </a>
    </section>
  );
}
