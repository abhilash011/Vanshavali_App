using System.Globalization;
using System.Net;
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
    StoredProcedureDatabase database,
    IHostEnvironment environment,
    IConfiguration configuration)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    public const string SchemeName = "VanshavaliSession";
    public const string WebCookieName = "__Host-VanshavaliSession";
    public const string HttpWebCookieName = "VanshavaliSession";
    public const string WebRequestHeader = "X-Vanshavali-Web";

    public static string CreateToken() => Convert.ToHexString(RandomNumberGenerator.GetBytes(32));

    public static string HashToken(string token) =>
        Convert.ToHexString(SHA256.HashData(Encoding.ASCII.GetBytes(token)));

    public static bool HasWebRequestHeader(HttpRequest request) =>
        request.Headers.TryGetValue(WebRequestHeader, out var values) &&
        values.Count == 1 && string.Equals(values[0], "1", StringComparison.Ordinal);

    public static bool AllowsWebSession(HttpRequest request, IHostEnvironment environment, IConfiguration configuration)
    {
        if (request.IsHttps)
            return true;

        if (configuration.GetValue("Authentication:AllowInsecureHttpSession", false))
            return true;

        if (!environment.IsDevelopment() || request.HttpContext.Connection.RemoteIpAddress is not { } remoteAddress)
            return false;

        return IPAddress.IsLoopback(remoteAddress.IsIPv4MappedToIPv6 ? remoteAddress.MapToIPv4() : remoteAddress);
    }

    public static string GetCookieName(HttpRequest request) =>
        request.IsHttps ? WebCookieName : HttpWebCookieName;

    public static CookieOptions WebCookieOptions(HttpRequest request, TimeSpan? maxAge = null) => new()
    {
        HttpOnly = true,
        Secure = request.IsHttps,
        SameSite = request.IsHttps ? SameSiteMode.Strict : SameSiteMode.Lax,
        Path = "/",
        MaxAge = maxAge
    };

    public static (string? Token, bool UsesCookie) ReadCredentials(
        HttpRequest request, IHostEnvironment environment, IConfiguration configuration)
    {
        // An explicit Authorization header always takes precedence, even when it is invalid.
        if (request.Headers.ContainsKey("Authorization"))
            return (ReadBearerToken(request), false);

        if (!AllowsWebSession(request, environment, configuration) ||
            (!HttpMethods.IsGet(request.Method) && !HttpMethods.IsHead(request.Method) &&
             !HttpMethods.IsOptions(request.Method) && !HasWebRequestHeader(request)))
            return (null, false);

        var cookieName = GetCookieName(request);
        if (request.Cookies.TryGetValue(cookieName, out var cookie) && IsValidToken(cookie))
            return (cookie, true);

        // Local dev Vite proxy terminates TLS at browser but hits localhost over HTTPS/HTTP; fallback safely.
        if (!request.IsHttps && request.Cookies.TryGetValue(WebCookieName, out var hostCookie) && IsValidToken(hostCookie))
            return (hostCookie, true);

        return (null, false);
    }

    private static string? ReadBearerToken(HttpRequest request)
    {
        if (!AuthenticationHeaderValue.TryParse(request.Headers.Authorization, out var header) ||
            !header.Scheme.Equals("Bearer", StringComparison.OrdinalIgnoreCase) ||
            !IsValidToken(header.Parameter))
            return null;

        return header.Parameter;
    }

    private static bool IsValidToken(string? token) => token is { Length: 64 } && token.All(Uri.IsHexDigit);

    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        var (token, _) = ReadCredentials(Request, environment, configuration);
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
