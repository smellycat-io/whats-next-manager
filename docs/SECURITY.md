# Security

What protects people's data in What's Next, the risks we know of and how
each is closed, and what's left before a SOC 2 audit. Reviewed 2026-12-17,
when the Claude connector was built (AGENT.md, Claude connector).

## Claude connector risks

| Risk | How it's closed |
|---|---|
| A look-alike app ("Claude") registered by anyone, collecting people's approvals | Only Claude's own return addresses can register: https on claude.ai or claude.com, or http on the person's machine for local apps like Claude Code. The Allow screen names the app and the site it returns to. |
| A stolen code or token | Codes last 5 minutes, work once, and need the PKCE verifier only the real app holds. Access tokens last an hour. Tokens are random and stored only as SHA-256 hashes, so a database leak doesn't expose them. |
| A stolen refresh token | Refresh tokens last 30 days and are replaced at each use. Using a spent one again ends the whole connection, since it means someone else has a copy. |
| A connection the person didn't make | They get an email the moment an app connects, linking to Connect Claude, where any connection is disconnected at once. |
| Tokens for another server, or ours used elsewhere | Tokens are only for this server's `/mcp`; an authorization request naming any other resource is refused (RFC 8707). |
| Claude doing more than the person can | It acts as the person through the app's own routes, with their role in each space. There are no delete tools. Changing tools need member or owner. |
| Instructions hidden in a document steering Claude | Claude asks before each tool unless the person allows it always; read-only tools are marked so. Changes show up in the app, and the manager's own changes have Undo. |
| Flooding the public sign-in routes | API Gateway caps `/mcp` at 20 requests a second across everyone; `/oauth/*` is limited per address by the firewall. Apps nobody approves are deleted after a day. |
| Clickjacking the Allow screen | The site can't be framed (`frame-ancestors 'none'`). Approving takes a signed-in bearer token, not a cookie, so cross-site requests can't approve. |
| Untraceable actions | Every approval, disconnection, revocation on reuse, and tool call is an audit event (below). |

## Audit logging

`lib/audit.ts` writes one JSON line per security event to the Lambda's
logs: `{ audit, at, userId, connectionId, … }`, never secrets or content.
The events so far are `connection.approved`, `connection.revoked`,
`connection.revoked_on_reuse`, `connector.tool` and `account.deleted`.
Lambda logs are kept a year.

## Retention

The table deletes items whose `ttl` (epoch seconds) has passed: connector
codes and tokens after they expire (spent refresh tokens are kept 30 days
longer, to catch reuse), and apps nobody approved after a day.

## Rate limits

API Gateway caps each route across all callers: 200 requests a second
(burst 400) by default, `/mcp` 20. API Gateway takes no setting on a
`{proxy+}` path, so `/oauth/*` is limited per address by AWS WAF (below):
100 requests in five minutes. Any other address is blocked past 2,000
requests in five minutes to the site, or 1,500 to the API.

## Firewall

AWS WAF guards CloudFront and the API (`firewall-construct.ts`): the
per-address limit above, AWS's list of known bad addresses, known exploit
inputs, and its common rule set. The common rules' checks on request
bodies only count, never block, since notes and pasted meeting notes are
long and can look like code; their counts are in CloudWatch under each
rule's name.

## Two-step sign-in

Anyone can turn on codes from an authenticator app under Account
(Cognito TOTP; no SMS).

Whether an email has an account: the phone's Cognito client hides it
(PreventUserExistenceErrors), so its sign-in and Forgot password answer
the same either way ("If … has an account, we sent it a link"). The
web's client doesn't hide it: sign-in and Forgot password say when no
account uses the email ("No account uses that email."). Cognito's own
per-account limits on password-link requests apply; there is no
per-address or per-IP limit of our own.

## Your data

Account → Download my data gives the person everything in their own
partition as JSON. Delete my account takes them off every shared Project
and Workspace, deletes their partition and personal files, then their
Cognito user. It's refused while they're the last owner of a shared
space. Deletion is the audit event `account.deleted`.

## Backups

Prod's table has point-in-time recovery (35 days). Uploaded files are
versioned: a deleted or replaced file can be got back for 30 days.

## Alarms

`monitoring-construct.ts` alarms on 5+ API server errors or 200+ refused
requests in five minutes, 3+ failures of a Lambda, and any
`connection.revoked_on_reuse`. They go to an SNS topic that emails the
`ALERT_EMAIL` repository variable, confirmed once from the first email.

## Account-wide watchers

The prod stack owns, for the whole AWS account: a multi-region CloudTrail
trail with log file validation, into a versioned, encrypted bucket kept
400 days; and GuardDuty threat detection. Its findings show in the
GuardDuty console.

## Dependencies and code scanning

Dependabot opens weekly update PRs against stage, and security fixes as
soon as they're published. CodeQL scans every PR and weekly.

## In place

- Data in DynamoDB and S3 is encrypted at rest (AWS-managed keys); the
  Google Meet account's tokens and the Anthropic key are in Secrets
  Manager. Everything is over TLS 1.2+.
- Prod's table has point-in-time recovery and is kept if the stack goes.
- The web app's Content-Security-Policy allows only its own scripts, and
  only the API, Cognito and file storage as destinations.
- Each Lambda's IAM role is scoped to the resources it uses.
- Sign-in is Cognito: passwords of 8+ characters with mixed case and digits.
- Deploys run from GitHub Actions through OIDC, with no stored AWS keys.
- The AWS root user has MFA.
- The backend's shipped packages have no known vulnerabilities
  (`npm audit --omit=dev`, 2026-12-17).

## Before a SOC 2 audit

What's left, found 2026-12-17:

- **Require two-step sign-in** for Workspace owners, once people have
  had a chance to turn it on.
- **Cognito threat protection** (the Plus tier, about $0.02 a person a
  month): blocks sign-ins with leaked passwords and unusual ones.
- **AWS Backup** copies of the table to another region.

**Outside the code** (an auditor checks these too):

- Written policies: security, access control, incident response, vendor
  management, data retention. Compliance tools (Vanta, Drata, Secureframe)
  supply templates and gather evidence automatically.
- Branch protection with required review on `main`, and recorded change
  approval (merges currently go without review).
- Access reviews: who can reach AWS, GitHub and Namecheap, checked
  quarterly.
- A vendor list with each vendor's own SOC 2 report: AWS, Anthropic,
  Google, GitHub, Namecheap.
- A penetration test before the audit.
