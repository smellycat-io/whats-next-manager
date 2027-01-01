import { useCallback, useEffect, useState } from "react";
import type { PlaceOrders } from "life-dashboard-shared-types";
import { type ApiClient, messageOf } from "life-dashboard-api-client";

export interface PlaceOrdersState {
  orders: PlaceOrders;
  error: string | null;
  /** Saves one place's order for the whole team; it shows at once. */
  save: (place: string, taskIds: string[]) => Promise<void>;
}

/** A Workspace Project's shared order of each place's tasks (LIST.md, Order); none for any other page. */
export function usePlaceOrders(api: ApiClient, projectId: string | null): PlaceOrdersState {
  const [orders, setOrders] = useState<PlaceOrders>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setOrders({});
    if (!projectId) return;
    let current = true;
    api.listPlaceOrders(projectId).then(
      (loaded) => current && setOrders(loaded),
      (loadError) => current && setError(`Couldn't load the team's order: ${messageOf(loadError)}`),
    );
    return () => {
      current = false;
    };
  }, [api, projectId]);

  const save = useCallback(
    async (place: string, taskIds: string[]) => {
      if (!projectId) return;
      setOrders((current) => ({ ...current, [place]: taskIds }));
      try {
        const saved = await api.savePlaceOrder(projectId, place, taskIds);
        setOrders((current) => ({ ...current, [place]: saved.taskIds }));
        setError(null);
      } catch (saveError) {
        setError(`Couldn't save the new order: ${messageOf(saveError)}`);
      }
    },
    [api, projectId],
  );

  return { orders, error, save };
}
