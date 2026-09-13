---
name: Astra Company OS
description: Dark operating console with named actions and evidence-led work records.
colors:
  pine: "#0e639c"
  lime: "#094771"
  paper: "#252526"
  workspace: "#1e1e1e"
  sidebar: "#181818"
  ink: "#d4d4d4"
  heading: "#f3f3f3"
  muted: "#a7a7a7"
  line: "#3e3e42"
  control: "#3c3c3c"
  focus: "#3794ff"
  text-action: "#4daafc"
  support-paper: "#4a321d"
  support-ink: "#f2c879"
typography:
  headline:
    fontFamily: "Segoe UI Variable Text, Segoe UI, system-ui, sans-serif"
    fontSize: "32px"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-.035em"
  title:
    fontFamily: "Segoe UI Variable Text, Segoe UI, system-ui, sans-serif"
    fontSize: "19px"
    fontWeight: 700
    letterSpacing: "-.025em"
  body:
    fontFamily: "Segoe UI Variable Text, Segoe UI, system-ui, sans-serif"
    fontSize: "14px"
    lineHeight: 1.7
  support-body:
    fontFamily: "Segoe UI Variable Text, Segoe UI, system-ui, sans-serif"
    fontSize: "13px"
    lineHeight: 1.7
  label:
    fontFamily: "Segoe UI Variable Text, Segoe UI, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 700
rounded:
  badge: "3px"
  field: "3px"
  control: "3px"
  notice: "6px"
  card: "12px"
spacing:
  inline: "12px"
  compact: "18px"
  section: "24px"
components:
  button-primary:
    backgroundColor: "{colors.pine}"
    textColor: "{colors.heading}"
    rounded: "{rounded.control}"
    padding: "10px 15px"
  button-secondary:
    backgroundColor: "{colors.control}"
    textColor: "{colors.heading}"
    rounded: "{rounded.control}"
    padding: "10px 15px"
  button-text:
    textColor: "{colors.text-action}"
    typography: "{typography.label}"
    padding: "5px 0"
  support-notice:
    backgroundColor: "{colors.support-paper}"
    textColor: "{colors.support-ink}"
    typography: "{typography.support-body}"
    rounded: "{rounded.notice}"
    padding: "14px 18px"
---

# Astra interface

## Overview

**Creative North Star: "The operating console"**

The working app uses an operating-console layout: persistent dark navigation, charcoal work surfaces, blue actions and selection, and compact named work queues. It is designed for a founder and staff using the app throughout a normal office day. The shared theme at the end of `src/style.css` is authoritative; the earlier pine, citrus, pale-surface and Manrope descriptions are historical, superseded by the separate command-workspace theme change.

The support extension inherits this established console language. It adds evidence-led diagnosis and named local recovery actions; the surface contract remains in `.impeccable/surfaces/src-supportworkspace-jsx.md`.

**Key Characteristics:**

- Persistent dark navigation and charcoal work surfaces.
- Compact named actions and line-separated work records.
- Explicit status, reasons and evidence beside recovery controls.
- Dense readiness ledgers that keep source boundaries, ownership, recorded agent work and next actions visible together.

Initial-build history (the following original note applies to the initial build, not the later support extension):

Design workflow note: the Impeccable concept helper failed with a Windows native runtime assertion. The build continued with frontend-design and an in-thread visual inspection; no independent Impeccable reviewer verdict is claimed.

Support extension review, 2026-09-12: the fresh delegated reviewer reported only the scored notice/explanation contrast issue. The then-current #43564b foreground on #f4eddd was reported at 6.74:1; final disposition was ship for that scored contrast fix only, with no visible regressions reported. The build passed per the supplied handoff. This documentation pass inspected source, not the running app; it does not claim whole-app design verification, accessibility certification or production readiness.

That support contrast result belongs to the former light theme and does not certify the later dark theme. The targeting documentation refresh on 2026-09-13 records the current shared tokens and the user-requested board direction in `.impeccable/surfaces/src-targetingplan-jsx.md`. Its review scope is desktop board/detail and mobile top/detail viewport screenshots using synthetic records. The delegated reviewer's final disposition is ship for three scored fixes: guidance contrast (reported at approximately 6.93:1), a full first card visible in the mobile first viewport, and corrected design documentation; no regression was observed in that scoped evidence. This documentation pass inspected source only and records that supplied verdict without claiming whole-app verification. No image comp was needed for the concrete in-app board direction, and no raster asset ships with this change; screenshots are test evidence.

The Meta Clinic readiness extension applies the same console language to a cross-functional operating ledger. Its supplied finish-review disposition is ship for the reviewed surface. The durable pattern is recorded here; the surface-specific responsibility, evidence and responsive contract lives in `.impeccable/surfaces/src-metaclinicportfolio-jsx.md`. This documentation update does not turn a design verdict into proof of live integrations, commercial readiness or clinical operation.

## Colors

Charcoal surfaces carry dense operational content. Blue identifies actions, selection and keyboard focus. Preserve the existing custom-property names even where their historical color names no longer describe the hue.

### Primary

- **Pine:** the existing `--pine` token now supplies blue primary actions and native checkbox accents.
- **Lime:** the existing `--lime` token now supplies dark-blue selection, including selected targeting counts.
- **Focus / Text Action:** bright-blue keyboard outlines and named text actions.

### Neutral

- **Paper / Workspace / Sidebar:** charcoal record surfaces, the darker application canvas and persistent navigation.
- **Ink / Muted:** main text and subordinate descriptions.
- **Line:** quiet record and section boundaries.
- **Support Paper / Support Ink:** the current shared dark-amber notice background and text literals. Existing support paragraph overrides must be considered separately; the historical light-theme contrast result is not evidence for them.

**The Readable Notice Rule.** Keep notice text and pause reasons readable against their actual rendered surface. Targeting hints use the shared muted token, including read-only and approval guidance; do not reuse a light-theme foreground literal on the dark canvas.

## Typography

The current shared font stack is Segoe UI Variable Text, Segoe UI, system-ui, sans-serif; the brand uses Segoe UI Variable Display. Manrope remains an earlier implementation detail, not the active shared font. Body copy uses a compact sans-serif scale; Cascadia Code and Consolas serve Markdown/code editing and technical text. Lucide provides the consistent icon set.

The frontmatter records the shared headline, title, body and label roles. Support retains that compact ramp: its introduction uses a local 26px heading, state values use 20px at weight 600 (16px on narrow screens), and incident and notice prose use support-body. Captions remain 11px. These local hierarchy adjustments do not establish a new global display scale.

## Layout

The overview leads with a next action, actual record counts, work in motion and the human approval queue. Empty states explain the next step without fabricated business data. Subordinate work areas use tables, lists and focused side panels. The memory view pairs a searchable file index with the real Markdown document.

Desktop navigation collapses behind a menu on narrow screens. Forms become one column; tables scroll horizontally inside their containers. Focus rings, reduced-motion support, live status messages and labeled fields are included. Desktop and phone visual inspection is local evidence, not an accessibility certification.

The shared shell caps its main content at 1610px. Support presents three state columns between horizontal rules, using 24px gaps and vertical padding. Actions wrap with 12px gaps; incident records form a vertical list. Pause explanations limit prose to 70ch and incident prose to 75ch.

At 650px and below, support introduction and health columns stack; each state becomes a label/value row, action buttons fill the width, and incident padding contracts to 18px 12px. This support breakpoint is distinct from the incumbent navigation and form transition at 700px.

Clinic targeting uses four stage columns with 16px gaps, two columns at 1200px and below, and one at 700px and below. Focused records use two equal columns with a 40px gap for evidence and the pilot editor; on mobile they stack and the editor gets a top divider. The mobile preamble is compact: the responsibility line remains, introductory and review-notice supporting prose is hidden, and all view labels remain while History and Suggestions counts are hidden. The final reviewed mobile capture showed the full first card in the first viewport; that evidence is limited to the captured viewport and synthetic state.

The readiness ledger keeps each workstream as one line-separated two-column record: decision and ownership context on the left, recorded agent work and row actions on the right. Assignment and state forms open inline across the full record so users do not lose the workstream context. At 1050px and below, activity stacks under the workstream with a top divider; at 900px and below, evidence, outreach and company sections become one column while the five-count summary becomes a compact three-column grid; at 580px and below, the header and its action area stack.

## Elevation & Depth

Support and targeting use boundaries, spacing and tonal surface changes for hierarchy. Targeting lanes mix paper with 6% ink; cards use paper and a line border, with 10% ink in their hover surface. Shared controls have a subtle lower shadow; the toast, drawer and mobile navigation have overlay shadows. Button and targeting-card background feedback lasts .15s; the shared reduced-motion rule removes transitions and animations.

**The Flat Support Rule.** Separate support states and incidents with lines and spacing; use warm tonal panels for explanations and notices. Support introduces no elevation effect.

## Shapes

Retain compact controls: shared buttons, fields and badges use 3px corners, navigation uses 4px, and notices retain 6px. Existing cards and targeting lanes/cards retain 12px corners. Targeting attention/approval panels and support pause explanations use 8px; incident records remain line-separated.

## Components

### Buttons

Named text carries the action; line icons supplement it. Primary and secondary buttons use 12px type at weight 600, a 39px minimum height and 10px 15px padding. Primary hover uses #1177bb; secondary hover uses #505050. Text actions retain weight 700 and underline on hover. Disabled controls retain the incumbent half-opacity treatment and unavailable cursor. Shared focus-visible outlines are 3px with a 3px offset in the focus color.

### Notices and pause explanations

Retain transient feedback, recovery history, agent-pause notices and pause explanations. Transient feedback uses a status role; errors retain the separate alert role and incumbent error treatment. Keep the pause reason readable on the actual warm surface. The earlier support paragraph color fix is historical evidence; support was not re-reviewed during the targeting change.

### Native inputs

The support opt-in uses an 18px native checkbox with the pine token's current blue accent, a directly associated label and subordinate explanatory text. Preserve its busy-state disablement and founder-only rendering as implemented. Shared text fields use labeled dark-gray surfaces with visible borders and light text.

### Navigation and records

AI usage separates Astra run activity from account-wide subscription allowance. Missing measurements use an em dash, not zero. A timestamp and explicit stale/unavailable state accompany provider allowance; no API dollar estimates are shown.

Sales navigation retains Accounts, Find clinics, and AI help. Clinic targeting is now a separate permanent destination for owner and manager roles. Sales employees retain their role-specific navigation and use their help path for exceptions and new capabilities; adding the destination does not grant founder approval authority.

### Clinic targeting board and focused records

The responsibility line explicitly separates Atlas recommending clinic types, the founder reviewing pilot outcomes, and Nova finding clinics. The four query-link views are Pilot board (`view=board`), Plan reviews (`view=reviews`), History (`view=history`) and Suggestions (`view=suggestions`), with visibility reflecting role and available records. Type and review links select one focused record through `type` or `review` query parameters, preserve a back link, and move keyboard focus to the record heading.

The board groups records by pilot stage and sorts A–Z within each stage. It explicitly states “No priority assigned”; column order, recency and visual position must not imply an invented priority. Cards show the type name, stage, short rationale, recorded source and named record action. Linked `sourceReviewId` evidence identifies an Atlas plan; absent provenance says “Original source unavailable” and must not be inferred from similar names. Review lists put newest proposals first and explain that proposals are alternatives, not sequential approval steps.

The focused record separates rationale, pilot goals, known gaps and expandable evidence from the pilot form. Founder sales approval remains an explicit checkbox and save action, tied to a completed pilot, linked clinic account and outcome evidence. It records a business decision, not clinical or security certification. Nova's discovery link is distinct from Atlas's plan request. Preview, paused, empty, missing-record and unavailable-provenance states keep explanatory text. The board has no drag interaction that could bypass a decision.

AI cards open individual workspaces. Use a named profile button for keyboard access and explicit text for pausing new runs. Company queue state must override misleading idle/ready labels. Model selectors live on both cards and profiles. Separate assignments, saved outputs, explicit plans, and configured permissions; never dress missing telemetry up as live activity.

### Readiness workstream ledger

Use a warm boundary banner immediately below the surface header to name the source and evidence date, then state what the record does not prove. Keep aggregate assignment count in the summary and the recorded agent-work count inside every workstream; an empty row says no one is assigned rather than implying invisible activity.

Each workstream remains a dense line-separated record rather than a detached card. Show status, title, target, exact next action and best-fit teammates before the activity column. Keep “Assign an agent” and “Update state” as explicit row actions. Their forms open inline within that record: assignment selects the teammate, bounded source access and requested outcome; state editing records status, target date, exact next action and founder note. Preserve the warning that source access does not grant patient-data access or permission to publish.

Support health uses a definition list with textual engine, company-queue and guard states. Failure history uses line-separated records with a named assignment link, a neutral status badge, dated metadata, guidance and explicit actions. An empty history describes the absence of recorded incidents.

### Recovery controls

Keep local checks and engine recovery distinct from model-driven investigation, queue resume and assignment retry. Render controls according to the supplied role and state; explain a paused queue near the actions. These are observed UI behaviors, not independent verification of backend safeguards.

## Do's and Don'ts

Keep the workspace chrome minimal: no simulated company switcher, redundant breadcrumb, persistent subscription label, marketing footer or decorative arrow affordances. Page titles and named actions provide orientation. Technical connection details stay in an expandable section. Retain actionable errors and approval/access controls.

### Do:

- Do retain named engine, queue and guard states with an explicit last-checked time.
- Do keep pause explanations, disabled controls and role-dependent actions aligned with the actual reported state.
- Do preserve visible keyboard focus, labeled native inputs and reduced-motion behavior.
- Do preserve Atlas/Nova responsibility, recorded provenance, explicit priority absence and founder sales decisions in targeting.
- Do pair readiness counts with inspectable recorded work and an explicit no-assignment state.
- Do keep source date, evidence boundary and non-proven states visible before the ledger.

### Don't:

- Don't replace a blocked-state explanation with a health-colored badge alone.
- Don't imply recovery resumes the company queue or retries assignments.
- Don't treat the narrow support review as whole-app design verification or production readiness.
- Don't turn readiness workstreams into isolated cards that separate actions from their owner, evidence and current state.

Not canonized: the low-contrast support foreground superseded by the historical light-theme fix is not a reusable palette variant. The incumbent tiny, tracked brand sublabel is not promoted into an eyebrow or kicker pattern for future surfaces.
