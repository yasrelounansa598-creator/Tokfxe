---
name: tokfxe-review-guardrails
description: Repository-specific safety and review requirements for Tok Fxe pull requests
triggers:
  - /codereview
---

# Tok Fxe review guardrails

Review only. Do not edit files, push commits, merge pull requests, deploy, run production migrations, or access production credentials as part of this review workflow.

## Required review areas

- Authentication, authorization, ownership checks, guest roles, and server-side trust boundaries.
- Rate limiting, input validation, abuse prevention, and secret handling.
- PostgreSQL transaction integrity, migration idempotency, foreign keys, indexes, and rollback safety.
- Firebase/Firestore rules and client/server trust boundaries.
- LiveKit participant permissions, reconnect behavior, poll hydration, viewer voting, guest removal, and moderation.
- Android/mobile camera and microphone permission behavior.
- Regression risks across frontend, backend, and Android builds.

## Tok Fxe constraints

- The self-hosted server and production database are not test environments. Never deploy or apply migrations to them.
- Use disposable test databases and isolated CI environments for database validation.
- Vercel is not the production deployment target.
- Music search, playback, and LiveKit music publishing were explicitly deferred until the application is complete. Flag any reintroduction into the active release scope for explicit owner review.
- Do not weaken existing CI, CodeQL, branch protection, or guarded auto-merge conditions to make a pull request pass.
- Do not recommend merging while required checks are pending, missing, or failing.

## Review output

Report only actionable findings, ordered by severity, with exact file/line references and concrete remediation. Distinguish confirmed defects from unverified device-level or production-only behavior. If no blocking issue is found, state what was and was not validated; never claim physical-device testing was completed by CI.
