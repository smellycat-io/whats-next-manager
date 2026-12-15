/** Where this environment's API and sign-in live. Public identifiers, not secrets. */
export interface AppConfig {
  apiUrl: string;
  userPoolId: string;
  mobileClientId: string;
}

// Expo inlines EXPO_PUBLIC_ variables from apps/mobile/.env when it
// bundles, and only where each is read by its full name, as here.
const VALUES: Record<keyof AppConfig, string | undefined> = {
  apiUrl: process.env.EXPO_PUBLIC_API_URL,
  userPoolId: process.env.EXPO_PUBLIC_USER_POOL_ID,
  mobileClientId: process.env.EXPO_PUBLIC_MOBILE_CLIENT_ID,
};

const VARIABLE_NAMES: Record<keyof AppConfig, string> = {
  apiUrl: "EXPO_PUBLIC_API_URL",
  userPoolId: "EXPO_PUBLIC_USER_POOL_ID",
  mobileClientId: "EXPO_PUBLIC_MOBILE_CLIENT_ID",
};

/** The config, or the variables .env still needs. */
export function loadConfig(): AppConfig | { missing: string[] } {
  const missing = (Object.keys(VALUES) as (keyof AppConfig)[]).filter((field) => !VALUES[field]).map((field) => VARIABLE_NAMES[field]);
  return missing.length > 0 ? { missing } : (VALUES as AppConfig);
}
