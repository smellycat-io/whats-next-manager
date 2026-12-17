import { useEffect, useState } from "react";
import { api } from "../api";
import { messageOf } from "../errors";

/** The Areas Home's manager changes without asking, each of which can go back to asking first (HOME.md). */
export function AllowedAreas() {
  const [areas, setAreas] = useState<{ id: string; name: string }[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    api
      .homeAllowedAreas()
      .then((loaded) => current && setAreas(loaded))
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, []);

  async function stopAllowing(areaId: string) {
    try {
      await api.stopAllowingArea(areaId);
      setAreas((all) => all.filter((area) => area.id !== areaId));
    } catch (stopError) {
      setError(`Couldn't change that: ${messageOf(stopError)}`);
    }
  }

  if (!areas.length) return null;
  return (
    <p className="allowed-areas">
      Changes without asking in:{" "}
      {areas.map((area) => (
        <span key={area.id} className="badge">
          {area.name}
          <button type="button" className="quiet" aria-label={`Ask first in ${area.name}`} title="Ask first again" onClick={() => void stopAllowing(area.id)}>
            ×
          </button>
        </span>
      ))}
      {error && <span className="status error"> {error}</span>}
    </p>
  );
}
