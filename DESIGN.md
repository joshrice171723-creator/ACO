---
name: Astra Company OS
description: Pine operating console with pale work surfaces and named actions.
colors:
  pine: "#173f35"
  lime: "#d9ec9f"
  paper: "#fff"
  workspace: "#f7f8f4"
  ink: "#263b36"
  muted: "#65756d"
  line: "#dfe5dc"
  support-paper: "#f4eddd"
  support-ink: "#43564b"
typography:
  headline:
    fontFamily: "Manrope, Segoe UI, sans-serif"
    fontSize: "32px"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-.035em"
  title:
    fontFamily: "Manrope, Segoe UI, sans-serif"
    fontSize: "19px"
    fontWeight: 700
    letterSpacing: "-.025em"
  body:
    fontFamily: "Manrope, Segoe UI, sans-serif"
    fontSize: "14px"
    lineHeight: 1.7
  support-body:
    fontFamily: "Manrope, Segoe UI, sans-serif"
    fontSize: "13px"
    lineHeight: 1.7
  label:
    fontFamily: "Manrope, Segoe UI, sans-serif"
    fontSize: "12px"
    fontWeight: 700
rounded:
  badge: "5px"
  field: "6px"
  control: "7px"
  card: "12px"
spacing:
  inline: "12px"
  compact: "18px"
  section: "24px"
components:
  button-primary:
    backgroundColor: "{colors.pine}"
    textColor: "{colors.paper}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "10px 15px"
  button-secondary:
    backgroundColor: "{colors.paper}"
    textColor: "#29473c"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "10px 15px"
  button-text:
    textColor: "{colors.pine}"
    typography: "{typography.label}"
    padding: "5px 0"
  support-notice:
    backgroundColor: "{colors.support-paper}"
    textColor: "{colors.support-ink}"
    typography: "{typography.support-body}"
    rounded: "{rounded.field}"
    padding: "14px 18px"
---

# Astra interface

## Overview

**Creative North Star: "The operating console"**

The working app uses an operating-console layout: persistent pine navigation, a light work surface, restrained citrus emphasis, and compact named work queues. It is designed for a founder and staff using the app throughout a normal office day.

The support extension inherits this established console language. It adds evidence-led diagnosis and named local recovery actions; the surface contract remains in `.impeccable/surfaces/src-supportworkspace-jsx.md`.

**Key Characteristics:**

- Persistent pine navigation and a pale work surface.
- Compact named actions and line-separated work records.
- Explicit status, reasons and evidence beside recovery controls.

Initial-build history (the following original note applies to the initial build, not the later support extension):

Design workflow note: the Impeccable concept helper failed with a Windows native runtime assertion. The build continued with frontend-design and an in-thread visual inspection; no independent Impeccable reviewer verdict is claimed.

Support extension review, 2026-09-12: the fresh delegated reviewer reported only the scored notice/explanation contrast issue. The landed support-ink/support-paper pairing was reported at 6.74:1; final disposition is ship for that scored contrast fix only, with no visible regressions reported. The build passed per the supplied handoff. This documentation pass inspected source, not the running app; it does not claim whole-app design verification, accessibility certification or production readiness.

## Colors

Pine anchors navigation and primary actions; restrained citrus identifies selection. Pale neutrals keep dense operational content legible.

### Primary

- **Pine:** navigation, primary buttons, text actions and native checkbox accent.
- **Lime:** selected navigation and the incumbent citrus emphasis.

### Neutral

- **Paper / Workspace:** white record surfaces against the pale application canvas.
- **Ink / Muted:** main text and subordinate descriptions.
- **Line:** quiet record and section boundaries.
- **Support Paper / Support Ink:** the shared warm explanation and notice treatment; these descriptive tokens record existing CSS literals.

**The Readable Notice Rule.** Pair support-paper with support-ink for notices and pause-explanation paragraphs, including the muted reason. Preserve this pairing when reusing the support treatment.

## Typography

Manrope is self-hosted through the bundled font package. Body copy uses a compact sans-serif scale; monospace appears only in Markdown/code editing and technical identifiers. Lucide provides the consistent icon set.

The frontmatter records the shared headline, title, body and label roles. Support retains that compact ramp: its introduction uses a local 26px heading, state values use 20px at weight 600 (16px on narrow screens), and incident and notice prose use support-body. Captions remain 11px. These local hierarchy adjustments do not establish a new global display scale.

## Layout

The overview leads with a next action, actual record counts, work in motion and the human approval queue. Empty states explain the next step without fabricated business data. Subordinate work areas use tables, lists and focused side panels. The memory view pairs a searchable file index with the real Markdown document.

Desktop navigation collapses behind a menu on narrow screens. Forms become one column; tables scroll horizontally inside their containers. Focus rings, reduced-motion support, live status messages and labeled fields are included. Desktop and phone visual inspection is local evidence, not an accessibility certification.

The shared shell caps its main content at 1610px. Support presents three state columns between horizontal rules, using 24px gaps and vertical padding. Actions wrap with 12px gaps; incident records form a vertical list. Pause explanations limit prose to 70ch and incident prose to 75ch.

At 650px and below, support introduction and health columns stack; each state becomes a label/value row, action buttons fill the width, and incident padding contracts to 18px 12px. This support breakpoint is distinct from the incumbent navigation and form transition at 700px.

## Elevation & Depth

Support is flat: boundaries, spacing and warm surface changes carry hierarchy. The incumbent stylesheet reserves soft shadows for the toast, drawer and mobile navigation overlay; those existing effects are not new support treatments. Button background feedback lasts .15s; the shared reduced-motion rule removes transitions and animations.

**The Flat Support Rule.** Separate support states and incidents with lines and spacing; use warm tonal panels for explanations and notices. Support introduces no elevation effect.

## Shapes

Retain compact, gently rounded controls: field and notice corners use field, buttons and navigation use control, and badges use badge. Existing cards retain card corners. The pause explanation uses a local 8px radius; incident records remain line-separated rather than gaining individual card silhouettes.

## Components

### Buttons

Named text carries the action; line icons supplement it. Primary and secondary buttons share compact label typography, a 39px minimum height and the same padding. Primary hover deepens to the existing green; secondary hover adds a pale tint. Text actions underline on hover. Disabled controls retain the incumbent half-opacity treatment and unavailable cursor. Shared focus-visible outlines are 3px with a 3px offset.

### Notices and pause explanations

Use the recorded support color pair for transient feedback, recovery history, agent-pause notices and pause-explanation paragraphs. Transient feedback uses a status role; errors retain the separate alert role and incumbent error treatment. Keep the pause reason readable on the warm surface.

### Native inputs

The support opt-in uses an 18px native checkbox with the pine accent, a directly associated label and subordinate explanatory text. Preserve its busy-state disablement and founder-only rendering as implemented. Shared text fields retain their labeled, white, lightly bordered form treatment.

### Navigation and records

AI usage separates Astra run activity from account-wide subscription allowance. Missing measurements use an em dash, not zero. A timestamp and explicit stale/unavailable state accompany provider allowance; no API dollar estimates are shown.

Sales navigation contains durable work areas only: Accounts, Find clinics, and AI help. Capability-specific review screens, including clinic-targeting approval, are opened from the workflow that needs them instead of becoming permanent tabs. Employees request exceptions and new capabilities through their AI-help path; structured founder approvals remain contextual review surfaces.

AI cards open individual workspaces. Use a named profile button for keyboard access and explicit text for pausing new runs. Company queue state must override misleading idle/ready labels. Model selectors live on both cards and profiles. Separate assignments, saved outputs, explicit plans, and configured permissions; never dress missing telemetry up as live activity.

Support health uses a definition list with textual engine, company-queue and guard states. Failure history uses white, line-separated records with a named assignment link, a neutral status badge, dated metadata, guidance and explicit actions. An empty history describes the absence of recorded incidents.

### Recovery controls

Keep local checks and engine recovery distinct from model-driven investigation, queue resume and assignment retry. Render controls according to the supplied role and state; explain a paused queue near the actions. These are observed UI behaviors, not independent verification of backend safeguards.

## Do's and Don'ts

Keep the workspace chrome minimal: no simulated company switcher, redundant breadcrumb, persistent subscription label, marketing footer or decorative arrow affordances. Page titles and named actions provide orientation. Technical connection details stay in an expandable section. Retain actionable errors and approval/access controls.

### Do:

- Do retain named engine, queue and guard states with an explicit last-checked time.
- Do keep pause explanations, disabled controls and role-dependent actions aligned with the actual reported state.
- Do preserve visible keyboard focus, labeled native inputs and reduced-motion behavior.

### Don't:

- Don't replace a blocked-state explanation with a health-colored badge alone.
- Don't imply recovery resumes the company queue or retries assignments.
- Don't treat the narrow support review as whole-app design verification or production readiness.

Not canonized: the superseded low-contrast support foreground is a corrected defect, not a reusable palette variant. The incumbent tiny, tracked brand sublabel is not promoted into an eyebrow or kicker pattern for future surfaces.
