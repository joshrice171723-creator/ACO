# Patch's Atlas setup repair

## Autonomous team maintenance

The local founder can authorize autonomous monitoring and repairs in Patch's console. This persisted authorization applies to all nine teammates plus Atlas's employee-advisory lane. The server checks every 30 seconds, including when the browser is closed and no assignments are waiting. The computer must be awake and the server running. This does not install an operating-system service or wake a sleeping computer.

Patch can restore missing approved AGENTS.md instructions and undo the exact recognized duplicate-tools migration. Each agent's configured workspace, skills and tool restrictions must pass inspection. Repair uses the same instructions as initial provisioning, preserves backups, verifies the result and records a sanitized event. Unfamiliar instructions or configuration are reported for review. Per-agent repair attempts have a persisted one-hour cooldown. Shared engine recovery retains its two-attempt hourly limit and process ownership checks.

Company pause, Patch pause, individual agent pause, active work, account limits and model restrictions still apply. Monitoring continues to record issues during pauses, but repairs stop. Disabling autonomous mode stops future automatic repairs. Existing separately enabled gateway recovery remains a separate setting. A blocked Atlas employee-advisory job is retried once only when its recorded error exactly matches the recognized bootstrap change and Patch has verified the repaired advisory workspace. That isolated lane has no tools or external actions. Other failed assignments, messages, purchases and approvals are not replayed. Review findings and repair results are kept in the console; no external notification channel is configured.

The deterministic watchdog performs these repairs without an AI call. Patch's AI analysis receives its operational evidence but does not have unrestricted shell, credential or permission-editing access. New repair types need implemented and tested procedures. This is authority to repair supported failures across the whole team, not a claim that every possible failure can be fixed automatically. Cooldowns distinguish failure signatures, with a separate maximum of three repair attempts per agent per hour. Approved instruction comparisons tolerate Windows line endings, UTF-8 BOMs and final blank lines.

OpenClaw can migrate TOOLS.md into AGENTS.md. Astra previously required eight identical bootstrap files, so the migration blocked employee advisory requests before inference.

New advisory workspaces omit TOOLS.md. The seven remaining files must match the approved instructions. An existing unchanged TOOLS.md is still validated for backwards compatibility. Patch recognizes only the exact migrated duplicate of the approved instructions with TOOLS.md absent. Unknown text, changed tools, skills or workspace paths fail closed.

The founder can use **Ask Patch to repair Atlas** in Patch's recovery console. The local server checks the subscription policy and rejects active runs or gateway recovery. It backs up AGENTS.md under .runtime/atlas-repair-backups, restores approved instructions and verifies the setup. Repeated repair is a no-op. The database records success or failure. Files with symbolic links are rejected. This does not authenticate accounts, change model permissions, resume queues or retry jobs.

Patch's AI analysis receives sanitized setup and repair results. The repair itself is deterministic and available when inference is offline; the language model has no arbitrary file-edit permission. After a successful repair and a healthy engine check, retry the saved assignment separately. A setup check alone is not evidence of a completed model response.

Tests reproduce the migration in a synthetic workspace, verify backup and idempotence, reject unknown content and permissions, exercise access and active-work guards, and run a repaired advisory through the worker with a synthetic model response. The file-symlink test is skipped on Windows accounts without symlink privileges.
