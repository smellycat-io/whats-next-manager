import { useEffect, useState } from "react";
import { filterFromHash, type TaskFilter } from "./filter";

/** The sidebar's current filter, read from the URL fragment and kept in step with it. */
export function useTaskFilter(): TaskFilter {
  const [filter, setFilter] = useState(() => filterFromHash(window.location.hash));
  useEffect(() => {
    const follow = () => setFilter(filterFromHash(window.location.hash));
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, []);
  return filter;
}
