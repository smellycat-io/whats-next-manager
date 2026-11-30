/** Where this environment's API and sign-in live. Public identifiers, not secrets. */
export interface AppConfig {
  apiUrl: string;
  userPoolId: string;
  webClientId: string;
}

// Served next to the page: the stack writes it on deploy, and the dev server
// serves config.local.json under this path (vite.config.ts). Loading it at
// startup keeps one build usable against any environment.
const CONFIG_PATH = "/config.json";
const FIELDS = ["apiUrl", "userPoolId", "webClientId"] as const;

async function loadConfig(): Promise<AppConfig> {
  const response = await fetch(CONFIG_PATH, { cache: "no-cache" });
  if (!response.ok) throw new Error(`Couldn't load ${CONFIG_PATH} (${response.status}); see apps/web/README.md`);
  const loaded: Partial<Record<(typeof FIELDS)[number], unknown>> = await response.json();
  for (const field of FIELDS) {
    if (typeof loaded[field] !== "string" || !loaded[field]) throw new Error(`${CONFIG_PATH} has no ${field}`);
  }
  return loaded as AppConfig;
}

export const config: AppConfig = await loadConfig();
