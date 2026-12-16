#!/usr/bin/env node
// Connects the one Google account a What's Next Workspace's meetings are
// made as (docs/MEETINGS.md, Starting meetings), and stores it in Secrets
// Manager with the Google OAuth client.
//
// Usage: node scripts/connect-google-meet.mjs <stage|prod> <workspaceId>
//
// It opens Google's sign-in in your browser: sign in as the meetings
// account (for PIN, its Google Workspace address) and allow access. The
// first run also asks for the OAuth client's ID and secret, from the Google
// Cloud console (an OAuth client of type "Desktop app"); the secret is read
// without echoing. Needs the AWS CLI signed in to the What's Next account.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

const [envName, workspaceId] = process.argv.slice(2);
if (!["stage", "prod"].includes(envName) || !workspaceId) {
  console.error("Usage: node scripts/connect-google-meet.mjs <stage|prod> <workspaceId>");
  process.exit(1);
}
const SECRET_ID = `life-dashboard-google-meet-${envName}`;
const SCOPES = ["openid", "email", "https://www.googleapis.com/auth/meetings.space.created"];
const aws = (...args) => execFileSync("aws", [...args, "--region", "us-east-1", "--output", "text"], { encoding: "utf8" }).trim();

function ask(question, hidden = false) {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  if (hidden) rl._writeToOutput = (text) => rl.output.write(text.includes(question) ? text : "");
  return new Promise((resolve) => rl.question(question, (answer) => (rl.close(), hidden && console.log(), resolve(answer.trim()))));
}

/** The secret as stored, or a fresh one when it still holds Secrets Manager's random starting value. */
function currentSecret() {
  try {
    const parsed = JSON.parse(aws("secretsmanager", "get-secret-value", "--secret-id", SECRET_ID, "--query", "SecretString"));
    return { clientId: parsed.clientId, clientSecret: parsed.clientSecret, accounts: parsed.accounts ?? {} };
  } catch {
    return { accounts: {} };
  }
}

/** Waits for Google to send the browser back with a code. */
function signIn(clientId) {
  const state = randomBytes(16).toString("hex");
  return new Promise((resolve, reject) => {
    const server = createServer((req, res) => {
      const url = new URL(req.url, "http://127.0.0.1");
      if (url.pathname !== "/") return res.writeHead(404).end();
      const done = (status, text) => {
        res.writeHead(status, { "Content-Type": "text/plain" }).end(text);
        server.close();
      };
      if (url.searchParams.get("state") !== state) return done(400, "This sign-in didn't come from this script.");
      const code = url.searchParams.get("code");
      if (!code) {
        done(400, "Google didn't give access. You can close this tab.");
        return reject(new Error(url.searchParams.get("error") ?? "no code"));
      }
      done(200, "Connected. You can close this tab and go back to the terminal.");
      resolve({ code, redirectUri: `http://127.0.0.1:${server.address().port}` });
    });
    server.listen(0, "127.0.0.1", () => {
      const consent = new URL("https://accounts.google.com/o/oauth2/v2/auth");
      consent.search = new URLSearchParams({
        client_id: clientId,
        redirect_uri: `http://127.0.0.1:${server.address().port}`,
        response_type: "code",
        scope: SCOPES.join(" "),
        access_type: "offline",
        prompt: "consent",
        state,
      }).toString();
      console.log(`Opening Google's sign-in. If no browser opens, visit:\n${consent}\n`);
      try {
        execFileSync("open", [consent.toString()]);
      } catch {
        // Not a Mac: the link above works.
      }
    });
  });
}

const secret = currentSecret();
console.log(`AWS account ${aws("sts", "get-caller-identity", "--query", "Account")}, secret ${SECRET_ID}, Workspace ${workspaceId}`);
secret.clientId ||= await ask("Google OAuth client ID: ");
secret.clientSecret ||= await ask("Google OAuth client secret: ", true);

const { code, redirectUri } = await signIn(secret.clientId);
const response = await fetch("https://oauth2.googleapis.com/token", {
  method: "POST",
  headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({ code, client_id: secret.clientId, client_secret: secret.clientSecret, redirect_uri: redirectUri, grant_type: "authorization_code" }),
});
const tokens = await response.json();
if (!response.ok || !tokens.refresh_token) {
  console.error(`Google didn't return a refresh token: ${tokens.error_description ?? tokens.error ?? response.status}. Nothing was changed.`);
  process.exit(1);
}
const email = JSON.parse(Buffer.from(tokens.id_token.split(".")[1], "base64url").toString()).email;
secret.accounts[workspaceId] = { email, refreshToken: tokens.refresh_token };

// Through a private temporary file, so the token never appears in a command line.
const dir = mkdtempSync(join(tmpdir(), "google-meet-"));
const file = join(dir, "secret.json");
try {
  writeFileSync(file, JSON.stringify(secret), { mode: 0o600 });
  aws("secretsmanager", "put-secret-value", "--secret-id", SECRET_ID, "--secret-string", `file://${file}`, "--query", "VersionId");
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`Saved: Workspace ${workspaceId}'s meetings are made as ${email}. The API picks it up within 5 minutes.`);
