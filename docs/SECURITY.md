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
`connection.revoked_on_reuse` and `connector.tool`. Lambda logs are kept a year.

## Retention

The table deletes items whose `ttl` (epoch seconds) has passed: connector
codes and tokens after they expire (spent refresh tokens are kept 30 days
longer, to catch reuse), and apps nobody approved after a day.

## Rate limits

API Gateway caps each route across all callers: 200 requests a second
(burst 400) by default, `/mcp` 20. API Gateway takes no setting on a
`{proxy+}` path, so `/oauth/*` is limited per address by AWS WAF.

## In place

- Data in DynamoDB and S3 is encrypted at rest (AWS-managed keys); Google
  tokens are encrypted with our own KMS key. Everything is over TLS 1.2+.
- Prod's table has point-in-time recovery and is kept if the stack goes.
- The web app's Content-Security-Policy allows only its own scripts, and
  only the API, Cognito and file storage as destinations.
- Each Lambda's IAM role is scoped to the resources it uses.
- Sign-in is Cognito: passwords of 8+ characters with mixed case and digits.
- Deploys run from GitHub Actions through OIDC, with no stored AWS keys.
- The AWS root user has MFA.

## Before a SOC 2 audit

Found 2026-12-17. None is built yet.

**In the app and AWS:**

1. **CloudTrail**: no trail records AWS API activity beyond the 90-day
   event history. A multi-region trail to an encrypted, locked S3 bucket.
   Pennies a month.
2. **GuardDuty**: off. It watches the account for threats. About
   $5–15 a month at this size.
3. **MFA for app users**: Cognito MFA is off. Offer authenticator-app
   MFA to everyone, and require it for Workspace owners.
4. **AWS WAF** on CloudFront and the API: per-IP rate limits and AWS's
   managed rules for common attacks. About $10–20 a month.
5. **File storage versioning and backups**: the files bucket isn't
   versioned, so a deleted or overwritten file is gone. Versioning, kept
   30 days, plus AWS Backup for the table.
6. **Alarms**: alerts on 5xx spikes, throttling, failed sign-ins and
   `connection.revoked_on_reuse`, sent to email.
7. **Account deletion and data export** for each person, which customers'
   privacy reviews will ask for.
8. **Dependency and code scanning**: Dependabot and CodeQL on GitHub.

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
