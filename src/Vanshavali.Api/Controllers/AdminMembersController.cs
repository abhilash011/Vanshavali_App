using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Vanshavali.Api.Auth;
using static Vanshavali.Infrastructure.Persistence.StoredProcedureDatabase;

namespace Vanshavali.Api.Controllers;

[ApiController]
[Authorize(Roles = "Admin")]
[Route("api/v1/admin/members")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class AdminMembersController(AccountRegistration registration) : ControllerBase
{
    [HttpPost]
    [EnableRateLimiting("auth")]
    public async Task<IActionResult> Create(CreateMemberRequest request, CancellationToken cancellationToken)
    {
        var username = request.Username.Trim();
        var email = request.Email.Trim();
        var fullName = request.FullName.Trim();
        var result = await registration.RegisterAsync(
            username, email, fullName, request.Password, request.Role, cancellationToken);

        if (AccountRegistration.IsDuplicate(result))
            return Problem(statusCode: 409, title: "Username or email already exists.");

        if (result is not { ValueKind: JsonValueKind.Object } body || Failed(result) ||
            !body.TryGetProperty("userId", out var userIdField) ||
            !userIdField.TryGetInt32(out var userId) || userId <= 0)
            return Problem(statusCode: 500, title: "Member account could not be created.");

        return StatusCode(201, new
        {
            userId, username, email, fullName, role = request.Role, linkedMemberId = (int?)null
        });
    }

    public sealed record CreateMemberRequest(
        [Required, StringLength(50, MinimumLength = 3), RegularExpression(@"[a-zA-Z0-9_.-]+")] string Username,
        [Required, EmailAddress, StringLength(150)] string Email,
        [Required, StringLength(150)] string FullName,
        [Required, StringLength(128, MinimumLength = 12)] string Password,
        [Required, RegularExpression("Viewer|Admin")] string Role);
}
