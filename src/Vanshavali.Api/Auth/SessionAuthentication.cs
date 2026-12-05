using System.Globalization;
using System.Net.Http.Headers;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.Options;
using Vanshavali.Infrastructure.Persistence;
using static Vanshavali.Infrastructure.Persistence.StoredProcedureDatabase;

namespace Vanshavali.Api.Auth;

public sealed class SessionAuthentication(
    IOptionsMonitor<AuthenticationSchemeOptions> options,
    ILoggerFactory logger,
    UrlEncoder encoder,
    StoredProcedureDatabase database)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    public const string SchemeName = "VanshavaliSession";

    public static string CreateToken() => Convert.ToHexString(RandomNumberGenerator.GetBytes(32));

    public static string HashToken(string token) =>
        Convert.ToHexString(SHA256.HashData(Encoding.ASCII.GetBytes(token)));

    public static string? ReadToken(HttpRequest request)
    {
        if (!AuthenticationHeaderValue.TryParse(request.Headers.Authorization, out var header) ||
            !header.Scheme.Equals("Bearer", StringComparison.OrdinalIgnoreCase) ||
            header.Parameter is not { Length: 64 } token || !token.All(Uri.IsHexDigit))
            return null;

        return token;
    }

    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        var token = ReadToken(Request);
        if (token is null)
            return AuthenticateResult.NoResult();

        var result = await database.AuthAsync("VALIDATE_SESSION", Context.RequestAborted,
            Text("@RefreshTokenHash", 255, HashToken(token)));
        if (result is not { ValueKind: JsonValueKind.Object } session || Failed(result))
            return AuthenticateResult.Fail("Invalid or expired session.");

        var identity = session.Deserialize<ActiveSession>();
        if (identity is null || identity.UserId <= 0 || identity.SessionId == Guid.Empty ||
            string.IsNullOrWhiteSpace(identity.Username) || identity.Role is not ("Admin" or "Editor" or "Viewer"))
            return AuthenticateResult.Fail("Invalid or expired session.");

        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, identity.UserId.ToString(CultureInfo.InvariantCulture)),
            new(ClaimTypes.Name, identity.Username),
            new(ClaimTypes.Role, identity.Role),
            new("session_id", identity.SessionId.ToString()),
            new("expires_at", DateTime.SpecifyKind(identity.ExpiresAtUtc, DateTimeKind.Utc).ToString("O", CultureInfo.InvariantCulture)),
        };
        if (identity.LinkedMemberId is { } linkedMemberId)
            claims.Add(new("linked_member_id", linkedMemberId.ToString(CultureInfo.InvariantCulture)));

        var principal = new ClaimsPrincipal(new ClaimsIdentity(claims, SchemeName));
        return AuthenticateResult.Success(new AuthenticationTicket(principal, SchemeName));
    }

    private sealed record ActiveSession(
        Guid SessionId, int UserId, string Username, string Role, int? LinkedMemberId, DateTime ExpiresAtUtc);
}
