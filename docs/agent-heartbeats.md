# Agent heartbeats

Every People & AI agent card has a Heartbeat link: a filled red heart means active; an outlined heart means paused, unconfigured, or unavailable. Clicking it opens that agent's dedicated Heartbeat page, with a direct address that survives refresh. The founder can edit the instructions and interval, save them, then resume or pause the schedule. Intervals range from 5 minutes to 7 days. New schedules start disabled; no recurring assignment is authorized until the founder enables it.

Astra stores these schedules in its database and queues each check-in through the ordinary OpenClaw worker. Astra must be running. This does not enable OpenClaw's separate native heartbeat or change its private gateway configuration. Patch's recovery monitor and the engineering improvement workflow retain their separate controls.

The panel shows schedule status, the next check-in time, and the latest recorded check-in status and time. Instructions and founder-owned run details remain scoped to the founder. Other employees can see schedule timing for teammates they can access.

Pausing or changing a heartbeat cancels its queued check-ins. Running work can finish, and manual assignments are unaffected. Resuming waits a full interval. Schedules persist across restarts; overdue schedules enqueue one check-in instead of replaying all missed intervals. Each agent has at most one queued or running heartbeat. Company pauses, agent pauses, revoked founder access, and subscription quota pauses prevent scheduled execution. Jobs retain their normal model policy and authorization checks.

Heartbeat responses appear in the agent's conversations and recorded run reports. A check-in does not grant permission to send messages, spend money, or change access. Changes to heartbeat instructions carry a revision so stale edits and previously queued mandates cannot silently run.
