# What's Next web app

Vite + React SPA. First release: sign-in, To-Dos (List and Kanban), and each
task's agent progress log. Design decisions are in `docs/ARCHITECTURE.md`
(Client — Web).

## Hosted

Each environment serves the app from CloudFront at the stack's `WebUrl`
output. CI builds it and `cdk deploy` uploads it, along with a `config.json`
the stack writes for that environment.

## Run locally against stage

```bash
cp apps/web/config.example.json apps/web/config.local.json   # once
npm install                                                  # from the repo root
npm run dev --workspace=apps/web                             # http://localhost:5173
```

Sign in with your stage account. Stage's API allows `http://localhost:5173`
through CORS, so the dev server must stay on that port.

## Settings

The app reads these from `/config.json` at startup. The dev server serves
`config.local.json` at that path (git-ignored).

| Field | Value |
|---|---|
| `apiUrl` | The stack's `ApiUrl` output |
| `userPoolId` | The stack's `UserPoolId` output |
| `webClientId` | The stack's `WebClientId` output |

These are public identifiers that the browser sees, not secrets.

## Checks

```bash
npm run typecheck --workspace=apps/web
npm test --workspace=apps/web
npm run build --workspace=apps/web    # infra's cdk synth needs dist/
```
