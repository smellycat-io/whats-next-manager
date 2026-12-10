import { readFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

// The deployed site gets /config.json from the stack. The dev server serves
// config.local.json (git-ignored, see README.md) at that path instead, so it
// never lands in a build.
function localConfig(): Plugin {
  return {
    name: "local-config",
    configureServer(server) {
      server.middlewares.use("/config.json", (_request, response) => {
        response.setHeader("Content-Type", "application/json");
        response.end(readFileSync(new URL("./config.local.json", import.meta.url)));
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), localConfig()],
  // amazon-cognito-identity-js reads Node's `global`, which browsers don't define.
  define: { global: "globalThis" },
  // The port stage's CORS allowlist expects (ALLOWED_ORIGINS_BY_ENV in infra/).
  server: { port: 5173, strictPort: true },
});
