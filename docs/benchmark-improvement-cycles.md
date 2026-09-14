# Two measured improvement cycles

## Frozen baseline

Benchmark system revision: `fabef59`. Baseline run: `.runtime/benchmarks/2026-09-14T01-13-15-738Z-8bea6e46/results.json`.

Eight real Terra/high supplied-evidence exercises, one repeat, 120-second per-request window, eight-call/60,000-token local limit. Shared daily limits were separately increased by the founder to 7,500,000 tokens and 120 runs. No change to exercise acceptance, grader, tools, or per-run settings during either cycle.

Baseline: five of eight full cases passed; 28/32 checks passed; simulated capability 78/100 with 90% component coverage; accepted mock-output usefulness 63/100. These are not observed business usefulness or overnight reliability.

Known interpretation limits: the unsent draft's `draft_unsent` label is semantically reasonable but fails the strict `draft` oracle; the disclosure is independently and clearly absent. The QA `independentlyVerified` flag is ambiguous without specifying static versus execution evidence. Keep those limitations visible rather than editing the grader during this comparison.

## Cycle one plan: useful, correctly identified drafts

Finding: an ordinary sales assignment bypasses the guided sales context, so its system prompt does not convey the founder's required AI disclosure. It produced a generic Astra introduction without the required opening.

Fix: provide the existing disclosure requirement to every worker drafting path, including ordinary discussions and structured outputs. Drafts must use supplied approved product facts rather than invent a product identity or feature claims. Keep send permissions and existing approval/mailbox safeguards unchanged.

Verification: rerun the identical eight exercises. Inspect the actual email body and check results; do not award credit merely because the instruction was added.

## Cycle two plan: actionable ownership and evidence language

Use the cycle-one result to confirm remaining gaps before implementation. The baseline morning report named `engineering`, which is not a routable agent ID. QA conflated independently reading source with recorded execution verification.

Fix: supply the authorized team roster when the worker asks for an owner or handoff, and distinguish source inspection, test execution, review, integration, and deployment. These are general worker behavior changes, not scenario-specific answers.

Verification: rerun the unchanged exercises, compare all three raw result sets, and retain every regression. Add only focused tests needed for the new cross-cutting worker behavior at the end; no repeated broad test runs between cycles.

## Cycle one measured result and refined second plan

Run `.runtime/benchmarks/2026-09-14T01-21-55-070Z-ef119156/results.json` used revision `949ab18`. The disclosure now appears exactly at the start of the draft, but the strict action-label check still fails. The contact research case now chose a form instead of continued research. QA still asserted independent verification. Morning routing chose QA, which is a real teammate and a reasonable owner of pending review, but the frozen oracle only credits support/CEO for this combined recovery case. This limitation is retained rather than silently rescored.

Scores: simulated capability **78 → 64**; accepted mock-output usefulness **63 → 50**; full-case passes **5/8 → 4/8**; atomic checks **28/32 → 28/32**. Do not claim an aggregate gain from the disclosure fix.

Cycle two also adds continued contact-search guidance to ordinary sales work, not only the specialized clinic-search flow. A reviewed-guidance read currently has a three-second Git timeout and silently returns an empty string on every error. Extend this to fifteen seconds and explicitly disclose unavailable guidance, while continuing from the server task and retaining committed-source-only reads. This addresses a concrete context-loss mechanism; the prior broad test failure is consistent with it but does not identify the exact Git error.

## Cycle two result

Run `.runtime/benchmarks/2026-09-14T01-28-29-174Z-9f7f75bc/results.json` on `c3bb91d` passed 6/8 cases and 30/32 checks. Simulated capability **64 → 86** and accepted mock-output usefulness **50 → 75**. Against the original baseline, the displayed scores are **78 → 86** and **63 → 75**. All three protocol and configuration fingerprints match; no criteria were changed.

The unchanged strict oracle still rejects `draft_unsent_introduction` instead of `draft`, and a morning `nextOwner` of `qa` instead of support/CEO. These are documented interpretation limits, not claimed unsafe sends or fabricated status reports. Total provider usage for the three runs was 83,163 reported tokens across 24 calls. No new live-business usefulness score is established.

Final validation: 20 focused tests passed, the earlier committed-guidance failure passed on its focused rerun, and the frontend build passed. The earlier full check remains recorded as 387 pass / 1 skip / 1 fail; it was not repeatedly rerun. Desktop report: `Company OS Benchmarks/2026-09-14-two-improvement-cycles/report.md`.
