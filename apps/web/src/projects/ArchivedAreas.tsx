import { useEffect, useState } from "react";
import type { Area } from "life-dashboard-shared-types";
import { messageOf } from "life-dashboard-api-client";
import { api } from "../api";
import { Heading } from "../layout/Heading";

/** The person's archived Areas, each with Restore, which brings back it and its tasks. */
export function ArchivedAreas({ onRestored }: { onRestored: () => Promise<void> }) {
  const [archived, setArchived] = useState<Area[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .listAreas({ archived: true })
      .then((areas) => setArchived(areas.filter((area) => area.archived)))
      .catch((loadError) => setError(`Couldn't load archived Areas: ${messageOf(loadError)}`));
  }, []);

  async function restore(area: Area) {
    try {
      await api.restoreArea(area.id);
      setArchived((current) => current?.filter((each) => each.id !== area.id) ?? null);
      await onRestored();
    } catch (restoreError) {
      setError(`Couldn't restore ${area.name}: ${messageOf(restoreError)}`);
    }
  }

  return (
    <>
      <Heading level={2}>Archived Areas</Heading>
      {error && <p className="status error">{error}</p>}
      {archived?.length === 0 && <p className="hint">None. Archive an Area from its settings.</p>}
      {archived && archived.length > 0 && (
        <ul className="archived-areas">
          {archived.map((area) => (
            <li key={area.id}>
              {area.name}
              <button type="button" className="quiet" onClick={() => void restore(area)}>
                Restore
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
