using System.ComponentModel.DataAnnotations;
using System.Globalization;
using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Vanshavali.Api.Auth;
using Vanshavali.Infrastructure.Persistence;
using static Vanshavali.Infrastructure.Persistence.StoredProcedureDatabase;

namespace Vanshavali.Api.Controllers;

[ApiController]
[Route("api/v1/auth")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class AuthController(StoredProcedureDatabase database, IPasswordHasher<string> passwords) : ControllerBase
{
    private const int SessionDays = 7;

    [HttpPost("register")]
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    public async Task<IActionResult> Register(RegisterRequest request, CancellationToken cancellationToken)
    {
        var username = request.Username.Trim();
        var result = await database.AuthAsync("REGISTER", cancellationToken,
            Text("@Username", 50, username),
            Text("@Email", 150, request.Email.Trim()),
            Text("@FullName", 150, request.FullName.Trim()),
            Text("@PasswordHash", 255, passwords.HashPassword(username, request.Password)),
            Text("@Role", 20, "Viewer"));

        if (result is { } json && Failed(result) && ErrorCode(json) is 51001 or 2601 or 2627)
            return Problem(statusCode: 409, title: "Username or email already exists.");
        return result is { } body && !Failed(result)
            ? StatusCode(201, body)
            : Problem(statusCode: 500, title: "Registration could not be completed.");
    }

    [HttpPost("login")]
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    public async Task<IActionResult> Login(LoginRequest request, CancellationToken cancellationToken)
    {
        var result = await database.AuthAsync("GET_FOR_LOGIN", cancellationToken,
            Text("@UsernameOrEmail", 150, request.UsernameOrEmail.Trim()));

        if (Failed(result))
            return Problem(statusCode: 500, title: "Sign-in is temporarily unavailable.");
        var account = result?.Deserialize<LoginAccount>();
        if (account is null || account.UserId <= 0 || !account.IsActive || account.IsLockedOut)
            return InvalidLogin();

        // Identity hashes carry their own salt. Legacy placeholder hashes cannot be verified.
        var verified = account.PasswordHash is { } hash && hash.StartsWith("AQAAAA", StringComparison.Ordinal) &&
            passwords.VerifyHashedPassword(account.Username, hash, request.Password) != PasswordVerificationResult.Failed;
        if (!verified)
        {
            await database.AuthAsync("LOGIN_FAILURE", cancellationToken, Number("@UserId", account.UserId));
            return InvalidLogin();
        }

        var token = SessionAuthentication.CreateToken();
        var ipAddress = HttpContext.Connection.RemoteIpAddress?.ToString();
        var deviceInfo = Request.Headers.UserAgent.ToString();
        var session = await database.AuthAsync("LOGIN_SUCCESS", cancellationToken,
            Number("@UserId", account.UserId),
            Text("@RefreshTokenHash", 255, SessionAuthentication.HashToken(token)),
            Text("@DeviceInfo", 250, deviceInfo.Length <= 250 ? deviceInfo : deviceInfo[..250]),
            Text("@IpAddress", 45, ipAddress),
            Number("@SessionDays", SessionDays));

        if (Failed(session) || session is not { } created || !created.TryGetProperty("sessionId", out var id) ||
            !id.TryGetGuid(out var sessionId) || sessionId == Guid.Empty)
            return Problem(statusCode: 500, title: "Could not create a session.");

        return Ok(new
        {
            accessToken = token,
            tokenType = "Bearer",
            expiresIn = SessionDays * 86400,
            user = new { account.UserId, account.Username, account.FullName, account.Role, account.LinkedMemberId }
        });
    }

    [HttpGet("session")]
    [Authorize]
    public IActionResult Session() => Ok(new
    {
        userId = int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!, CultureInfo.InvariantCulture),
        username = User.Identity!.Name,
        role = User.FindFirstValue(ClaimTypes.Role),
        linkedMemberId = int.TryParse(User.FindFirstValue("linked_member_id"), out var id) ? (int?)id : null,
        sessionId = User.FindFirstValue("session_id"),
        expiresAtUtc = User.FindFirstValue("expires_at")
    });

    [HttpPost("logout")]
    [Authorize]
    public async Task<IActionResult> Logout(CancellationToken cancellationToken)
    {
        var token = SessionAuthentication.ReadToken(Request);
        if (token is null)
            return Unauthorized();
        var result = await database.AuthAsync("REVOKE_SESSION", cancellationToken,
            Text("@RefreshTokenHash", 255, SessionAuthentication.HashToken(token)));
        return result is { } && !Failed(result)
            ? NoContent()
            : Problem(statusCode: 500, title: "Could not end the session.");
    }

    [HttpPatch("users/{userId:int:min(1)}/role")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> UpdateRole(int userId, UpdateRoleRequest request, CancellationToken cancellationToken)
    {
        await using var connection = await database.OpenAsync(cancellationToken);
        await using var user = Query(connection, null, "SELECT 1 FROM dbo.Users WHERE UserId = @UserId;",
            Number("@UserId", userId));
        if (await user.ExecuteScalarAsync(cancellationToken) is null)
            return Problem(statusCode: 404, title: "User not found.");

        if (request.LinkedMemberId is int memberId)
        {
            await using var member = Query(connection, null,
                "SELECT 1 FROM dbo.FamilyMembers WHERE MemberId = @MemberId AND IsDeleted = 0;",
                Number("@MemberId", memberId));
            if (await member.ExecuteScalarAsync(cancellationToken) is null)
                return Problem(statusCode: 400, title: "Linked member must be an active family member.");
        }

        var result = await ExecuteJsonAsync(connection, null, AuthProcedure, "UPDATE_ROLE", cancellationToken,
            Number("@UserId", userId), Text("@Role", 20, request.Role), Number("@LinkedMemberId", request.LinkedMemberId));
        return result is { } body && !Failed(result)
            ? Ok(body)
            : Problem(statusCode: 500, title: "Could not change the user’s role.");
    }

    private IActionResult InvalidLogin() => Problem(statusCode: 401, title: "Invalid sign-in or account unavailable.");

    private sealed record LoginAccount(
        int UserId, string Username, string PasswordHash, string FullName, string Role,
        int? LinkedMemberId, bool IsActive, bool IsLockedOut);

    public sealed record RegisterRequest(
        [Required, StringLength(50, MinimumLength = 3), RegularExpression(@"[a-zA-Z0-9_.-]+")] string Username,
        [Required, EmailAddress, StringLength(150)] string Email,
        [Required, StringLength(150)] string FullName,
        [Required, StringLength(128, MinimumLength = 12)] string Password);

    public sealed record LoginRequest(
        [Required, StringLength(150)] string UsernameOrEmail,
        [Required, StringLength(128)] string Password);

    public sealed record UpdateRoleRequest(
        [Required, RegularExpression("Admin|Editor|Viewer")] string Role,
        [Range(1, int.MaxValue)] int? LinkedMemberId);
}
