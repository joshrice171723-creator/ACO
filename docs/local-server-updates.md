# Local server updates

The local Astra server detects changes to server JavaScript and its restart helper. It waits for edits to settle, checks changed files for syntax errors and relative source imports for missing files, then requests the existing controlled restart. Active assignments, outgoing messages, calendar publishing, maintenance and active writes delay the restart. The restart helper verifies the replacement process is ready. Remote hosting and isolated test instances do not auto-restart.

An authenticated runtime status endpoint reports pending or blocked updates. The page checks it every three seconds and shows a notice while waiting, reconnecting, or blocked. Syntax errors leave the current server running; another source edit triggers validation again. Helper failures are surfaced rather than retried in a loop. This checks syntax and relative file existence, not all runtime behavior; automated tests and live verification remain required.

Heartbeat pages show an explicit unavailable state with a retry button if an older or incomplete server response lacks heartbeat settings. They no longer render an empty tab.

After backend changes, verify the live endpoint and browser behavior after the replacement server responds. A frontend build or mocked browser fixture alone is insufficient evidence that the running backend loaded the change.
