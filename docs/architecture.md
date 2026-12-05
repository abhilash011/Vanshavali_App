# Architecture

## Decision summary

Vanshavali begins as a modular monolith. The API deploys as one ASP.NET Core application, but code is separated by domain boundaries and communicates through application interfaces and domain/integration events. This makes privacy rules consistent while allowing future extraction of high-volume domains such as media, notifications, search, or Match.

## Domain modules

| Module | Responsibility | Sensitive rule |
| --- | --- | --- |
| Identity & Access | Accounts, roles, invitations, MFA, session policy | Privileged roles require MFA and audit events. |
| Family Graph | Family spaces, persons, typed relationships, sources | No relationship becomes fact without an authorised contributor/review path. |
| Profiles & Consent | Field visibility, consent, export, deletion | Living-person fields are private by default. |
| Stories & Media | Posts, photos, documents, events | Media access is policy checked; uploads are scanned and EXIF is removed. |
| Community | Groups, feed, notices, comments, reports | Audience must be checked before read and write. |
| Verification | Source claims and confidence | Confidence is not a public reputation score. |
| Match | Adult opt-in profiles, mutual connections, chat | No direct contact or precise location before mutual consent. |
| Trust & Safety | Reports, blocks, moderation cases, appeals | Actions, evidence access, and retention are auditable. |
| Billing & Ads | Entitlements, approved listings, invoices | No sensitive-personal-data targeting. |

## Data approach

- SQL Server is the source of truth for transactional data.
- EF Core migrations live in `Infrastructure`; migrations are applied by CI/CD, not application startup in production.
- The relationship model uses edge records: `FromPersonId`, `ToPersonId`, `RelationshipType`, `Source`, `Confidence`, `Visibility`, and dates. It supports biological, adoptive, guardian, partner, and unknown/contested links.
- Use a transactional outbox for integration events. Consumers must be idempotent.
- Put media in object storage. The database stores metadata only.
- Redis handles short-lived caching, distributed rate limits, and potentially background-job coordination.

## API conventions

- Route versioning: `/api/v1/...`.
- Use RFC 7807 problem details for failures.
- Authorize every data read/write using policy-based checks scoped to family space and audience.
- Separate request DTOs from domain entities.
- Generate an OpenAPI spec and use it to create a typed client for React.

## Frontend conventions

- Organise React by feature: `features/family-tree`, `features/community`, `features/verify`, `features/match`.
- Keep server state in TanStack Query and local UI state in component/feature state.
- Use design tokens for color, spacing, typography, elevation, radius, and responsive breakpoints.
- The tree has both graphical canvas and accessible list views.

## Security boundaries

The browser is an untrusted client. All permissions are re-evaluated by the API. Add rate limits to sign-in, invitations, public discovery, uploads, and Match actions. Log security-relevant actions without logging private content.
