# Stored procedure API

The API connects to the existing SQL Server database through `ConnectionStrings:VanshavaliDatabase`. The stored procedures handle data and transactions. Starting the API requires an existing database with `dbo.usp_Auth_CRUD` and `dbo.usp_FamilyMember_CRUD`. It does not apply EF migrations or run either SQL script.

## Authentication

| Method and route | Stored procedure action |
| --- | --- |
| `POST /api/v1/auth/register` | `REGISTER` |
| `POST /api/v1/auth/login` | `GET_FOR_LOGIN`, then `LOGIN_SUCCESS` or `LOGIN_FAILURE` |
| `GET /api/v1/auth/session` | `VALIDATE_SESSION`, as for protected requests |
| `POST /api/v1/auth/logout` | `REVOKE_SESSION` |
| `PATCH /api/v1/auth/users/{userId}/role` | `UPDATE_ROLE`, Admin only |

Registration accepts `username`, `email`, `fullName`, and `password` (at least 12 characters). Registration always assigns Viewer. Log in with `usernameOrEmail` and `password`. Use the returned `accessToken` in the `Authorization: Bearer <accessToken>` header, or enter it in Swagger’s **Authorize** dialog. The seven-day session token is revocable. The database stores its SHA-256 digest. New passwords use ASP.NET Core Identity’s salted hash. Accounts with placeholder or unsupported password hashes require a controlled password reset before API sign-in.

## Family trees and members

All routes below require a bearer session. The tree owner and users linked to an active member of that tree can see it. Editing requires the tree owner or a linked Editor or Admin. Permanent removal requires both tree ownership and the Admin role.

| Method and route | Stored procedure action |
| --- | --- |
| `GET /api/v1/family-trees` | Scoped read of `FamilyTrees` to discover tree IDs |
| `GET /api/v1/family-trees/{treeId}/members` | `GET_ALL_JSON` |
| `GET /api/v1/family-trees/{treeId}/members/{memberId}` | `GET_BY_ID_JSON` |
| `GET /api/v1/family-trees/{treeId}/members/search?q=Rao` | `SEARCH_JSON` |
| `GET /api/v1/family-trees/{treeId}/members/memorials` | `GET_MEMORIALS_JSON` |
| `POST /api/v1/family-trees/{treeId}/members` | `CREATE_JSON` |
| `PUT /api/v1/family-trees/{treeId}/members/{memberId}` | `UPDATE_JSON` |
| `DELETE /api/v1/family-trees/{treeId}/members/{memberId}` | `DELETE`, soft by default, permanent with `?permanent=true` |
| `POST /api/v1/family-trees/{treeId}/members/{memberId}/restore` | `RESTORE` |
| `POST /api/v1/family-trees/{treeId}/members/import` | `IMPORT_JSON` |

Member payloads use `name`, `gender` (`male`, `female`, or `other`), `status` (`Living` or `Deceased`), optional ISO date strings `dob`/`dod`, and optional `fid`, `mid`, and `pids` (parent IDs and array of partner IDs). Other optional fields appear in Swagger. IDs in procedure responses are strings.

`PUT` replaces the member fields. Omit `pids` to preserve partners or send `[]` to remove the links. The procedure removes partnerships on soft delete, so restoring the record does not restore those links. Import accepts up to 1,000 member objects, remaps their supplied source IDs and inserts new records on each successful call. Relationships in an import must reference IDs inside that import.
