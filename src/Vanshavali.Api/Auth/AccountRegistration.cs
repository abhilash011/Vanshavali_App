using System.Text.Json;
using Microsoft.AspNetCore.Identity;
using Vanshavali.Infrastructure.Persistence;
using static Vanshavali.Infrastructure.Persistence.StoredProcedureDatabase;

namespace Vanshavali.Api.Auth;

public sealed class AccountRegistration(StoredProcedureDatabase database, IPasswordHasher<string> passwords)
{
    public Task<JsonElement?> RegisterAsync(
        string username, string email, string fullName, string password, string role,
        CancellationToken cancellationToken) =>
        database.AuthAsync("REGISTER", cancellationToken,
            Text("@Username", 50, username),
            Text("@Email", 150, email),
            Text("@FullName", 150, fullName),
            Text("@PasswordHash", 255, passwords.HashPassword(username, password)),
            Text("@Role", 20, role));

    public static bool IsDuplicate(JsonElement? result) =>
        result is { } json && Failed(result) && ErrorCode(json) is 51001 or 2601 or 2627;
}
