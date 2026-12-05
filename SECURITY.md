# Security policy

## Reporting a vulnerability

Do not open a public issue for a security vulnerability or privacy incident. Until a dedicated security contact is created, contact the repository owner privately and include a minimal reproduction, affected area, and severity assessment. Do not include real personal data.

## Secure engineering baseline

- Enforce authorization in the API; the UI is never the security boundary.
- Default all living-person information to private.
- Store media outside SQL Server and serve it through short-lived, policy-checked URLs.
- Use managed secrets; do not place secrets in source, issues, pull requests, or logs.
- Enable dependency scanning, secret scanning, SAST, rate limiting, audit trails, encryption in transit/at rest, and routine restore tests.
- Keep moderation and legal evidence access restricted, audited, and subject to retention rules.
