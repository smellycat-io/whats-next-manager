import { useCallback, useEffect, useState } from "react";
import type { PlaceOrders } from "life-dashboard-shared-types";
import { type ApiClient, messageOf } from "life-dashboard-api-client";

export interface PlaceOrdersState {
  /** A Workspace Project's shared order of each place's tasks; none for any other Project. */
  ordersOf: (projectId: string) => PlaceOrders;
  /** Shows one place's order: as a move expects it, then as it was saved. */
  show: (projectId: string, place: string, taskIds: string[]) => void;
  error: string | null;
}

/** The team's order of each place's tasks, for these Workspace Projects (LIST.md, Order). Moves change them (`useSprintPlaces`). */
export function usePlaceOrders(api: ApiClient, projectIds: string[]): PlaceOrdersState {
  const [orders, setOrders] = useState<Record<string, PlaceOrders>>({});
  const [error, setError] = useState<string | null>(null);
  const key = [...projectIds].sort().join(",");

  useEffect(() => {
    setOrders({});
    let current = true;
    for (const projectId of key ? key.split(",") : []) {
      api.listPlaceOrders(projectId).then(
        (loaded) => current && setOrders((now) => ({ ...now, [projectId]: loaded })),
        (loadError) => current && setError(`Couldn't load the team's order: ${messageOf(loadError)}`),
      );
    }
    return () => {
      current = false;
    };
  }, [api, key]);

  const ordersOf = useCallback((projectId: string) => orders[projectId] ?? {}, [orders]);
  const show = useCallback((projectId: string, place: string, taskIds: string[]) => setOrders((now) => ({ ...now, [projectId]: { ...now[projectId], [place]: taskIds } })), []);
  return { ordersOf, show, error };
}
