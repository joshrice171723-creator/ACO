# Astra Company OS

A separate company command center built around human employees, OpenClaw AI teammates, ChatGPT/Codex subscription authentication, and an Obsidian-compatible company vault.

## Open the application

Local address: **http://127.0.0.1:4310**

In this folder, run `npm run dev` for development, or `npm run build` then `npm start` for the compiled app. `Start Astra.ps1` starts both Astra and its private OpenClaw gateway in hidden background processes. It does not install a Windows startup service or re-enable any older OpenClaw service.

The local founder button is available only while the app binds to `127.0.0.1`. It is intended for the trusted Windows user's setup session, not a shared machine or public deployment. Do not expose this port through a tunnel. The app does not become production-ready by setting an environment variable.

## What you can do now

- Enter the founder workspace and browse role-filtered areas.
- Maintain sales and vendor accounts, stages, notes, tasks and structured discovery meetings.
- Assign work to eight configured AI roles and inspect queued, running, completed or blocked results.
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

## Google setup

See [SETUP.md](SETUP.md). Client credentials belong only in the ignored `.env` file. Google mailbox tokens are encrypted in the local database with a local encryption key outside Git. OAuth consent and account access require the account holder's participation. No email is sent by installing or opening Astra.

## Agent workspaces and models

Click an AI teammate's card on **People & AI** to open its workspace: assignments, saved run-report downloads, requested plans, token usage, configured tool permissions, and recorded activity. **Ask** opens a scoped assignment; **Request a plan** saves a plan-type assignment. Reports and activity retain employee ownership restrictions. Only real saved Astra reports are indexed, not arbitrary files in external builder workspaces. Live tool-call traces and progress summaries are not captured yet. Plans contain explicit proposals and concise explanations, not private internal reasoning.

The founder can select **Luna** or **Terra** on each card or profile. Changes persist and apply when a new run starts; they do not switch an in-flight run. Terra is the default for Atlas, Sage, Forge, Scout and Ledger; Luna for Nova, Relay and Orbit. Utility work uses Luna. Both the private gateway model policy and Astra's dispatch guard permit only `openai/gpt-5.6-luna` and `openai/gpt-5.6-terra`, with no automatic fallback. Each attempt records its requested model separately from any provider-reported model. This does not establish that either model has completed a live run on the connected account.

**Pause new runs** prevents that agent's queued assignments from starting; it does not cancel its current run. Company-wide pause applies to every agent and can stop Astra's in-flight request, though provider work may finish. An idle agent does not work without an assignment. Queue state is separate from whether the OpenClaw gateway is online.

## Obsidian memory

Open **Company Vault** as a folder vault in Obsidian. No community plugins, embeddings, Obsidian Sync subscription or API key are required. Astra reads the latest note text on each AI assignment. It preserves a previous version when saving through the dashboard and rejects stale edits.

The vault is shared company knowledge, not confidential departmental storage. AI reports are labeled proposals. Operational data is authoritative in SQLite. Do not put secrets, patient information, private employee evaluations or real-derived test fixtures in the vault.

### Meta Clinic product library

Company memory includes a separate **Meta Clinic library** tab for the founder and managers. Five allowlisted notes are read directly from `C:/Users/joshr/Desktop/meta_clinic/APPlyVault`; no product notes are copied or moved. Override that source folder only through `META_CLINIC_VAULT` in local configuration. A job must explicitly select the product library before its content is supplied to the AI. Source hashes and dates accompany completed runs. North Star is not connected. Product-library edits are intentionally unavailable in Astra.

## Deliberately not represented as complete

- Public hosting, hardened multi-user deployment, monitoring, backups and recovery drills.
- Verified Google consent, live sending/reply handling and calendar booking until tested with authorized accounts.
- Autonomous discovery campaigns, automatic inbox polling, automatic meeting negotiation and durable scheduled routines.
- AI CEO autonomous delegation or purchases. Atlas currently proposes decisions and bounded assignments.
- Sandboxed software execution. Forge and Scout currently produce implementation/review proposals; no unrestricted shell or access to Meta Clinic is granted.
- Provider Console embedding or clinic system access. Meta Clinic remains a separate product.
- Reliable account quota display; unavailable usage values are shown as unknown, not fabricated.

## Development and verification

Node.js 24.16+ is required. `npm ci` installs locked dependencies. `npm run check` runs backend/HTTP tests followed by a production build. `node scripts/browser-check.js` is a reproducible local browser navigation/responsive check. Tests create independent synthetic fixtures in temporary directories; no live recipient is contacted.

Source is in `src/`; server policy and integrations in `server/`; setup tools in `scripts/`; company context in `Company Vault/`. Runtime data, credentials, local diagnostics and generated work reports are ignored by Git.

This is a local operating foundation, not security, legal, employment, healthcare or production acceptance.
