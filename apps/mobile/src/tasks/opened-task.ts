import { createContext } from "react";

/**
 * The task last opened from a list, so its row stays marked when you come
 * back and you can carry on through the list task by task.
 */
export const OpenedTaskContext = createContext<string | null>(null);
