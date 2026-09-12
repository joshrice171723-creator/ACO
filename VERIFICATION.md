# Local verification — September 12, 2026

This is an initial local foundation, not the completed autonomous company vision.

## Verified

- 34 automated tests passed, including HTTP authorization, approval invalidation, duplicate-send prevention, credential encryption, recovery, subscription-only checks, read-only product-library boundaries, usage aggregation, retry preservation, unknown counters, employee visibility, sanitized/cached/stale quota snapshots, strict model allowlists, model persistence and dispatch headers, and profile/report ownership boundaries.
- Production frontend build passed.
- Initial desktop and mobile navigation checks passed without browser console errors.
- The final Meta Clinic library was inspected in the browser: five selected source notes, original path visible, read-only access.
- The subscription-only guard passed against the actual local OpenClaw configuration and credential stores. No credential contents were printed.
- Atlas OAuth sign-in completed. This is not proof of working inference or authentication for every agent.
- The simplified overview and AI usage workspace were inspected at desktop and 390px mobile widths. Removed workspace chrome is absent, usage filters work, navigation works, and tables scroll within their containers without page overflow.
- Agent cards open individual profiles. Atlas profile, plan-request prefilling, output empty state, configured tools and activity were checked in the browser. The model selector saved Luna in SQLite and was restored to Terra. Desktop and 390px profile inspection showed no horizontal page overflow and no browser console errors. No assignment was submitted; the company queue remains paused.
- The actual isolated gateway configuration was regenerated with explicit Luna/Terra policies for all eight agents, Terra/Luna defaults, Luna utility work and empty fallbacks. Astra's local guard passed after regeneration. Old configuration is backed up under ignored `.runtime`. Live inference remains unverified.
- Per-agent pause toggled to Enable new runs and back in the browser. The original enabled agent state and company-wide paused state were preserved.
- Saved Google client credentials loaded successfully and a real Google sign-in reached Josh Rice's founder workspace. Google later displayed the account as an approved tester; Astra's connection screen now shows Google connected. No live mail/calendar operation was tested.

## Not verified or complete

- The first bounded live AI assignment timed out after 300 seconds and remains blocked. Gateway startup/auth warming was slow; successful model output is not verified.
- After the model-policy change, gateway startup again had not produced a listener during verification. A separate OpenClaw CLI config validator also stalled during startup and was stopped. The direct local guard and synthetic policy tests passed; this is not a successful live OpenClaw model run. The gateway launcher remains starting in the background.
- OpenClaw restored a configuration backup after detecting missing metadata. The setup script now preserves that metadata on subsequent generation; a healthy restart and successful inference remain required.
- The new live allowance query did not return usable data within its bounded attempt. The usage page shows unavailable. Provider percentages/reset bars are covered by synthetic tests, not a successful live quota result.
- Live email delivery, reply retrieval and calendar booking remain unverified. No email or invitation was sent.
- Public hosting, employee rollout, automatic research/outreach/booking, scheduled delegation, sandboxed builder execution and autonomous QA are not complete.
- Only the selected Meta Clinic product notes are connected. The Provider Console is not embedded. North Star is not connected or modified.

Runtime logs, job evidence, tokens and local configuration stay outside Git. See README.md and SETUP.md for scope and remaining setup.
