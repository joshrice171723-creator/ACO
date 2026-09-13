# Recovery policy review

## Corrected unnecessary blocks

- Approved agent instructions now tolerate UTF-8 BOMs, Windows CRLF line endings and final blank lines. Text changes, unexpected permissions and redirected files still require review. Repairs back up the original bytes.
- A repair cooldown applies to the same diagnosed failure, rather than blocking a different recognized failure for the whole agent. An independent maximum of three repair attempts per agent per hour prevents repeated changing failures from causing a repair loop.
- Historical job incidents are marked superseded when the job is retried or a newer failed attempt replaces them. Only current open incidents gate automatic recovery. History remains available, and live quota pauses still apply.

## Retained controls and why

- Recovery can terminate only a launcher whose executable, arguments, process creation time and workspace match Astra's marker. A reused PID is not proof of ownership.
- An orphan candidate, occupied port, unreadable process state or stale lock still requires review. Legacy lock files contain no owner PID or creation time, so automatic deletion cannot establish that a live controller no longer owns the lock.
- Gateway startup gets two minutes before restart eligibility and at most two recovery attempts per hour. These protect an engine that is still starting from repeated termination.
- Employee ownership, exact email approval, duplicate-send prevention, subscription-only authentication and model allowlists remain enforced. Removing them would permit unintended access, repeated business actions or paid fallback.
- Autonomous repair honors company and agent pauses, active work and the founder's stored authorization.

## Execution-layer restriction

The earlier server restart was rejected by the tool execution layer with the generic message "blocked by policy". That control is outside Astra; the response did not identify a specific matching rule. This review does not change assistant/tool authorization, disable approval review or provide a workaround for that rejection. Loading the updated server remains a separate runtime activation step.

Regression coverage includes harmless encoding changes, real instruction changes, different failure cooldowns, repeated failed repairs, historical versus current quota incidents, process ownership and existing authorization boundaries.
