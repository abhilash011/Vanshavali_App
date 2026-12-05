# Contributing to Vanshavali

This is a privacy-sensitive project: family information, relationship data, verification, community content, and matching features need more care than a typical social app.

## Before you start

1. Read [README.md](README.md), [docs/architecture.md](docs/architecture.md), and [docs/implementation-plan.md](docs/implementation-plan.md).
2. Check open issues and use the issue template. Discuss a large change before coding it.
3. Never use real family member data, phone numbers, government IDs, secrets, API keys, or copyrighted images in fixtures, screenshots, tests, or pull requests.

## Branches and pull requests

- Branch names: `feature/short-description`, `fix/short-description`, or `docs/short-description`.
- Keep one concern per pull request.
- Explain privacy/security impact and test evidence in the PR template.
- Link an issue or ADR for changes affecting data model, API shape, permissions, or architecture.
- Protected areas need an additional security/privacy approval.

## Development standards

- TypeScript: strict mode; no untyped `any` in application code.
- C#: nullable reference types enabled; analyzers and formatting clean.
- API: versioned endpoints, validation at boundaries, authorization at the server, problem-details errors.
- EF Core: migrations are reviewed source; never edit an applied migration.
- Tests: add or update unit tests and integration/e2e coverage for changed behaviour.
- Accessibility: keyboard navigation and meaningful labels are required for new UI.

## Sensitive changes

Identity, privacy, tree relationships, verification, matching, chat, media, payments, advertising, and moderation changes require a named owner review.
