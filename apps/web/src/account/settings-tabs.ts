/** The settings page's address: Account in the sidebar. */
export const ACCOUNT_HASH = "#account";
/** Where the Profile page used to be, before it became a settings tab. */
const OLD_PROFILE_HASH = "#profile";

/** The settings page's tabs (wireframes, Your settings), in order. */
export const SETTINGS_TABS = [
  { view: "profile", label: "Profile" },
  { view: "tasks", label: "Tasks" },
  { view: "notifications", label: "Notifications" },
  { view: "plan", label: "Plan" },
] as const;

export type SettingsTab = (typeof SETTINGS_TABS)[number]["view"];

/** A tab's address: #account for Profile, #account/<tab> for the rest. */
export function settingsHash(tab: SettingsTab): string {
  return tab === "profile" ? ACCOUNT_HASH : `${ACCOUNT_HASH}/${tab}`;
}

/** The tab an address opens, or null when it isn't the settings page. An unknown tab opens Profile. */
export function settingsTabOf(hash: string): SettingsTab | null {
  if (hash === OLD_PROFILE_HASH || hash === ACCOUNT_HASH) return "profile";
  if (!hash.startsWith(`${ACCOUNT_HASH}/`)) return null;
  const name = hash.slice(ACCOUNT_HASH.length + 1);
  return SETTINGS_TABS.find(({ view }) => view === name)?.view ?? "profile";
}
