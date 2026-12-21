# Pricing

Status: proposed 2026-12-18, not built. Nothing here is charged yet: until
plans and billing exist, every account has every feature (`ARCHITECTURE.md`,
Plans). Figures marked "about" are estimates at Anthropic's list prices on
2026-12-18. Check them against real usage records before launch (Measuring
cost, below).

## The rule

Everything is free except the AI manager. People pay for the AI that
organizes their plan, not for the plan itself, and inviting someone never
costs them anything.

One small AI task is free for everyone and never counted: matching a
deadline to its tasks (`DEADLINES.md`, Matching). It's one Haiku call
(about $0.005 to $0.02) when a deadline is made, its date or description
changes, or someone presses Re-check matches, never on page load, and
SmellyCat iO pays for it. Spaces whose manager runs on Ollama match on
their Mac instead.

## Plans

| | Free | Pro with your own key | Pro |
| --- | --- | --- | --- |
| Price | $0 | $8 a month | $15 a month in beta, $25 at launch ($240 a year) |
| The whole app, unlimited people | Yes | Yes | Yes |
| Archive, every retention choice | Yes | Yes | Yes |
| Claude connector (their own Claude does the AI work) | Yes | Yes | Yes |
| In-app manager on Ollama | Yes | Yes | Yes |
| In-app manager on Claude | Trial only | Yes, on their API key | Yes |
| Questions to the manager | 20, once | No limit | 50 a day |
| AI jobs (below) | 5, once | No limit | 20 a month in beta, 30 at launch |
| More AI jobs | No | Not needed | 10 for $6 |
| Who pays for the AI | Their Claude plan, or nothing | Their API key | SmellyCat iO |

- **Name:** the paid plan is **Pro**. "Manager" is a Workspace role
  (`PERMISSIONS.md`), so "Manager plan" would read as a role.
- **Per person.** Each person who asks the manager needs their own Pro.
  Everyone on a shared space sees and uses what the manager makes. A
  desk's or space's manager is paid for by the person who asks it, even in
  a Workspace someone else owns.
- **Beta:** up to 25 people. They keep $15 for a year after launch. The
  trial gives them 10 jobs, not 5.
- **Stopping Pro:** the person keeps everything, including what the
  manager made. Only the manager on Claude stops.

## AI jobs

The heavy AI work draws from one monthly pool. Questions don't.

| Job | What it is | About what it costs us |
| --- | --- | --- |
| A file drop | The manager reads a dropped file, or a paste over 2,000 characters, and files it | $0.20–$0.60, typically $0.35 |
| A gap check | "Check for gaps" on a desk | $0.05–$0.40, typically $0.15 |
| A report | A desk report with web search, including "Research it" on a gap | $0.25–$0.80, typically $0.40 |

- **A job counts as 1. A long job counts as 2:** one that reads over
  150,000 input tokens or runs more than 10 web searches. It's counted
  after the run, and the run shows what it used.
- **Each file is a job.** A message with 5 files is 5 jobs, not 1 (one
  message can carry 20).
- **Out of jobs:** jobs stop until next month or a top-up. Questions keep
  working. No overage billing, so no surprise charges.
- **Ollama and own-key runs** never count.
- **Reports are capped** at 10 searches and about 3,000 words.
- **Web search is part of the report,** not priced on its own. Ordinary
  questions never search the web.

### Models

Accuracy comes first. Questions run on Haiku 5.5. File drops, gap checks
and reports run on Sonnet 5.5. Test Haiku on 10 real desks for gap checks;
switch if it finds the same gaps.

The manager searches the archive and documents with tools and pulls only
what a question needs. It never loads a space whole: Haiku 5.5 costs five
times as much once a request passes 100,000 tokens.

## Showing cost

People see jobs, not dollars: "This report used 1 of your 30 jobs this
month," and jobs left in the Manager view. The dollar cost of each run is
recorded (`usage`, `costUsd`) and shown to SmellyCat iO and, in the usage
summary, to Workspace owners.

## Margin

- **Plan:** a heavy user's AI cost stays under half of what they pay after
  card fees (2.9% + $0.30).
- **Top-ups:** at least 40%. $6 for 10 jobs keeps about $5.50; 10 typical
  jobs cost $3–$4.
- **Variance:** a job is priced at the 80th-percentile run, not the
  average. Counting long jobs as 2 covers the rest.

What we'd keep per person a month, after card fees and AI, before
hosting (100 questions at about $0.005 each):

| Person | Beta, $15 | Launch, $25 | Launch, yearly |
| --- | --- | --- | --- |
| Typical: 100 questions, 10 jobs | about $10 | about $20 | about $15 |
| Constant: 900 questions, every job | about $3 | about $9 | about $4 |
| Constant, if jobs cost $0.60 | about -$2 | about $1 | about -$3 |

Yearly plans and top-ups wait until real job costs are measured.

## Bring your own AI

Three ways a person's own AI does the work, so it costs us nothing:

1. **Claude connector** (`AGENT.md`, Claude connector). Built. Their Claude
   uses What's Next's tools, and the usage counts against their Claude
   plan. Free on every plan.
2. **ChatGPT** through the same MCP server. Full support, write actions
   included, is on ChatGPT Business and Enterprise/Edu; individual plans
   get read and fetch only (as of October 2026). Test it before
   advertising it.
3. **Their own API key** (Pro with your own key). They paste an Anthropic
   key, and the in-app manager runs on it. Allowed under Anthropic's
   terms.

Not allowed: a "Sign in with Claude" button that runs the in-app manager on
someone's Claude subscription. Anthropic doesn't let third-party apps offer
claude.ai login or use subscription limits unless it has approved them.
Ask Anthropic before building anything like that.

## Archive retention

Not a pricing lever. Every plan gets every choice (1 month, 3 months, 6
months by default, 1 year, Forever). A finished task with its notes is a
few kilobytes, so even Forever costs under a cent a month per person.

- Deleting an archived task deletes files that only that task uses.
- The manager reads the archive only on Pro (it's off on Free after the
  trial), and only through search.
- Export (CSV or PDF) is free on every plan.
- A Workspace owner's rule over members' retention (a minimum, a maximum
  or both) waits for a future Team plan.

## Storage

Free gets 1 GB of files per person; Pro gets 20 GB. Files are capped at
50 MB each today, with no total.

## On the site

- **Pricing FAQ, "Can my team use my manager?":** "Everyone can see and use
  what it makes. Each person who wants to ask it needs their own Pro plan."
- **"How much can I ask the manager?":** "Up to 50 questions a day and 30
  AI jobs a month. Each file it files, gap check and report is one job,
  and very long ones count as two. You can add 10 more jobs for $6 any
  time."
- **"How long is my history kept?":** "You choose, on every plan, from 1
  month to forever."
- **Bring your own:** "Already pay for Claude? Connect it to What's Next for
  free, and your Claude does the work."
- **For beta clients:** "Pro includes 20 AI jobs a month: each file the
  manager files, each gap check and each research report is one job, and
  very long ones count as two. Questions are unlimited up to 50 a day, and
  you can add 10 more jobs for $6 whenever you need them."

## Measuring cost

Each reply records its token usage. Before launch:
- Run 20 real files, 10 gap checks and 10 reports, and record each one's
  cost, what it missed, what it misfiled and what it made up.
- After two weeks of beta, compare the real cost per job with the table
  above. If typical jobs cost more than $0.45, lower the job counts before
  raising the price.

## Build order

1. **The jobs pool:** count file drops, gap checks and reports per person
   per month, long ones as 2, each file as one job. Built for file drops,
   at 30 a month for every account (`backend/src/lib/ai-jobs.ts`); gap
   checks and reports call its `countJobs` once they exist.
2. **Own key:** store an Anthropic key per person (KMS-encrypted, like
   Google tokens) and run their manager on it, uncounted. Built
   (`backend/src/lib/own-key.ts`; AI-MANAGER.md, Choosing the model).
3. **Plans:** a plan on each account; Free gets the trial, then the manager
   on Claude is off.
4. **Billing:** Stripe Checkout and the customer portal, a webhook that
   sets the plan, top-ups as one-time payments.
5. **Storage totals** per person.

## Open questions

- Confirm $15 in beta and $25 at launch.
- Confirm the person who asks pays, on spaces someone else owns.
- What "Pro with your own key" covers beyond Anthropic keys (OpenAI keys
  need the manager to run on OpenAI's API).
- Whether to ask Anthropic for approval to use people's Claude plans in
  the in-app manager.
