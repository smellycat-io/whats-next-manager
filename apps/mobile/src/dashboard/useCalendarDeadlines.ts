import { useEffect, useState } from "react";
import type { DriveSpace } from "life-dashboard-api-client";
import type { CalendarDeadline } from "life-dashboard-shared-types";
import { useServices } from "../services";

/** The calendar's deadlines: Home's every one, or the space's own. None while loading or if they can't be. */
export function useCalendarDeadlines(space: DriveSpace): CalendarDeadline[] {
  const { api } = useServices();
  const [deadlines, setDeadlines] = useState<CalendarDeadline[]>([]);
  const { kind, id } = space;
  useEffect(() => {
    let current = true;
    setDeadlines([]);
    api.calendarDeadlines({ kind, id }).then((loaded) => current && setDeadlines(loaded), () => undefined);
    return () => {
      current = false;
    };
  }, [api, kind, id]);
  return deadlines;
}
