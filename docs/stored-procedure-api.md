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

## React browser sign-in

Run the API with the HTTPS launch profile from the repo root.

~~~powershell
dotnet run --project .\src\Vanshavali.Api --launch-profile https
~~~

Run the React app locally and open its sign-in page.

~~~powershell
npm --prefix .\apps\web run dev
~~~

The browser sends `usernameOrEmail`, password, and `rememberMe` to `POST /api/v1/auth/web/login`. The server returns the user ID, username, and role and sets an HttpOnly session cookie. The Profile page restores the session through `GET /api/v1/auth/session`. `POST /api/v1/auth/logout` revokes the session and clears the cookie.

Web sign-in and cookie-authenticated write requests include the `X-Vanshavali-Web` header with value 1. For a hosted deployment, route `/api/*` under the same HTTPS origin as the frontend to the deployed API.

## Profile, password and admin account creation

Apply [create-user-profiles.sql](../database/create-user-profiles.sql) once to the existing database. The script can be rerun and leaves existing accounts intact.

~~~powershell
sqlcmd -S localhost -d Vanshavali_DB -E -C -b -i .\database\create-user-profiles.sql
~~~

| Method and route | Behavior |
| --- | --- |
| `GET /api/v1/profile` | Read the signed-in account’s member ID, sign-in details, and profile fields |
| `PUT /api/v1/profile` | Save `fullName`, `nickname`, `city`, and `bio` for the signed-in account |
| `PUT /api/v1/profile/password` | Verify `currentPassword` and save `newPassword` for the signed-in account. Send matching `confirmPassword`. Success returns `200` and keeps the signed-in session active. |
| `GET /api/v1/profile/photo` | Read the signed-in account’s photo |
| `PUT /api/v1/profile/photo` | Upload a JPEG, PNG, or WebP as multipart field `photo`, up to 2 MiB |
| `DELETE /api/v1/profile/photo` | Remove the signed-in account’s photo |
| `POST /api/v1/admin/members` | Create a member account using `username`, `email`, `fullName`, `password`, and `role`. Requires Admin. Valid roles are `Viewer` (Member in the web app) and `Admin`. |

The Profile page is at `/profile`. The member card displays `VAN-` followed by the app account ID. The Family Tree Explorer uses `FT-` followed by the tree member record ID.

## Family trees and members

All routes below require a bearer or web session. Both Admins and Members can create a private tree, with the signed-in account as owner. Tree owners and users linked to an active member of a tree can see that tree. Admins can browse any tree. The list includes `canEdit` for full editing and `canContribute` for existing owner or linked member permissions. For an admin browsing a tree they neither own nor belong to, both are false. Invitation codes, saved locations and attachments require owner or linked account access. Permanent removal requires both tree ownership and the Admin role.

| Method and route | Stored procedure action |
| --- | --- |
| `GET /api/v1/family-trees` | Scoped read of `FamilyTrees` to discover tree IDs |
| `GET /api/v1/family-trees/{treeId}` | `usp_TreeSpace_CRUD`: `GET_TREE_BY_ID_JSON` |
| `POST /api/v1/family-trees` | `usp_TreeSpace_CRUD`: `CREATE_TREE_JSON` |
| `PUT /api/v1/family-trees/{treeId}` | `usp_TreeSpace_CRUD`: `UPDATE_TREE_JSON` |
| `PUT /api/v1/family-trees/{treeId}/default-root/{memberId}` | `usp_TreeSpace_CRUD`: `SET_DEFAULT_ROOT` |
| `DELETE /api/v1/family-trees/{treeId}` | `usp_TreeSpace_CRUD`: `DELETE_TREE` (`?force=true` for non-empty Admin trees) |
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
