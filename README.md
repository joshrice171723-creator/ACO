# Astra Company OS

A separate company command center built around human employees, OpenClaw AI teammates, ChatGPT/Codex subscription authentication, and an Obsidian-compatible company vault.

## Open the application

Local address: **http://127.0.0.1:4310**

In this folder, run `npm run dev` for development, or `npm run build` then `npm start` for the compiled app. `Start Astra.ps1` starts both Astra and its private OpenClaw gateway in hidden background processes. It does not install a Windows startup service or re-enable any older OpenClaw service.

The local founder button is available only while the app binds to `127.0.0.1`. It is intended for the trusted Windows user's setup session, not a shared machine or public deployment. Do not expose this port through a tunnel. The app does not become production-ready by setting an environment variable.

## What you can do now

- Enter the founder workspace and browse role-filtered areas.
- Maintain sales and vendor accounts, stages, notes, tasks and structured discovery meetings.
- Assign work to nine configured AI roles and inspect queued, running, completed or blocked results.
- Keep company direction, decisions and playbooks in the same Markdown files Obsidian edits. Relevant approved-context notes are selected locally for each AI job; unreviewed reports are excluded.
- Draft emails, approve an exact version, invalidate approval when edited, and suppress opted-out recipients.
- Connect an employee's own Google account once OAuth setup is complete. Sending an approved draft, checking tracked replies, checking calendar availability and publishing an invitation are implemented but need live account verification.
- Review an activity log and export records without tokens or sessions.

## AI engine: subscription only

OpenClaw is installed separately from this repo. Astra launches the existing installation with its own state, config and workspaces beneath `.runtime/openclaw` and `.runtime/workspaces`. The gateway is **127.0.0.1:18879**, not the older installation's port.

Run `npm run openclaw:setup` to generate fresh local secrets and the bounded agent configuration. Run `node scripts/openclaw.js models auth login --provider openai --agent ceo` to authenticate Atlas through ChatGPT/Codex. Each agent must have access to a supported OAuth credential before its jobs can run; a successful login for one agent must not be mistaken for a verified fleet. Run `npm run openclaw:start` for the private gateway.

No OpenAI Platform key is requested. The launcher removes inherited API credentials; the model configuration has no alternate paid model. Quota errors pause the queue. The private gateway's `/v1/chat/completions` interface is a local protocol, **not a paid OpenAI Platform endpoint**. Its bearer token stays server-side.

Do not add API-key profiles or provider overrides. Before employee or public deployment, confirm the actual account/workspace entitlement for this managed use. One personal subscription is not represented as a pool of employee seats. Buying/rotating accounts to bypass limits is not a capacity strategy implemented here.

## AI usage

The **AI usage** workspace tracks run attempts, completed/blocked work, recorded runtime, and provider-reported input/output/total/cache token counts. Filter by teammate and the last 7 days, 30 days, or all time. Employees see their own runs; leadership sees company activity. New retries are recorded separately in the persistent `aiRuns` ledger. Older jobs contribute their latest saved attempt only; earlier retry history cannot be reconstructed. Cancelled or interrupted runs may lack final token counters or duration.

**Refresh allowance** runs the isolated, read-only `openclaw status --usage --agent ceo --json` command for leadership. It does not invoke a model or use billing/admin API credentials. Results are limited to sanitized OpenAI plan windows, percentages and reset times, cached for two minutes. Failed refreshes retain the previous result as stale. Allowance is account-wide, not attributable to Astra alone. Missing tokens or quota are unknown, not zero; no per-token dollar estimate is calculated.

Sources: [OpenClaw usage tracking](https://docs.openclaw.ai/concepts/usage-tracking), [OpenClaw status](https://docs.openclaw.ai/cli/status), and [OpenAI usage limits](https://learn.chatgpt.com/docs/pricing#where-can-i-see-my-current-usage-limits).

## Development users and acting on their behalf

On the local founder workspace, **People & AI → Add dev teammate** creates a development employee with a name, email, title and existing permission role. It does not create a password, invitation or Google login. Dev profiles cannot authenticate directly.

Use **Act as user** to work in the employee's role-filtered workspace. Business writes use that employee's identity and permissions; a separate audit event identifies the actual founder and effective employee. **Return to my workspace** exits. The real session does not change, switching clears page state, and refresh returns to the founder. This is limited to a local founder session. Credential linking, authentication, exports and access-management routes are not delegated; sending requires the employee's own connected mailbox, never the founder's credentials. The old read-only preview header remains supported for compatibility, but is no longer the UI switcher's behavior.

Job titles do not grant additional permissions: a Lead Sales title with the sales role is not a company manager or owner.

## Guided sales, targeting and pilots

- Lou's overview offers named tasks: research, introduction drafting, replies, call preparation, saved-note follow-up, daily planning, and a plain-language custom request. Server-authored instructions select Nova and resolve authorized records. Nothing sends email or books meetings automatically.
- **Find clinics** starts with an Atlas-proposed, founder-approved targeting list. Atlas receives a bounded, hashed snapshot of Meta Clinic's clinic feature/profile registry, not unrestricted repository or shell access. Proposed types include rationale, evidence, gaps and a pilot plan. Approval checks that source hashes are still current. This is not a full code audit or a readiness certification.
- New types enter **Pilot partners**. Only a founder-recorded completed pilot, linked prospect account, outcome evidence and explicit sales unlock moves a type to **Sales-ready clinics**. Lou can suggest new types for Atlas; suggestions do not change permissions or unlock sales. Server checks apply at search submission and execution.
- Discovery supports exact U.S. ZIP codes, `City, State`, or states, and up to 50 organizations per bounded search. A no-key [CMS NPI organization-directory lookup](https://npiregistry.cms.hhs.gov/api-page) supplies source records for Nova to review. The current source does not implement county/radius search, exhaustive coverage, or guaranteed specialty matching. It does not supply emails, and may miss cash-only clinics or med spas. No paid search fallback is enabled.
- Findings remain unverified in a review queue with source links and missing-contact labels. Review/edit, approve into accounts, or dismiss each clinic. Approval is idempotent, preserves pilot/sales context, and does not send outreach. Invalid model output imports nothing and remains available in the job report.

`node scripts/sales-review-fixture.js` opens an explicitly synthetic, loopback-only fixture using an in-memory database and the real sales routes. It has no provider worker, credentials or persistent company records. It is for manual workflow verification, not deployment.

## Google setup

See [SETUP.md](SETUP.md). Client credentials belong only in the ignored `.env` file. Google mailbox tokens are encrypted in the local database with a local encryption key outside Git. OAuth consent and account access require the account holder's participation. No email is sent by installing or opening Astra.

## Agent workspaces and models

Click an AI teammate's card on **People & AI** to open its workspace: assignments, saved run-report downloads, requested plans, token usage, configured tool permissions, and recorded activity. **Ask** opens a scoped assignment; **Request a plan** saves a plan-type assignment. Reports and activity retain employee ownership restrictions. Only real saved Astra reports are indexed, not arbitrary files in external builder workspaces. Live tool-call traces and progress summaries are not captured yet. Plans contain explicit proposals and concise explanations, not private internal reasoning.

The founder can select **Luna** or **Terra** on each card or profile. **Sol** is additionally available only for Atlas and Forge; their default remains Terra. Changes persist and apply when a new run starts; they do not switch an in-flight run. Terra is the default for Atlas, Sage, Forge, Scout, Ledger and Patch; Luna for Nova, Relay and Orbit. Utility work uses Luna. Both the private gateway model policy and Astra's dispatch guard permit `openai/gpt-5.6-luna` and `openai/gpt-5.6-terra` for everyone, plus `openai/gpt-5.6-sol` only for Atlas and Forge, with no automatic fallback. Each attempt records its requested model separately from any provider-reported model. This does not establish that any selected model has completed a live run on the connected account.

**Pause new runs** prevents that agent's queued assignments from starting; it does not cancel its current run. Company-wide pause applies to every agent and can stop Astra's in-flight request, though provider work may finish. An idle agent does not work without an assignment. Queue state is separate from whether the OpenClaw gateway is online.

## AI support and bounded recovery

**Patch** is the support teammate, using Terra by default (Luna may also be selected). **AI support** is available to the founder and managers; failed-job panels link directly to it. Local diagnostic checks run every 30 seconds while the Astra server is running, without making model calls, even while the company queue is paused or OpenClaw is offline. Incidents are deduplicated by run failure and retain their history. A resumed queue, a responding gateway, and a successfully completed model run are different states.

The founder may request **Recover AI engine**, or opt into bounded automatic recovery (off by default). Recovery never resumes the company or agent queues, replays a failed assignment, changes credentials/model policy, sends messages, or adds billing. It starts Astra's gateway or restarts only its verified owned stalled launcher. Unknown listeners/processes are left untouched; active runs, startup grace, local-only enforcement, a shared launch lock and two attempts per hour bound recovery. Automatic recovery additionally requires eligible waiting work and no unresolved auth/quota/access/configuration incidents, including those beyond the displayed history window.

**Ask Patch to investigate** schedules one normal AI planning assignment from sanitized diagnostic fields when the queue and gateway permit it. This consumes subscription usage and appears in the work queue and usage ledger. Patch has no arbitrary shell or file-writing tools. Its plan cannot execute repairs or change server permissions. Retry controls explain a paused queue and do not pretend that starting the gateway fixed the original assignment.

## Obsidian memory

Open **Company Vault** as a folder vault in Obsidian. No community plugins, embeddings, Obsidian Sync subscription or API key are required. Astra reads the latest note text on each AI assignment. It preserves a previous version when saving through the dashboard and rejects stale edits.

The vault is shared company knowledge, not confidential departmental storage. AI reports are labeled proposals. Operational data is authoritative in SQLite. Do not put secrets, patient information, private employee evaluations or real-derived test fixtures in the vault.

### Meta Clinic product library

Company memory includes a separate **Meta Clinic library** tab for the founder and managers. Five allowlisted notes are read directly from `C:/Users/joshr/Desktop/meta_clinic/APPlyVault`; no product notes are copied or moved. Override that source folder only through `META_CLINIC_VAULT` in local configuration. A job must explicitly select the product library before its content is supplied to the AI. Source hashes and dates accompany completed runs. North Star is not connected. Product-library edits are intentionally unavailable in Astra.

## Deliberately not represented as complete

- Public hosting, hardened multi-user deployment, monitoring, backups and recovery drills.
- Live sending/reply handling and calendar booking until tested with authorized accounts.
- Autonomous discovery campaigns, automatic inbox polling, automatic meeting negotiation and durable scheduled routines.
- AI CEO autonomous delegation or purchases. Atlas currently proposes decisions and bounded assignments.
- Sandboxed software execution. Forge and Scout currently produce implementation/review proposals; no unrestricted shell or access to Meta Clinic is granted.
- Provider Console embedding or clinic system access. Meta Clinic remains a separate product.
- Reliable account quota display; unavailable usage values are shown as unknown, not fabricated.

## Development and verification

Graft is initialized for this separate repository. `npm run graft:build` builds a local, deterministic graph of `server`, `src`, `scripts` and `tests`; `npm run graft:check` checks freshness. Graph data is ignored by Git and can be rebuilt. Runtime state, credentials, dependencies, the company vault and unrelated projects are excluded from the index. Use `graft ask`, `graft grep` and `graft callers` for navigation; do not use `--deep` or configure a paid LLM provider.

Node.js 24.16+ is required. `npm ci` installs locked dependencies. `npm run check` runs backend/HTTP tests followed by a production build. `node scripts/browser-check.js` is a reproducible local browser navigation/responsive check. Tests create independent synthetic fixtures in temporary directories; no live recipient is contacted.

Source is in `src/`; server policy and integrations in `server/`; setup tools in `scripts/`; company context in `Company Vault/`. Runtime data, credentials, local diagnostics and generated work reports are ignored by Git.

This is a local operating foundation, not security, legal, employment, healthcare or production acceptance.
