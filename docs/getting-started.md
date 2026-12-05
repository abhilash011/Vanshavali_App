# Getting started

## 1. Create the source projects

Run these commands from the repository root after the team agrees the first milestone scope:

```powershell
dotnet new sln --name Vanshavali
dotnet new webapi --name Vanshavali.Api --output src/Vanshavali.Api
dotnet new classlib --name Vanshavali.Domain --output src/Vanshavali.Domain
dotnet new classlib --name Vanshavali.Application --output src/Vanshavali.Application
dotnet new classlib --name Vanshavali.Infrastructure --output src/Vanshavali.Infrastructure
dotnet new classlib --name Vanshavali.Contracts --output src/Vanshavali.Contracts
dotnet sln add src/Vanshavali.Api src/Vanshavali.Domain src/Vanshavali.Application src/Vanshavali.Infrastructure src/Vanshavali.Contracts
npm create vite@latest apps/web -- --template react-ts
```

Add only these project references:

```text
Api → Application, Infrastructure, Contracts
Application → Domain, Contracts
Infrastructure → Application, Domain
Domain → no project dependencies
Contracts → no project dependencies
```

## 2. Run local dependencies

Create a Docker Compose file in `infra/local/` for SQL Server, Redis, and a local object-storage emulator. Keep credentials in `.env`, copied from `.env.example`; never commit the real `.env`.

## 3. Establish the first vertical slice

Implement `FamilySpace` creation end-to-end: React form → API validation → authorized application handler → EF Core migration → SQL Server → audit event → integration test. Do not start by building generic repositories or an entire entity model.

## 4. Required checks

Before committing, run formatting, unit tests, API integration tests, web lint/type checks, and Playwright smoke tests. The exact scripts should be added to the root task runner after projects exist.
