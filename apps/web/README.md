# What's Next web app

Vite + React SPA. First release: sign-in, To-Dos (List and Kanban), and each
task's agent progress log. Design decisions are in `docs/ARCHITECTURE.md`
(Client — Web).

## Run locally against stage

```bash
cp apps/web/.env.example apps/web/.env.development   # once
npm install                                          # from the repo root
npm run dev --workspace=apps/web                     # http://localhost:5173
```

Sign in with your stage account. Stage's API allows `http://localhost:5173`
through CORS, so the dev server must stay on that port.

## Settings

| Variable | Value |
|---|---|
| `VITE_API_URL` | The stack's `ApiUrl` output |
| `VITE_USER_POOL_ID` | The stack's `UserPoolId` output |
| `VITE_WEB_CLIENT_ID` | The stack's `WebClientId` output |

These are public identifiers that end up in the browser bundle, not secrets.

## Checks

```bash
npm run typecheck --workspace=apps/web
npm test --workspace=apps/web
```
