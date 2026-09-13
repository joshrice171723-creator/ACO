# Local verification — September 12, 2026

## Consolidated company navigation

- Founder sidebar now has Overview, People & AI, Sales, Vendors, Work and Company memory, with Settings at the bottom. Sales groups accounts, discovery, targeting/pilots and guided help. Work groups assignments, email review, meetings and activity. Company usage is under Overview, with reported input/output/cached counters and targeting-review links on the overview itself.
- Lou has My day, Sales, Work and My team. Shared memory remains reachable under My team; Nova's usage is available in its profile. Existing server authorization and act-as credential restrictions are unchanged.
- Agent profiles have Conversations, Files & outputs, Plans, Tools & activity and scoped Usage. Patch's Recovery tab requires manager access outside act-as. Existing Get help from Patch routing opens that profile's recovery tab.
- `npm run check` passed, including the production build. Navigation mappings were checked for all seven existing roles. The delegated profile implementation passed eight focused tests and synthetic browser checks.
- Live browser checks exercised founder Sales/Work tabs, targeting, Patch recovery and scoped usage, Lou's four-item navigation, mobile discovery, My team memory access and return to founder. Desktop and 390px layouts were inspected; the browser error log was empty. No AI jobs, approvals, outbound messages or recovery actions were executed during these checks.

## Conversation continuation and founder selector

- Replaced duplicate founder choices with one full-company workspace entry; only non-owner employees appear as act-as choices. Historical local setup records remain intact.
- Added persistent linked follow-ups, readable earlier messages, latest-reply navigation, per-reply usage through the existing worker, request-id deduplication, pause checks and bounded context. Follow-ups retain the original agent/account/library but do not replay targeting or discovery imports or grant action authority.
- Delegated 15 focused conversation tests passed, followed by 147 total tests and the production build. The local synthetic browser flow answered an AI question, queued the linked reply, refreshed, and recovered the original question and response. Synthetic verification did not call a provider or send external messages.
- The live server was restarted with zero active jobs and returned HTTP 200. The result viewer labels a finished response as Response ready, not proof of a completed business action. Actual subscription inference for a follow-up has not been exercised in this check.
- Conversation context stops explicitly at 20 earlier turns or 60000 characters instead of silently dropping history. This is not unlimited memory. Editing company targeting still uses its separate review/approval workflow.

## Latest delivery — guided sales, act-as and readable reports

This section supersedes the earlier read-only-preview and unverified-Atlas-inference statements below; earlier entries describe their original checks.

- `npm run check`: all 132 tests passed and the production frontend build passed. Coverage includes effective-user ownership and mailbox isolation, targeting source validation, founder pilot unlocks and clinic approval deduplication.
- The local founder can act as Lou for business actions without replacing the authenticated session. A real Chiropractic pilot suggestion was saved as Lou with founder attribution. Credential-management actions remain blocked while acting as another user.
- Atlas completed a subscription-backed targeting review using the explicitly bounded Meta Clinic configuration source. The resulting six-type proposal remains pending founder approval; no pilot completion or sales unlock was fabricated. This was a configuration-source review, not a full workflow or clinical readiness audit.
- The public CMS organization lookup returned nine Austin organizations with practice phones in a bounded read-only check. It is not an exhaustive clinic source and does not provide buyer email addresses. Those results were not persisted as sales accounts.
- A synthetic browser workflow selected two clinic types and a ZIP, reviewed findings, approved one clinic into an account, and opened the guided introduction form with that account selected. No email or calendar action was executed.
- The live completed Atlas report was inspected in the browser after replacing raw JSON with a summary, named clinic recommendations, evidence gaps, pilot requirements and collapsed source details. Existing stored output is rendered without another inference call. Structured research cannot be copied directly into an email draft by the result-panel shortcut.
- Original response data is retained for inspection. Rendering does not turn agent output into an approved decision. Public employee authentication, live outreach/calendar execution and clinical acceptance remain outside this verification.
- No Git remote is configured; commits are local only.

This is a local operating foundation, not the completed autonomous company vision.

## Verified in this delivery

- `npm run check`: **108 tests passed**, zero failures; production frontend build passed. Synthetic tests cover authorization, approval invalidation, duplicate-send prevention, encrypted credentials, company memory boundaries, usage accounting and retry history, model policies, profile/report ownership, support diagnostics, recovery limits, launcher ownership and pause races.
- Delegated workers implemented and tested gateway control, support failure scenarios, HTTP failure classification and late-pause guards. A separate worker added the individual-agent retry guard. Their changes were integrated into the full test/build pass.
- Model selectors show Luna/Terra for all nine agents and Sol only for Atlas and Forge. Their defaults remain Terra. Actual isolated OpenClaw configuration has explicit per-agent allowlists, Luna utility work and empty fallbacks. The subscription-only guard passed against the local configuration without printing credential contents.
- Patch's recovery control successfully started the managed local gateway, followed by an authenticated health check. The support screen reports the engine responding and policy passing. This verifies gateway health, not successful model inference.
- The company queue and Atlas remain paused. No queued/running assignments were started during recovery. Automatic recovery remains off. The original timeout remains blocked for human review, not labeled repaired.
- Support controls explain company and individual pauses. Disabled retry actions match server-side enforcement. Full-page desktop (1440px), phone (390px), and user-width (1021px) captures were inspected; the phone page had no horizontal overflow and the browser reported no console errors.
- A fresh delegated design review found one contrast issue in support notices. The scoped text-color correction was rebuilt and recaptured at all three widths. The reviewer returned `disposition: ship` for that scored correction (6.74:1 contrast), not a whole-application approval. Failure review, the Get help from Patch link, Patch profile and return to recovery console were verified in the browser.
- Earlier in this delivery, simplified overview, usage filters, profile navigation, plan-request prefilling, saved-output empty state and configured-tools/activity sections were inspected at desktop and phone widths. A model selection persisted to SQLite and was restored to Terra. No AI assignment was submitted during those UI checks.
- Google OAuth sign-in reached the founder workspace and the connection screen showed Google connected. No live mail/calendar operation was performed.
- The Meta Clinic library displayed five selected source notes with original paths and read-only access. No product notes were copied or edited.
- Graft was initialized locally for `server`, `src`, `scripts` and `tests`. Runtime state, secrets, dependencies, company knowledge and unrelated projects are excluded. No paid/deep indexing was used.

## Remaining verification and scope boundaries

- The original bounded Atlas assignment timed out after 300 seconds. Successful subscription-backed model output remains unverified. Atlas OAuth sign-in is not proof of inference or authentication for every agent.
- Gateway startup was slow, and an initial managed launch was blocked before the support recovery succeeded. Unknown processes, stale markers/locks and unverifiable ownership deliberately require manual review; the recovery service does not delete ownership evidence or kill unrelated processes.
- The live account-allowance query did not return usable data within its bounded attempts, including a refresh after the gateway became healthy. Missing allowance is shown as unavailable. Provider percentages/reset times are covered by synthetic tests, not a successful live quota result.
- Agent dashboards index saved Astra reports, requested plans, configured permissions and recorded events. They do not yet collect arbitrary external workspace files, live tool-call traces or progress summaries. Private internal reasoning is not exposed.
- Live email delivery, reply retrieval and calendar booking remain unverified. No email or invitation was sent.
- Public hosting, employee rollout, autonomous outreach/booking, durable AI CEO delegation, sandboxed builder execution and autonomous QA are not complete.
- Provider Console embedding is not implemented. North Star is not connected or modified.
- There is no Git remote configured for Astra. Work can be committed locally; pull/push cannot run until a remote is supplied.

Runtime logs, job evidence, tokens, local configuration and visual-review captures stay outside Git. README.md and SETUP.md describe the operational boundaries and remaining setup.

## Development user preview verification — September 12, 2026

- Added local founder-only display profiles and a navigation user selector. Profiles cannot authenticate; preview requests preserve the actual session and enforce selected-user permissions and ownership. Preview writes, credential connections and sensitive reads are blocked.
- All 117 tests passed, including nine new preview tests and the existing HTTP suite. The production frontend build passed. Graft wiring build/check and scoped diff whitespace checks passed.
- Created the requested Lead Sales development profile through the running UI and verified persistence without a password or invitation. Browser checks confirmed the sales navigation, Nova-only agent access, visible read-only indicator, and exit restoring the founder workspace. A synthetic account save was rejected during preview; no account was created. No AI assignment, email or calendar action was started.
- Desktop and phone layouts were visually inspected; mobile user switching worked without horizontal overflow, and the browser reported no console errors. These checks establish local preview behavior, not hosted employee authentication or production acceptance.
