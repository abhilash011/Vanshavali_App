# Phase-by-phase implementation plan

This file is the working delivery plan. A phase does not start until its entry criteria are met, and does not close until the exit criteria are demonstrated in staging.

## Phase 0 — Product and engineering foundation

**Goal:** Make the product safe to build.

**Scope:** Confirm brand/legal ownership, create product backlog, define data classification/retention, threat model, design tokens, repository governance, CI skeleton, local developer setup.

**Exit criteria:**

- Named product, privacy, trust-and-safety, and engineering owners.
- Privacy defaults and sensitive-data decisions recorded.
- Repository protection, secret scanning, pull-request template, and CI checks enabled.
- UI component inventory approved from the supplied UX direction.

## Phase 1 — Identity and private family spaces

**Goal:** A person can securely create or join one family space.

**Scope:** React app shell, ASP.NET Core solution, email/mobile sign-in, roles, MFA for admins, FamilySpace creation, invitation acceptance, audit events, basic profile and field visibility.

**Exit criteria:**

- A user creates a family space and invites a relative.
- A non-member cannot read the space or living-person profile.
- Sign-in, invitation, visibility, and audit integration tests pass.

## Phase 2 — Family tree and member details

**Goal:** Families can build a trusted, usable tree.

**Scope:** Person and relationship graph, add parent/partner/child flows, source notes, tree canvas plus accessible list, member profile, duplicate/relationship suggestions marked as review-only.

**Exit criteria:**

- Contributors can add a relationship with a source and correct it later.
- The tree is usable on desktop and mobile.
- Suggested relationships never auto-merge people.

## Phase 3 — Stories, media, events and community

**Goal:** Families can share safely.

**Scope:** Stories, photo/document upload, event RSVPs, group/feed, comments/reactions, audience controls, block/report, moderation queue, admin activity log.

**Exit criteria:**

- Audience rules work for every read and write.
- Uploads are scanned and private media uses restricted access URLs.
- Report/block flow creates a reviewable case with audit history.

## Phase 4 — Verification and quality controls

**Goal:** Improve data quality without social scoring.

**Scope:** Evidence sources, confidence, member correction workflow, optional reviewer role, data-quality task list, disclosures explaining that confidence is not public reputation.

**Exit criteria:**

- A reviewer can confirm, correct, or defer a claim with a source.
- Confidence is private and cannot be used for feed/match ranking.
- Review history is auditable and reversible.

## Phase 5 — Revenue foundations

**Goal:** Support sustainable operation without exploiting personal data.

**Scope:** Plans/entitlements, billing provider integration, invoice/audit records, approved local listings, “Sponsored” labels, advertiser review console.

**Exit criteria:**

- Entitlements are enforced server-side.
- Sponsored listings are clearly labeled and reportable.
- Ads cannot target sensitive family, verification, or Match data.

## Phase 6 — Match private beta

**Goal:** Test a safety-first adult matchmaking feature with a small, controlled cohort.

**Entry gate:** Legal/privacy review, adult verification approach, moderation staffing, incident playbook, support SOP, app-store policy review, and threat-model approval.

**Scope:** Adult opt-in, preferences/visibility, discovery, pass/connect, mutual match, in-app chat, report/block, fraud/abuse signals, human review queue.

**Exit criteria:**

- Minors and unverified accounts cannot enter Match.
- Chat requires mutual connection; phone/address are not exposed by default.
- Abuse simulations and moderator response SLAs meet agreed targets.

## Phase 7 — Scale and public launch

**Goal:** Expand only after reliability and trust signals are proven.

**Scope:** Localization, performance/load testing, observability dashboards, backup/restore drills, accessibility audit, app store releases, controlled cohort rollout.

**Exit criteria:**

- Core flows meet stated latency/error/availability targets.
- Restore and incident-response drills are successful.
- Accessibility, privacy, and security findings have owners and closure plans.

## Per-phase delivery checklist

- Product acceptance criteria and analytics events defined.
- Privacy/security review completed for changed data flows.
- Unit, integration, and end-to-end tests added.
- Accessibility check completed for UI changes.
- Documentation and API contract updated.
- Feature flag and rollback path defined when release risk is material.
