import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // amazon-cognito-identity-js reads Node's `global`, which browsers don't define.
  define: { global: "globalThis" },
  // The port stage's CORS allowlist expects (ALLOWED_ORIGINS_BY_ENV in infra/).
  server: { port: 5173, strictPort: true },
});
