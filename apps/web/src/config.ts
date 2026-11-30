/** This build's environment, from the VITE_* variables (see .env.development). */
export interface AppConfig {
  apiUrl: string;
  userPoolId: string;
  webClientId: string;
}

function required(name: string, value: string | undefined): string {
  if (!value) throw new Error(`${name} is not set; see apps/web/README.md`);
  return value;
}

export const config: AppConfig = {
  apiUrl: required("VITE_API_URL", import.meta.env.VITE_API_URL),
  userPoolId: required("VITE_USER_POOL_ID", import.meta.env.VITE_USER_POOL_ID),
  webClientId: required("VITE_WEB_CLIENT_ID", import.meta.env.VITE_WEB_CLIENT_ID),
};
