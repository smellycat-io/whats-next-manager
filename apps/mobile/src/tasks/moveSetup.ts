import { createContext, useContext } from "react";
import type { MoveSetup } from "life-dashboard-app-hooks";

/** What moving a task needs from the app, set once by the main screen: who's moving, reloading, and its one Undo (LIST.md, Moving a task). */
export const MoveSetupContext = createContext<MoveSetup>({ moverId: null, afterMove: async () => undefined, offerUndo: () => undefined });

export const useMoveSetup = () => useContext(MoveSetupContext);
