import { useEffect, useState } from "react";
import { authSession } from "../api";

/** The signed-in user's id, or null until it's read. */
export function useCurrentUserId(): string | null {
  const [userId, setUserId] = useState<string | null>(null);
  useEffect(() => {
    void authSession.getUserId().then(setUserId, () => setUserId(null));
  }, []);
  return userId;
}
