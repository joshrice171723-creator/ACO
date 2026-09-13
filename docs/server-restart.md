# Patch's controlled Astra restart

The local founder can select **Ask Patch to restart Astra** in the recovery console. This starts a detached Node helper over a parent-owned IPC channel. The server waits for the helper to acknowledge the request before returning an accepted response and closing its HTTP listener. The helper requires both its parent's IPC disconnect and actual process exit before launching the fixed Astra server entry point. It never kills a process.

The server temporarily stops taking requests and suspends the worker without changing persisted queue pause settings. Running assignments, pending sends, calendar publication, another write request or an in-progress support operation prevent admission. If the helper cannot start, Astra releases the worker and resumes monitoring. Duplicate requests cannot create multiple restart helpers.

The replacement inherits the original environment and production mode. A unique restart ID is supplied to the child. The helper checks `/api/server-instance` for that ID, rather than treating an arbitrary HTTP listener as success. The ID is an operational identity, not a credential. Restart outcomes are stored under `support:serverRestart` and audited in the database; startup logs are `.runtime/server-restart.log` and `.runtime/server-restart-error.log`.

If the original process does not exit within 30 seconds, no replacement is launched. If the replacement exits or does not become ready within 60 seconds, the helper records failure and stops; it does not create a restart loop or kill an unrelated listener. Inspect the local logs and start Astra manually when needed. Model/gateway health and assignment success remain separate checks.

The UI polls during restart and reconnects using its existing session. It displays the persisted success or failure. The endpoint is founder-only, rejects acting-as sessions, and is disabled for external hosting and isolated data-directory instances.

## Initial activation

A server already running older code does not contain the restart endpoint. It must be restarted once through its normal local operating workflow to load this feature. Afterwards the recovery-console action can initiate subsequent restarts. This feature does not change tool-execution approval policies or bypass an external restart rejection.

## Verification

Unit tests cover admission, duplicate requests, helper startup failure, parent-exit waiting and readiness identity. HTTP tests cover authentication, origin and local-runtime restrictions. A real-process synthetic test launches a temporary server, requests a restart, verifies that the old process exited and its helper started a replacement, checks the replacement ID, and confirms the persisted successful outcome.
