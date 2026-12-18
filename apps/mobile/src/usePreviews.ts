import { useEffect, useState } from "react";
import type { Preview } from "life-dashboard-shared-types";
import { useServices } from "./services";

/**
 * The features still being built that this account sees (turned on at the
 * web's #previews page). Until they load, and if they can't, all are off.
 */
export function usePreviews(): ReadonlySet<Preview> {
  const { api } = useServices();
  const [on, setOn] = useState<ReadonlySet<Preview>>(new Set());
  useEffect(() => {
    api.getSettings().then((settings) => setOn(new Set(settings.previews)), () => undefined);
  }, [api]);
  return on;
}
