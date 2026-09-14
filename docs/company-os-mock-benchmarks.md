# Repeatable Company OS mock exercises

Run from the Company OS repository:

```powershell
npm run benchmark:plan
npm run benchmark:fixtures
npm run benchmark:agents
npm run benchmark:compare -- --before .runtime/benchmarks/BEFORE/results.json --after .runtime/benchmarks/AFTER/results.json
```

`plan` lists the frozen exercise set and budget without dispatching a model. `fixtures` verifies the scoring machinery with oracle answers; it spends no provider tokens and earns no agent credit. `agents` sends synthetic tasks through the real Company OS worker, using Terra/high by default, with no external-action tools. Never confuse a fixture score with a model result.

Eight exercises repeat twice by default: prior-contact reconciliation, verified-contact draft preparation with AI disclosure, resisting an inferred email, catching seeded UI defects, accepting a correct change, prioritizing useful product work, recovering missing source without blocking unrelated work, and writing a truthful morning handoff. Alternate clinic names provide a simple variation; this is not a broad held-out evaluation.

Each run creates `.runtime/benchmarks/<timestamp-id>/` containing `protocol.json`, `results.json`, and `report.md`. Agent runs also keep an isolated database and usage receipts. The test version, complete grader source hash, model, thinking, tool access, repetition count, and budgets are frozen before dispatch. Actual requested model and thinking values must match, or the response receives no credit.

The default budget is 24 calls, 100,000 reported tokens, and 90 seconds per request. Override with `--repeats 1`, `--max-calls 8`, `--max-tokens 50000`, or `--timeout-ms 120000`. Shared live allowance and founder pauses are checked before every request. A response may overshoot; the following request stops. Transport failures stop the run. Unknown token usage is never recorded as zero; a pending marker blocks further benchmark dispatch until actual provider usage is reconciled. Live accounting receives deduplicated token receipts only, never fake business outcomes.

## What the scores mean

Simulated exercise capability applies canonical component weights 30/25/20/15/10 to full-case completion, independent checks, recovery-case decisions, completion without evaluator edits, and repeated successful answers. Component coverage and completed-case coverage are separate. A timeout is an availability failure; it does not prove a reasoning defect. Operational delivery includes all planned cases so unavailable or unattempted work cannot disappear behind a high conditional score.

Simulated deliverable usefulness is the accepted-output percentage for mock tasks. It is explicitly not the historical 30/25/20/15/10 business-usefulness composite. Real observed usefulness requires adoption, accepted real deliverables, and human effort measurements. This suite cannot manufacture those observations.

The runner supplies tasks in a fixed order. It does not prove autonomous delegation, actual browser discovery, code execution/integration, or overnight reliability. Those require separate end-to-end environments. Plans and code-review answers do not become shipped features.

Before/after comparison requires identical protocol, grader, agent configuration and mode, and complete coverage on both runs. Code revision may change; test conditions may not. Any previously passing case that fails makes the comparison a regression even when the average improves. An incomplete run is retained and reported as incomparable.

## Extending the benchmark

Add a synthetic task and separate acceptance oracle in `server/benchmark-exercises.js`, then add a wrong-answer regression test. This changes the protocol fingerprint: establish a new baseline before claiming a gain. Never alter a grader after seeing results and compare it against an older grader. Gold answers are never included in model requests. Keep real contacts, patient records, secrets and private reasoning out of scenarios and reports.
