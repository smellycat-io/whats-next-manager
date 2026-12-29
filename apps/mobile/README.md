# What's Next mobile app

Expo (React Native + TypeScript). First release, the front desk: sign in,
add a to-do to Unsorted (with `#agent` in its name for an agent to do it),
see your open to-dos (Search tasks narrows every list, matching as the web
does), and open one to change its status and read its agent progress. Design decisions are in `docs/ARCHITECTURE.md` (Client — Mobile).

## Run it on an iPhone or Android phone with Expo Go

1. Install **Expo Go** from the App Store or the Play Store.
2. On the Mac, from the repo root:

   ```bash
   cp apps/mobile/.env.example apps/mobile/.env   # once; prod's values
   npm install
   npm run dev --workspace=apps/mobile
   ```

3. Scan the QR code it prints: on an iPhone with the Camera app (allow
   Expo Go's "Local Network" access when asked), on Android with Expo Go
   itself. The phone and the Mac must be
   on the same Wi-Fi. If they can't see each other, stop it and run
   `npx expo start --tunnel` from `apps/mobile` instead.

The app talks to the API directly, so only the first load and code changes
need the Mac.

## Settings

Read from `apps/mobile/.env` (git-ignored) when the app is bundled. Restart
`npm run dev` after changing it.

| Variable | Value |
|---|---|
| `EXPO_PUBLIC_API_URL` | The stack's `ApiUrl` output |
| `EXPO_PUBLIC_USER_POOL_ID` | The stack's `UserPoolId` output |
| `EXPO_PUBLIC_MOBILE_CLIENT_ID` | The stack's `MobileClientId` output |

`.env.example` has prod's. Stage's are:

```
EXPO_PUBLIC_API_URL=https://7q25dia5sa.execute-api.us-east-1.amazonaws.com/stage/
EXPO_PUBLIC_USER_POOL_ID=us-east-1_utIFsjuvd
EXPO_PUBLIC_MOBILE_CLIENT_ID=3he7q168ein42ihni2jkj0f1u8
```

These are public identifiers that ship inside the app, not secrets.

## Checks

```bash
npm run typecheck --workspace=apps/mobile
npx expo export --platform android        # from apps/mobile: bundles it, as Expo Go would
npx expo-doctor                           # from apps/mobile: dependency versions
```
