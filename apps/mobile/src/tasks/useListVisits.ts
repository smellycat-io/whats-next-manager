import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useRef, useState } from "react";

const STORAGE_KEY = "whats-next:list-visits";

export interface ListVisits {
  visits: Record<string, number>;
  loaded: boolean;
  recordVisit: (key: string) => void;
}

/**
 * How often each to-do list has been opened on this phone, by filterKey,
 * so the most visited come first. `loaded` is false until they're read,
 * so the lists aren't ordered twice.
 */
export function useListVisits(): ListVisits {
  const [visits, setVisits] = useState<Record<string, number>>({});
  const [loaded, setLoaded] = useState(false);
  const latest = useRef(visits);

  useEffect(() => {
    void AsyncStorage.getItem(STORAGE_KEY)
      .then((saved) => {
        latest.current = saved ? (JSON.parse(saved) as Record<string, number>) : {};
        setVisits(latest.current);
      })
      .catch(() => undefined)
      .finally(() => setLoaded(true));
  }, []);

  const recordVisit = useCallback((key: string) => {
    latest.current = { ...latest.current, [key]: (latest.current[key] ?? 0) + 1 };
    void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(latest.current)).catch(() => undefined);
  }, []);

  return { visits, loaded, recordVisit };
}
