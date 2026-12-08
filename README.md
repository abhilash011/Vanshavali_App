# Vanshavali

Vanshavali is a private-by-default family heritage platform for building family trees, preserving memories, connecting communities, and—only for verified adults who opt in—safe matchmaking.

This repository is an intentional modular monorepo. The web experience uses React and TypeScript, the mobile app uses Expo / React Native, and the backend uses ASP.NET Core Web API with SQL Server.

**Live Production URL:** [Vanshavali · Every branch has a story](https://vanshavali.runasp.net/) (serves Web UI, REST API, Android &amp; iOS OTA updates, and mobile app downloads).

## Product principles

- Living people and contact details are private by default.
- Family-tree suggestions and verification are human-reviewed; they never silently merge people.
- Verification expresses evidence confidence, not a public popularity or social score.
- Match is a separate, opt-in, adults-only feature.
- No personal data, production credentials, or copyrighted media belongs in this repository.

## Repository map

```text
Vanshavali/
├── apps/
│   ├── web/                         # React web application
│   └── mobile/                      # Expo / React Native app (Android & iOS) with server OTA updates
├── src/
│   ├── Vanshavali.Api/              # ASP.NET Core API host
│   ├── Vanshavali.Application/      # Use cases, DTOs, validation, interfaces
│   ├── Vanshavali.Domain/           # Business rules and domain models
│   ├── Vanshavali.Infrastructure/   # EF Core, SQL Server, external adapters
│   └── Vanshavali.Contracts/        # Versioned API contracts/events
├── tests/
│   ├── Vanshavali.UnitTests/
│   ├── Vanshavali.IntegrationTests/
│   └── web-e2e/
├── docs/                            # Architecture, product and delivery decisions
├── infra/                           # Infrastructure-as-code and deployment notes
├── .github/                         # CI workflows and issue/PR templates
└── outputs/                         # Design deliverables; not application source
```

## Chosen stack

| Layer | Choice |
| --- | --- |
| Web | React + TypeScript + Vite, React Router, TanStack Query, Tailwind CSS or CSS variables, Storybook |
| API | ASP.NET Core Web API, OpenAPI, FluentValidation, policy-based authorization |
| Data | SQL Server, EF Core Code First migrations, Redis cache/rate-limits, object storage for media |
| Identity | ASP.NET Core Identity or a managed OpenID Connect provider; passkeys/MFA for privileged roles |
| Quality | xUnit, Testcontainers for integration tests, Playwright for web end-to-end tests |
| Delivery | Docker, GitHub Actions, IaC (Bicep or Terraform), OpenTelemetry |

## Local setup target

Prerequisites: Node.js LTS, .NET 8 SDK or later, Docker Desktop, and Git. Start with [docs/getting-started.md](docs/getting-started.md). Never commit `.env` files or real family information.

## Delivery plan

The implementation order, phase gates, scope, and acceptance criteria are in [docs/implementation-plan.md](docs/implementation-plan.md). Read [docs/architecture.md](docs/architecture.md) before creating modules or migrations.

## Contribution

Read [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md), and relevant architecture decision records before opening a pull request. Changes affecting identity, privacy, family visibility, verification, Match, payments, or moderation require security/privacy review.

## License

Choose a license with the project owner before publishing. Until then, all rights are reserved and no implied open-source licence is granted.
