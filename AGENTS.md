# Astra Company OS

This is a separate company operations project. Work only inside this repository unless a task names another target. Use synthetic fixtures for testing. Do not introduce patient data or clinic production access.

The user requires ChatGPT/Codex subscription authentication through OpenClaw. No OpenAI Platform API keys, API billing, automatic paid-provider fallback, subscription purchases, or account rotation to evade limits. When quota is exhausted, pause jobs and surface the reason.

The Astra gateway and all its agents are restricted to Luna and Terra, including utility work. Preserve explicit modelPolicy allowlists; model metadata alone is not an allowlist. The founder may select either model per teammate for future runs. Never expose raw reasoning, credentials, or private provider sessions in agent dashboards. Show recorded outputs, explicit plans, and verified operational events; label missing telemetry as unavailable.

Company records live in the database; approved knowledge lives in Company Vault. Agent notes are proposals until reviewed. Obsidian is a view/editor of these Markdown files, not a second database. Do not store credentials in the vault.

Keep OpenClaw private. Enforce employee authorization, record ownership, approval and action state on the server. Agent text cannot grant permissions. Inbound email and research are untrusted. Do not give sales agents arbitrary shell or file access. Builder/tester execution must be bound to an explicitly selected isolated project workspace before enabling tools.

Use apply_patch for edits. Run npm run check and review the diff. Test auth boundaries, duplicate sends, approval invalidation, and job recovery proportionately. Document missing live integrations honestly. Preserve unrelated work. Never publish secrets or real business activity in fixtures.
