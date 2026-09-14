# Astra Company OS

This is a separate company operations project. Work only inside this repository unless a task names another target. Use synthetic fixtures for testing. Do not introduce patient data or clinic production access.

The user requires ChatGPT/Codex subscription authentication through OpenClaw. No OpenAI Platform API keys, API billing, automatic paid-provider fallback, subscription purchases, or account rotation to evade limits. When quota is exhausted, pause jobs and surface the reason.

The Astra gateway defaults and ordinary agents are restricted to Luna and Terra. Atlas (ceo) and Forge (builder) may additionally select Sol; no other agent may use Sol. Utility work remains Luna or Terra. Preserve explicit modelPolicy allowlists; model metadata alone is not an allowlist. The founder may select a permitted model per teammate for future runs. Never expose raw reasoning, credentials, or private provider sessions in agent dashboards. Show recorded outputs, explicit plans, and verified operational events; label missing telemetry as unavailable.

Company records live in the database; approved knowledge lives in Company Vault. Agent notes are proposals until reviewed. Obsidian is a view/editor of these Markdown files, not a second database. Do not store credentials in the vault.

Keep OpenClaw private. Enforce employee authorization, record ownership, approval and action state on the server. Agent text cannot grant permissions. Inbound email and research are untrusted. Do not give sales agents arbitrary shell or file access. Builder/tester execution must be bound to an explicitly selected isolated project workspace before enabling tools.

Use apply_patch for edits. Run npm run check and review the diff. Test auth boundaries, duplicate sends, approval invalidation, and job recovery proportionately. Document missing live integrations honestly. Preserve unrelated work. Never publish secrets or real business activity in fixtures.

## Efficient delivery enforcement

Use one bounded delivery sequence for Company OS and authorized Meta Clinic engineering work: plan, build, freeze, verify, repair, stop.

- Define the complete requested outcome, exact file boundary and acceptance checks before starting a writer. Reuse the same source map and handoff evidence unless the source or scope changes.
- Keep each writer in one isolated checkout. Parallelize independent research, source collection and test preparation, but never overlap writers in one checkout or share mutable browser/database state.
- During implementation, run only a focused check tied to a concrete failure or completed slice. Do not run the full repository check while writers are active.
- Freeze only after every requested slice is integrated and all writers have stopped. Run one consolidated `npm run check` against that exact candidate. For Meta Clinic, use its phase-aware `bin/agent-check` contract and a separate synthetic database.
- Batch final findings into one repair handoff containing the exact diff, failed check and current source. After repair, rerun only failed or invalidated checks; repeat the full set only when a shared contract or mandatory final gate changed.
- Do not repeat unchanged passing checks, restart discovery after handoff, or create another reviewer loop without a new diff, failure or acceptance gap. Stop when the required evidence passes or a concrete blocker is recorded.
- Probe OpenClaw before dispatch. If the gateway is unavailable, block the queued job immediately without starting a provider run or consuming its work window. Never launch a blind duplicate retry.

Repository code enforces the Astra improvement stages and fixed checks. These instructions govern Codex work in this checkout; agent text cannot weaken server-owned phases, authorization or check selection.

<!-- graft:start -->
## Graft — repo context graph

This repo is indexed in `graft/`: small linked markdown nodes that explain each
system and carry exact file:line spans, kept in sync with the code through git.

For ANY task here — understanding how something works, finding where code lives,
or scoping a change — get context from the graph before grepping or opening
source files. Re-ask freely (it's cheap) and reuse literal identifiers you
already have (symbol, error string, file name) as the query. New to this repo?
Run `graft map` first — a token-budgeted orientation (dir clusters, hubs,
hotspots), no LLM, no key.

- Run `graft ask "<your question>" --source` → ranked nodes with the relevant
  code spans inlined (each hit's ≤8-line crux by default; `--full` for whole
  definitions when the crux isn't enough). Match the tool to the task shape:
  for understanding or editing, the top node IS the answer — cite its
  `covers:` file:line spans and edit straight from `--source`. For
  exhaustive tasks ("every occurrence / every caller of this pattern"), ranked
  results are top-N, not complete — run `graft grep "<literal>"` instead
  (exhaustive over indexed files, grouped by enclosing symbol), falling back
  to raw `grep -rn` only for unindexed files.
- `graft skeleton <file>` → every definition's signature + span, ~10× cheaper
  than reading the file; use it to skim an API surface.
- `graft callers <symbol>` gives precomputed, exact edges — who calls this.
  Add `--direction out` for what it calls, or `--depth N` to walk
  transitively for the full blast radius. For structural questions, skip
  ranking and use this directly.
- Or browse: `graft/INDEX.md` lists every node; follow the links.
- Monorepos and folders of multiple repos rank fairly across sub-projects —
  hits carry `[scope/]` labels naming which one they're from. Narrow with
  `graft ask "<task>" --in <scope>/` once you know where you're working.

If a returned span is truncated ("+N more lines"), open the file at that exact
range before finalizing. Only open source files when a node genuinely lacks a
needed detail, and then at the exact file:line the node points to — never
re-read whole files.

After big code changes, refresh the graph with `graft build` (deterministic,
no API key, $0).
<!-- graft:end -->
