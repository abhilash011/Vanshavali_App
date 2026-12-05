# ADR 0001: Start with a modular monolith

**Status:** Accepted

## Context

Vanshavali needs strong, consistent privacy enforcement across family data, community content, verification, and future matchmaking. The team needs to deliver quickly without distributed transaction and operational overhead.

## Decision

Deploy one ASP.NET Core API initially, with separate Domain, Application, Infrastructure, Contracts, and API projects plus feature modules. Use the transactional outbox for asynchronous integrations.

## Consequences

The initial system is simpler to test and deploy. Modules must keep clear boundaries so that media, notifications, search, or Match can be extracted later only when scaling or isolation requires it.
