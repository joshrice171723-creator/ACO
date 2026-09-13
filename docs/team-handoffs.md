# Nova and Atlas requests

Lou can use Sales → AI help → Something else and write, for example:

> Ask the CEO to recommend five clinic types for pilot research.

Astra records the request from Nova to Atlas. Lou's original conversation shows the delivery state and the latest Atlas reply. Opening that reply lets Lou answer a clarification or continue the same advisory conversation. Atlas's profile identifies the employee and Nova as the source of the request.

Older assignments are not silently replayed. Use **Send request to Atlas** on the original Nova conversation when appropriate.

## What the states mean

- Sent: a linked Atlas assignment exists; it has not necessarily started.
- Reviewing: the Atlas run has started.
- Replied: Atlas returned text. This does not mean a clinic list was changed.
- Blocked or interrupted: inspect the recorded reason before retrying.
- Cancelled: the request is no longer queued. Provider work already started may still finish.

The implemented route is Nova to Atlas for advisory work, not unrestricted communication among every agent. It does not grant sales users founder approval rights, access to unrelated CEO conversations, or permission to execute tools, send email, or change pilot eligibility. Published pilot categories continue to use the targeting review and approval workflow.

Atlas employee requests use the separate `ceo-advisory` execution workspace. The company job and usage remain attributed to Atlas; the run records the isolated execution lane. Its model choices follow Atlas's allowlist, while utility work remains Luna/Terra. Normal Atlas research tools are unchanged. The lane receives only the employee request and its conversation, not founder memory or private CEO sessions. Run `node scripts/setup-atlas-advisory.js` to provision this local lane; the ordinary OpenClaw setup also includes it. Setup preserves existing subscription credentials and other agent entries.

## Verification

`npm run check` runs the regression suite and production build. `node scripts/handoff-review-fixture.js` starts an isolated UI fixture with fictional requests and replies; it never invokes OpenClaw or writes business records. Fixture results are UI evidence, not evidence of a live subscription-model response.
