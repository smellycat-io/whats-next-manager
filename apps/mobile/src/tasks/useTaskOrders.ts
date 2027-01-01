import { useCallback, useEffect, useState } from "react";
import type { TaskOrders } from "life-dashboard-shared-types";
import { messageOf } from "life-dashboard-api-client";
import { useServices } from "../services";

/** The signed-in person's own order for each list (ARCHITECTURE.md, Reordering by hand), shared with the web; a new order shows at once. */
export function useTaskOrders() {
  const { api } = useServices();
  const [orders, setOrders] = useState<TaskOrders>({});
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.listTaskOrders().then(setOrders, () => undefined);
  }, [api]);
  const saveOrder = useCallback(
    async (listKey: string, taskIds: string[]) => {
      setOrders((current) => ({ ...current, [listKey]: taskIds }));
      try {
        await api.saveTaskOrder(listKey, taskIds);
        setError(null);
      } catch (saveError) {
        setError(`Couldn't save the new order: ${messageOf(saveError)}`);
      }
    },
    [api],
  );
  return { orders, saveOrder, error };
}

export type TaskOrdersState = ReturnType<typeof useTaskOrders>;
