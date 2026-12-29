/** Whether this tab is in view: refreshes skip a tick while it's hidden, so a background tab doesn't keep calling the API. */
export const pageIsVisible = () => document.visibilityState === "visible";
