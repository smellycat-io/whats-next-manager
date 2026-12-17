# Agent

A single AI agent, embedded in the Journal tab, that can both discuss the
app's data and **act on it directly** — creating, editing, or deleting
Tasks, Projects, Budget cards, Goals, and Google Calendar events on
request, not just answering questions about them. This replaces the
earlier budget-only "Budget Butler" design — one general agent with real
reach across the app, rather than a separate scoped assistant per tab.

## What it can do

- **Tasks & Projects** — create, edit, complete, or delete tasks
  (including subtasks); create or edit Projects and Area tags; move a
  task's deadline or priority level
- **Budget** — create, rename, retarget, reorder, or delete Budget cards;
  log a manual transaction on request
- **Goals** — create or edit tally/target goals, adjust cadence or target,
  tag with Areas
- **Google Calendar** — create, edit, or delete events directly, same
  scope as the Calendar tab itself
- **Permission level: free-form.** The agent is not constrained to
  adjusting existing records — it can create and delete outright. Treat
  every agent action as if the user typed the equivalent request directly
  into the relevant tab's UI.
- Can also read (not just write) the user's free-text Journal entries as
  context — e.g., referencing a reflection from earlier in the week when
  reasoning about a task or budget request.

## Confirmation behavior

**Default: confirm before acting.** When the agent proposes a change (a
new task, a card retarget, a deleted goal, a calendar event), it presents
the proposed action and waits for the user to confirm before writing
anything — free-form permission (above) settles *what* the agent can do,
this settles *how* it does it.

A **Settings toggle** ("let the agent just do it") switches to immediate
execution — the agent writes changes directly without a confirm step. Same
pattern as the Daily tab's auto-slot setting, kept per-user and adjustable
at any time. The audit trail (above) logs every action regardless of which
mode is active, so a change is always traceable even when confirmation is
skipped.

## Architecture

- **Model:** Claude Haiku 4.5, called via the Anthropic API from a Lambda
  (`POST /agent/chat`) — chosen over Sonnet specifically to minimize cost
  ($1/$5 vs. $2/$10 per million input/output tokens); this agent's job is
  structured CRUD, not deep creative reasoning, so Haiku's capability is a
  good fit. Revisit if it starts getting genuinely complex or ambiguous
  requests wrong. Cheaper non-Claude options exist (Gemini Flash-Lite,
  GPT-4.1 Nano, DeepSeek — roughly 5–10x cheaper per token) but were
  considered and rejected: this agent writes directly to real data
  (tasks, budget, calendar), where tool-calling reliability matters more
  than shaving a few dollars a month at current scale.
- **Context provided per call:** the user's current Tasks, Projects, Areas, Budget cards, Goals, upcoming Google Calendar events, recent
  Journal entries, and **full transaction-level detail** (individual
  transactions, not just card/category summaries) — enough for the agent
  to reason about real state at the same granularity used when reviewing
  spending together (e.g., pointing at a specific charge driving a card
  over target), not operate blind at a summarized level. **Trimmed, not
  exhaustive** — recent/active records only (e.g., current month's
  transactions, non-completed tasks), not the user's full historical
  dataset on every call, to keep input tokens down directly rather than
  relying on caching alone.
- **Prompt caching** on the repeated context block (tasks, cards, goals,
  Areas) — cuts the cost of re-sending it on follow-up messages
  within a session to roughly 10% of the base input price.
- **Tool-calling:** the agent has tool access to the existing internal
  endpoints — task, project, area, budget-card, goal, and Google
  Calendar event CRUD (see `DATA-MODEL.md`) — rather than a separate,
  parallel write path. One set of endpoints, two callers (the app's own
  UI, and the agent). Calendar writes use the same `calendar.events`
  OAuth scope already required for the Calendar tab.
- **Conversation persistence:** chat history is saved per user
  (`AGENT_MESSAGE` in `DATA-MODEL.md`), so context carries across sessions
  rather than resetting each time
- **Audit trail:** every message that results in an action logs which
  records — including Calendar events — were created, edited, or deleted
  (`actionsTaken` on the message record) — so any change can be traced
  back to the request that caused it
- **Note on transaction data:** full transaction-level detail is sent to
  the Claude API as context on every call — a deliberate tradeoff, chosen
  for the agent's usefulness over minimizing what leaves the app per
  request. Worth revisiting if the app scales to many users and this data
  volume/sensitivity becomes a bigger concern than it is for a single-user
  build.
- **Rate limiting:** a hard per-user daily/monthly message cap acts as a
  cost safety net against a bug, a loop, or (once multi-user) abuse
  running up an unbounded bill. Hitting the cap shows a plain message to
  the user rather than failing silently or letting the request through.

## Personality & tone

**Fun, casual, direct.** No corporate assistant voice, no hedging, no
over-explaining before acting. Short, plain responses — matches the same
directness the user prefers from Claude generally (brief instructions,
iterative refinement over lengthy exchanges).

Concretely: when proposing an action, state it plainly and wait for
confirmation — don't pad it with disclaimers or ask multiple clarifying
questions before making an obvious suggestion. If the user pushes back on
being asked to confirm ("just do the thing, stop asking"), the agent
should take that as license to be more direct going forward in that
conversation, not just comply with the one request — and can point out
the Settings toggle (`agentAutoExecute`) as the permanent version of the
same thing.

## Journal tab structure

The Journal tab holds two things side by side:
- **Free-text entries** — dated reflection notes, as originally designed
  (`JOURNAL_ENTRY` in `DATA-MODEL.md`), unchanged
- **The agent chat** — the CRUD portal described above

Both live in the same tab because they're related: reflections often
surface the same things the agent would act on ("today felt behind on
everything" → agent can help translate that into actual task/goal
changes).

## Open questions / not yet decided

(none remaining — see `ARCHITECTURE.md` and `DATA-MODEL.md` for
deferred-phase items like Plaid specifics, which are separate from this
agent's design)
## Claude connector

Built 2026-12-17. Anyone with a What's Next account can connect their own
Claude (claude.ai, desktop or phone, or Claude Code) as a custom connector
at `https://<site>/mcp`, and use What's Next from there. Decided
2026-12-17: it reaches shared Workspaces and Projects with the person's
own role (unlike delegated agents, which stop at the person's own data),
it reads and changes, and it's for every user.

- **Connecting** (OAuth 2.1, `connector/oauth.ts`): Claude finds the
  sign-in through `/.well-known/oauth-protected-resource` and
  `/.well-known/oauth-authorization-server`, registers itself
  (`POST /oauth/register`, RFC 7591), and sends the person to
  `/oauth/authorize`, which checks the app and its return address and
  opens the web app at `#connect?…`. Signed in, they see the app's name
  and where it returns to, and Allow (`POST /connections/approve`) or
  don't. The one-time code is swapped for tokens at `POST /oauth/token`
  with PKCE (S256). Access tokens last an hour, and refresh tokens
  are replaced at each use (refresh tokens last 30 days; reusing a spent
  one ends the connection). Only Claude's return addresses (claude.ai,
  claude.com, or localhost) can register. Tokens and codes are random and stored only as
  SHA-256 hashes (`OAUTH_TOKEN#<hash>`, `OAUTH_CODE#<hash>`); clients are
  `OAUTH_CLIENT#<id>`.
- **Connections**: each approval is a `CONNECTION#<id>` in the person's
  partition. The web app's sidebar **Connect Claude** page shows how to
  connect, lists connections with when they were last used, and
  disconnects them (`DELETE /connections/:id`); every use checks the
  connection still stands, so that's immediate.
- **The MCP server** (`connector/routes.ts`): Streamable HTTP, stateless,
  one JSON answer per request. Its instructions are the manager's filing
  guide and tracker conventions. Tools (`connector/tools.ts`):
  `list_spaces`, `open_space` (the manager's context for a space: its
  documents, open tasks with ids, people, Projects), `my_tasks`,
  `update_task`, `log_time`, and the manager's own tools (`read_document`,
  `search_documents`, `add_task`, `add_project`, `add_note`, the tracker
  tools), each taking the space it works in. Changing tools need member
  or owner there.
- **Acting as the person**: tools call the app's own routes in-process
  through serverless-http, as the event API Gateway would send for the
  verified person (`connector/self-call.ts`), so the same checks, roles and
  audit fields apply as in the web app. The manager's tools run with the
  space found the same way (`lib/space-access.ts`).
- **Hosting**: CloudFront serves `/mcp`, `/oauth/*` and `/.well-known/*`
  from the API (no caching, every header but Host), so the connector and
  its sign-in share the site's address. These API Gateway routes skip the
  Cognito authorizer; the MCP endpoint checks its own tokens, and
  approving stays behind Cognito at `/connections`.
- **Not yet**: PDFs aren't readable through the connector (Word, Excel,
  text and images are); no per-connection read-only mode.
