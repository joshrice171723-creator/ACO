# Projects led by Atlas

Open **Overview → Projects led by Atlas**, or choose **Let Atlas lead this as a project** from an Atlas assignment. Paste a checklist or import text, Markdown, a vendor CSV, JSON, or a local HTML tracker. Starting the project authorizes routine delegation and review; it does not send messages or buy anything.

HTML imports are parsed as inert text. Browser-only localStorage notes are not part of an HTML file; paste current notes into the brief before starting. The importer does not execute scripts, load a private file URL, or connect the old tracker to Astra.

Existing tasks accept **Attach task evidence** in their guidance form. The attachment is read into the form as text and saved with **Send guidance & continue**, up to 100,000 characters including guidance. The normal revision process invalidates dependent reviews; the next agent receives the actual attached contents. A Desktop path by itself is not a file handoff.

Technical inspection tasks can specify their authorized repository and receive a committed source snapshot. Existing technical tasks without a target receive bounded snapshots of their program's allowed products. Missing source is explicitly labeled unavailable. Planning and outreach tasks receive bounded founder-owned Astra account and correspondence records; the context reports omitted records and explicitly distinguishes this from a complete connected-mailbox search.

Atlas returns a structured plan of up to 40 tasks. The server validates owners, acceptance criteria, and the dependency graph, persists the plan, and queues eligible assignments. Results go to a different agent for review. Only accepted results unlock dependent tasks. Independent branches continue while another branch waits. Work uses the existing subscription-only worker, model allowlists, per-agent pauses, and five-job queue capacity. Execution is currently serial within that worker.

Research and draft tasks complete with reviewed deliverables. Decisions wait for a recorded founder answer. External tasks wait for evidence: a prepared email is saved as an unapproved draft, and only the exact matching sent record completes its task automatically. Other external outcomes need a founder-recorded result. Editing task guidance invalidates its review and all dependent results, cancels stale jobs, and revokes unsent dependent draft approvals. A delivery-unknown send is never replayed automatically.

Recoverable research/planning/review failures retry twice with backoff. Failed work reviews get up to three revisions with concrete feedback. Persistent failures surface per task; they do not freeze the rest of the project. Pause preserves accepted results and invalidates active pure-response jobs. Resume queues fresh work. Subscription exhaustion pauses company work without paid fallback. Existing engineering recovery controls handle interrupted code execution.

## Agents improving themselves

The default code selection is Astra and agent instructions. Software tasks use the existing isolated engineering executor: Sage discovers, Atlas reviews the plan, Forge builds, Scout reviews the exact diff and checks, and Atlas accepts. The coordinator then automatically fast-forwards the selected repository to the accepted commit. Dirty checkouts, diverged branches, changed review evidence, and unavailable checks surface for recovery. This does not deploy or automatically push an agent-generated change.

Agents can propose a bounded self improvement in their structured result. Up to three such proposals may be added per project; each follows the same independent review process. Editable instructions live in `agent-playbooks/<agentId>.md`. The worker reads their committed content for future ordinary runs. Uncommitted notes are not loaded, and isolated employee advisory sessions do not receive founder guidance. This is behavior guidance, not authority to alter tool permissions, authentication, subscription limits, credentials, or private runtime sessions. Those controls remain outside the self-editable boundary.

The code selector also offers **Full access — Astra and Meta Clinic**. Atlas must assign every build task to one of those repositories, so a single project can coordinate work across both codebases without routing a task to the wrong checkout. Each build still uses its selected isolated checkout, independent code review, and passing repository checks before the coordinator merges it. Full access does not grant access to credentials, authentication, privacy controls, subscription rules, private OpenClaw runtime files, external sends, purchases, or agreements.

Meta Clinic code changes can also be limited to its explicit project selection. Astra self improvements always target Astra. The existing Meta Clinic executor's synthetic-backend test-environment limitation still applies; it cannot claim backend verification when that environment is unavailable.

## Evidence

- `node --test tests/programs.test.js` exercises planning, dependency scheduling, independent review, retries, exact draft handling, approval invalidation, ownership and impersonation boundaries, pause and quota behavior, and a synthetic reviewed agent-playbook commit and automatic merge.
- `node tests/programs.browser.mjs` uses a temporary synthetic database and no live agents to exercise import, intake, pause/resume, reviewed work, founder decisions, completion, and mobile layout.
- `npm run check` runs the repository regression suite and production build.

Synthetic checks establish local behavior. They do not establish a live OpenClaw response, a real vendor reply, real email delivery, or production integration acceptance. No existing business checklist is automatically imported or started by installing this feature.
