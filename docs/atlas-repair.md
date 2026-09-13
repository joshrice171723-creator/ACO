# Patch's Atlas setup repair

OpenClaw can migrate TOOLS.md into AGENTS.md. Astra previously required eight identical bootstrap files, so the migration blocked employee advisory requests before inference.

New advisory workspaces omit TOOLS.md. The seven remaining files must match the approved instructions. An existing unchanged TOOLS.md is still validated for backwards compatibility. Patch recognizes only the exact migrated duplicate of the approved instructions with TOOLS.md absent. Unknown text, changed tools, skills or workspace paths fail closed.

The founder can use **Ask Patch to repair Atlas** in Patch's recovery console. The local server checks the subscription policy and rejects active runs or gateway recovery. It backs up AGENTS.md under .runtime/atlas-repair-backups, restores approved instructions and verifies the setup. Repeated repair is a no-op. The database records success or failure. Files with symbolic links are rejected. This does not authenticate accounts, change model permissions, resume queues or retry jobs.

Patch's AI analysis receives sanitized setup and repair results. The repair itself is deterministic and available when inference is offline; the language model has no arbitrary file-edit permission. After a successful repair and a healthy engine check, retry the saved assignment separately. A setup check alone is not evidence of a completed model response.

Tests reproduce the migration in a synthetic workspace, verify backup and idempotence, reject unknown content and permissions, exercise access and active-work guards, and run a repaired advisory through the worker with a synthetic model response. The file-symlink test is skipped on Windows accounts without symlink privileges.
