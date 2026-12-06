# Encrypted Gmail settings

These endpoints manage the sender name, email address, and App Password for the Gmail sender. SQL Server stores all three in a single AES-256-GCM encrypted payload. The API host holds the encryption key separately. Store this key in your production secret manager.

## Database and key

- Run [create-gmail-settings.sql](../database/create-gmail-settings.sql) in the database configured as `VanshavaliDatabase`. The script can be rerun. It adds `dbo.GmailSettings` and works independently of EF migrations.
- For a new local development environment, use Manage User Secrets in the Vanshavali.Api project. Store a Base64-encoded cryptographically random 32-byte value as `GmailSettings:EncryptionKey`. For deployment, provide the same setting with the `GmailSettings__EncryptionKey` environment variable or a configuration provider backed by a secret manager. All API instances connecting to the same database need the same key.
- Keep a secure backup of the key. If the key is lost or replaced, an Admin must save a fresh Gmail configuration. Replacing the Gmail App Password uses the current encryption key.

To initialize a fresh local development environment from the repository root without printing the generated key, run the following PowerShell command once.

~~~powershell
@{ 'GmailSettings:EncryptionKey' = [Convert]::ToBase64String(
    [System.Security.Cryptography.RandomNumberGenerator]::GetBytes(32)
) } | ConvertTo-Json -Compress | dotnet user-secrets set --project .\src\Vanshavali.Api
~~~

## Admin API

Use HTTPS and a valid Admin bearer token from `POST /api/v1/auth/login`. For local testing, use the HTTPS launch profile. If there is no local development certificate, the .NET SDK can provision one with `dotnet dev-certs https`.

| Method | Route | Result |
| --- | --- | --- |
| GET | `/api/v1/admin/email-settings/gmail` | Configuration status, sender name, email, and last update time |
| PUT | `/api/v1/admin/email-settings/gmail` | Create or replace the entire configuration |
| DELETE | `/api/v1/admin/email-settings/gmail` | Clear the stored configuration and return 204 |

PUT accepts `senderEmail`, `senderName`, and `appPassword`. Enter the sender mailbox and a current 16-character Google App Password. The API accepts the spaces Google displays between groups. GET and PUT responses omit the password and the ciphertext. GET returns `configured=false` before a setting has been saved or after it is removed. A successful PUT confirms the settings were encrypted and stored.

Use `smtp.gmail.com` with port 587 and STARTTLS when adding the Gmail sender to the API.
