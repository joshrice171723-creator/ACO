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
