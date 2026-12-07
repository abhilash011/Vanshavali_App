using System.ComponentModel.DataAnnotations;
using System.Globalization;
using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Vanshavali.Api.Auth;
using Vanshavali.Infrastructure.Email;
using Vanshavali.Infrastructure.Persistence;
using static Vanshavali.Infrastructure.Persistence.StoredProcedureDatabase;

namespace Vanshavali.Api.Controllers;

[ApiController]
[Route("api/v1/auth")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class AuthController(
    StoredProcedureDatabase database,
    MemberProfileExtrasStore extrasStore,
    NotificationsStore notificationsStore,
    GmailEmailSender emailSender,
    IPasswordHasher<string> passwords,
    AccountRegistration registration,
    IHostEnvironment environment,
    IConfiguration configuration) : ControllerBase
{
    private const int SessionDays = 7;

    [HttpGet("invite/{referNo}")]
    [AllowAnonymous]
    public async Task<IActionResult> LookupInvite(string referNo, CancellationToken cancellationToken)
    {
        var invite = await extrasStore.LookupInviteByReferNoAsync(referNo, cancellationToken);
        return invite is null
            ? Problem(statusCode: 404, title: "Referral number not found.")
            : Ok(invite);
    }

    [HttpPost("register")]
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    public async Task<IActionResult> Register(RegisterRequest request, CancellationToken cancellationToken)
    {
        var referNo = string.IsNullOrWhiteSpace(request.ReferNo) ? null : request.ReferNo.Trim().ToUpperInvariant();
        if (referNo is not null)
        {
            var invite = await extrasStore.LookupInviteByReferNoAsync(referNo, cancellationToken);
            if (invite is null)
                return Problem(statusCode: 404, title: "Referral number was not found.");
            if (invite.Status == "Validated")
                return Problem(statusCode: 409, title: "This referral invitation has already been validated.");
        }

        var username = request.Username.Trim();
        var result = await registration.RegisterAsync(username, request.Email.Trim(), request.FullName.Trim(),
            request.Password, "Viewer", cancellationToken);

        if (AccountRegistration.IsDuplicate(result))
            return Problem(statusCode: 409, title: "Username or email already exists.");
        if (result is not { } body || Failed(result))
            return Problem(statusCode: 500, title: "Registration could not be completed.");

        var origin = Request.Headers.Origin.ToString();
        if (string.IsNullOrWhiteSpace(origin))
            origin = $"{Request.Scheme}://{Request.Host}";
        var loginUrl = $"{origin.TrimEnd('/')}/login";

        if (referNo is not null && body.TryGetProperty("userId", out var userIdProp) && userIdProp.TryGetInt32(out var newUserId))
        {
            var completed = await extrasStore.CompleteInviteAfterRegisterAsync(
                referNo,
                newUserId,
                new MemberProfileExtrasStore.InviteCompleteProfile(
                    request.FullName,
                    request.Email,
                    request.Phone,
                    request.Gender,
                    request.Dob,
                    request.BloodGroup,
                    request.Occupation,
                    request.Birthplace,
                    request.City,
                    request.Notes),
                cancellationToken);
            if (completed.Status is { } status)
                return Problem(statusCode: status, title: completed.Message);

            if (completed.Value is { } inviteDto)
            {
                var inviteLookup = await extrasStore.LookupInviteByReferNoAsync(referNo, cancellationToken);
                if (inviteLookup is not null)
                {
                    await notificationsStore.TryNotifyTreeStakeholdersAsync(
                        inviteLookup.TreeId, inviteDto.MemberId, newUserId,
                        "InviteAccepted",
                        "Referral invite activated",
                        $"{request.FullName.Trim()} activated ReferNo {referNo} on {inviteLookup.TreeName}.",
                        cancellationToken);
                }
            }

            var dispatch = await emailSender.SendAccountValidatedAsync(
                request.Email.Trim(),
                request.FullName.Trim(),
                username,
                referNo,
                loginUrl,
                cancellationToken);

            return StatusCode(201, new
            {
                success = true,
                message = "Profile updated, password saved, and referral invitation validated.",
                userId = newUserId,
                username,
                role = "Viewer",
                invitation = completed.Value,
                emailSent = dispatch.Sent,
                emailStatusMessage = dispatch.Message
            });
        }

        var welcomeDispatch = await emailSender.SendAccountValidatedAsync(
            request.Email.Trim(),
            request.FullName.Trim(),
            username,
            null,
            loginUrl,
            cancellationToken);

        return StatusCode(201, new
        {
            success = true,
            message = "Account registered.",
            userId = body.TryGetProperty("userId", out var uid) && uid.TryGetInt32(out var idVal) ? idVal : (int?)null,
            username,
            role = "Viewer",
            emailSent = welcomeDispatch.Sent,
            emailStatusMessage = welcomeDispatch.Message
        });
    }

    [HttpPost("login")]
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    public async Task<IActionResult> Login(LoginRequest request, CancellationToken cancellationToken)
    {
        var (login, error) = await AuthenticateAsync(request.UsernameOrEmail, request.Password, cancellationToken);
        if (login is null)
            return error!;

        var account = login.Account;
        return Ok(new
        {
            accessToken = login.Token,
            tokenType = "Bearer",
            expiresIn = SessionDays * 86400,
            user = new { account.UserId, account.Username, account.FullName, account.Role, account.LinkedMemberId }
        });
    }

    [HttpPost("web/login")]
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    public async Task<IActionResult> WebLogin(WebLoginRequest request, CancellationToken cancellationToken)
    {
        if (!SessionAuthentication.AllowsWebSession(Request, environment, configuration))
            return Problem(statusCode: 400, title: "HTTPS is required for browser sign-in.");
        if (!SessionAuthentication.HasWebRequestHeader(Request))
            return Problem(statusCode: 403, title: "The browser request header is required.");

        var (login, error) = await AuthenticateAsync(request.UsernameOrEmail, request.Password, cancellationToken);
        if (login is null)
            return error!;

        var maxAge = request.RememberMe ? TimeSpan.FromDays(SessionDays) : (TimeSpan?)null;
        Response.Cookies.Append(
            SessionAuthentication.GetCookieName(Request),
            login.Token,
            SessionAuthentication.WebCookieOptions(Request, maxAge));
        return Ok(new
        {
            login.Account.UserId,
            login.Account.Username,
            login.Account.Role,
            login.Account.LinkedMemberId
        });
    }

    private async Task<(AuthenticatedLogin? Login, IActionResult? Error)> AuthenticateAsync(
        string usernameOrEmail, string password, CancellationToken cancellationToken)
    {
        var loginIdentifier = usernameOrEmail.Trim();
        var result = await database.AuthAsync("GET_FOR_LOGIN", cancellationToken,
            Text("@UsernameOrEmail", 150, loginIdentifier));

        if (Failed(result))
            return (null, Problem(statusCode: 500, title: "Sign-in is temporarily unavailable."));
        var account = result?.Deserialize<LoginAccount>();
        if (account is null || account.UserId <= 0)
        {
            var resolvedUsername = await extrasStore.ResolveUsernameByReferNoAsync(loginIdentifier, cancellationToken);
            if (!string.IsNullOrWhiteSpace(resolvedUsername))
            {
                result = await database.AuthAsync("GET_FOR_LOGIN", cancellationToken,
                    Text("@UsernameOrEmail", 150, resolvedUsername));
                if (Failed(result))
                    return (null, Problem(statusCode: 500, title: "Sign-in is temporarily unavailable."));
                account = result?.Deserialize<LoginAccount>();
            }
        }
        if (account is null || account.UserId <= 0 || !account.IsActive || account.IsLockedOut)
            return (null, InvalidLogin());

        // Identity hashes carry their own salt. Legacy placeholder hashes cannot be verified.
        var verified = account.PasswordHash is { } hash && hash.StartsWith("AQAAAA", StringComparison.Ordinal) &&
            passwords.VerifyHashedPassword(account.Username, hash, password) != PasswordVerificationResult.Failed;
        if (!verified)
        {
            await database.AuthAsync("LOGIN_FAILURE", cancellationToken, Number("@UserId", account.UserId));
            return (null, InvalidLogin());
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
            return (null, Problem(statusCode: 500, title: "Could not create a session."));

        return (new AuthenticatedLogin(account, token), null);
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
        var (token, usesCookie) = SessionAuthentication.ReadCredentials(Request, environment, configuration);
        if (token is null)
            return Unauthorized();
        var result = await database.AuthAsync("REVOKE_SESSION", cancellationToken,
            Text("@RefreshTokenHash", 255, SessionAuthentication.HashToken(token)));
        if (result is null || Failed(result))
            return Problem(statusCode: 500, title: "Could not end the session.");

        if (usesCookie)
        {
            Response.Cookies.Delete(
                SessionAuthentication.GetCookieName(Request),
                SessionAuthentication.WebCookieOptions(Request));
        }
        return NoContent();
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

    private sealed record AuthenticatedLogin(LoginAccount Account, string Token);

    public sealed record RegisterRequest(
        [Required, StringLength(50, MinimumLength = 3), RegularExpression(@"[a-zA-Z0-9_.-]+")] string Username,
        [Required, EmailAddress, StringLength(150)] string Email,
        [Required, StringLength(150)] string FullName,
        [Required, StringLength(128, MinimumLength = 12)] string Password,
        [StringLength(30)] string? Phone = null,
        [StringLength(32)] string? ReferNo = null,
        [RegularExpression("(?i:male|female|other)")] string? Gender = null,
        string? Dob = null,
        [StringLength(10)] string? BloodGroup = null,
        [StringLength(120)] string? Occupation = null,
        [StringLength(150)] string? Birthplace = null,
        [StringLength(150)] string? City = null,
        [StringLength(65_536)] string? Notes = null);

    public sealed record LoginRequest(
        [Required, StringLength(150)] string UsernameOrEmail,
        [Required, StringLength(128)] string Password);

    public sealed record WebLoginRequest(
        [Required, StringLength(150)] string UsernameOrEmail,
        [Required, StringLength(128)] string Password,
        bool RememberMe);

    public sealed record UpdateRoleRequest(
        [Required, RegularExpression("Admin|Editor|Viewer")] string Role,
        [Range(1, int.MaxValue)] int? LinkedMemberId);
}
