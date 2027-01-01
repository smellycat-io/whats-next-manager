/**
 * Data hooks both apps share (ARCHITECTURE.md): each takes the app's
 * ApiClient, so the web and the phone load and change things the same way.
 */
export * from "./useDeadlines";
export * from "./useDesksOf";
export * from "./useEpics";
export * from "./useSprintGoals";
export * from "./useTaskUpdates";
export * from "./useTrackers";
export * from "./useWorkspacePeople";
