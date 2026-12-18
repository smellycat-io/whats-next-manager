import { useCallback, useState } from "react";

const STORAGE_KEY = "whats-next:list-visits";

function stored(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as Record<string, number>;
  } catch {
    return {};
  }
}

/**
 * How often each Area, Workspace and project page has been opened in this
 * browser, by filterKey, for the spaces menu's Most used (BUDGETS.md,
 * Dashboards). The web's twin of the phone's useListVisits, with the same
 * storage key.
 */
export function useSpaceVisits() {
  const [visits, setVisits] = useState<Record<string, number>>(stored);
  const recordVisit = useCallback((key: string) => {
    const next = { ...stored(), [key]: (stored()[key] ?? 0) + 1 };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Private browsing can refuse storage; the order just won't remember.
    }
    setVisits(next);
  }, []);
  return { visits, recordVisit };
}
