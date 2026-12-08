using System.Buffers.Binary;
using System.ComponentModel.DataAnnotations;
using System.Globalization;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Vanshavali.Api.Auth;
using Vanshavali.Infrastructure.Persistence;

namespace Vanshavali.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/v1/profile")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class ProfileController(
    UserProfileStore profiles,
    NotificationsStore notificationsStore,
    IPasswordHasher<string> passwords,
    IHostEnvironment environment,
    IConfiguration configuration) : ControllerBase
{
    private int UserId => int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!, CultureInfo.InvariantCulture);

    [HttpGet]
    public async Task<ActionResult<UserProfile>> Read(CancellationToken cancellationToken)
    {
        var profile = await profiles.ReadAsync(UserId, cancellationToken);
        return profile is null ? NotFound() : Ok(profile);
    }

    [HttpPut]
    public async Task<ActionResult<UserProfile>> Save(UpdateProfileRequest request, CancellationToken cancellationToken)
    {
        if (!string.IsNullOrWhiteSpace(request.Dob) &&
            !DateTime.TryParseExact(request.Dob.Trim(), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _))
        {
            return Problem(statusCode: 400, title: "Date of birth must use yyyy-MM-dd format.");
        }

        var result = await profiles.SaveAsync(
            UserId,
            new UpdateProfileInput(
                request.FullName.Trim(),
                OptionalText(request.Email),
                OptionalText(request.Nickname),
                OptionalText(request.City),
                OptionalText(request.Bio),
                OptionalText(request.Gender),
                OptionalText(request.Dob),
                OptionalText(request.BloodGroup),
                OptionalText(request.Occupation),
                OptionalText(request.Birthplace),
                OptionalText(request.Phone),
                OptionalText(request.Notes),
                request.Places?.Select(p => new ProfilePlaceInput(p.PlaceLabel.Trim(), p.Latitude, p.Longitude, p.Notes)).ToArray()),
            cancellationToken);

        if (result.Status is { } status)
            return Problem(statusCode: status, title: result.Message);

        return result.Profile is null ? NotFound() : Ok(result.Profile);
    }

    [HttpPut("password")]
    [EnableRateLimiting("auth")]
    public async Task<IActionResult> ChangePassword(ChangePasswordRequest request, CancellationToken cancellationToken)
    {
        if (request.NewPassword != request.ConfirmPassword)
            return Problem(statusCode: 400, title: "New password and confirmation do not match.");
        if (request.CurrentPassword == request.NewPassword)
            return Problem(statusCode: 400, title: "Choose a new password different from your current password.");

        var creds = await profiles.ReadAuthCredentialsAsync(UserId, cancellationToken);
        if (creds is null || !creds.IsActive || creds.IsLockedOut)
            return Unauthorized();

        var verified = creds.PasswordHash.StartsWith("AQAAAA", StringComparison.Ordinal) &&
            passwords.VerifyHashedPassword(creds.Username, creds.PasswordHash, request.CurrentPassword) != PasswordVerificationResult.Failed;
        if (!verified)
            return Problem(statusCode: 400, title: "Current password is incorrect.");

        var nextHash = passwords.HashPassword(creds.Username, request.NewPassword);
        var updated = await profiles.UpdatePasswordHashAsync(UserId, creds.PasswordHash, nextHash, cancellationToken);
        if (!updated)
            return Problem(statusCode: 409, title: "Your account credentials changed. Try again with your current password.");

        return Ok(new { updated = true, message = "Your password has been updated." });
    }

    [HttpGet("photo")]
    public async Task<IActionResult> ReadPhoto(CancellationToken cancellationToken)
    {
        Response.Headers.CacheControl = "private, no-store";
        Response.Headers.XContentTypeOptions = "nosniff";

        var photo = await profiles.ReadPhotoAsync(UserId, cancellationToken);
        return photo is null ? NotFound() : File(photo.Bytes, photo.ContentType);
    }

    [HttpPut("photo")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(UserProfileStore.MaxPhotoBytes + 16 * 1024)]
    public async Task<IActionResult> SavePhoto([FromForm] ProfilePhotoRequest request, CancellationToken cancellationToken)
    {
        var photo = request.Photo;
        if (photo.Length == 0)
            return Problem(statusCode: 400, title: "Choose a profile photo.");
        if (photo.Length > UserProfileStore.MaxPhotoBytes)
            return Problem(statusCode: 413, title: "Profile photos must be 2 MiB or smaller.");

        var bytes = new byte[(int)photo.Length];
        await using var stream = photo.OpenReadStream();
        await stream.ReadExactlyAsync(bytes, cancellationToken);

        var contentType = GetImageContentType(bytes);
        if (contentType is null)
            return Problem(statusCode: 415, title: "Use a JPEG, PNG, or WebP image.");

        return await profiles.SavePhotoAsync(UserId, bytes, contentType, cancellationToken) ? NoContent() : NotFound();
    }

    [HttpDelete("photo")]
    public async Task<IActionResult> DeletePhoto(CancellationToken cancellationToken)
    {
        await profiles.DeletePhotoAsync(UserId, cancellationToken);
        return NoContent();
    }

    [HttpPost("claim-invite")]
    public async Task<ActionResult<UserProfile>> ClaimInvite(ClaimInviteRequest request, CancellationToken cancellationToken)
    {
        var result = await profiles.ClaimInviteAsync(UserId, request.ReferNo, cancellationToken);
        if (result.Status is { } status)
            return Problem(statusCode: status, title: result.Message);

        if (result.Profile is { LinkedTreeId: int treeId, LinkedMemberId: int memberId } profile)
        {
            await notificationsStore.TryNotifyTreeStakeholdersAsync(
                treeId, memberId, UserId,
                "InviteClaimed",
                "Tree profile claimed",
                $"{profile.FullName} (@{profile.Username}) linked their account using ReferNo {profile.ReferNo}.",
                cancellationToken);
        }

        return result.Profile is null ? NotFound() : Ok(result.Profile);
    }

    [HttpDelete]
    public async Task<IActionResult> DeactivateAccount(DeactivateAccountRequest request, CancellationToken cancellationToken)
    {
        var creds = await profiles.ReadAuthCredentialsAsync(UserId, cancellationToken);
        if (creds is null || !creds.IsActive || creds.IsLockedOut)
            return Unauthorized();

        var verified = creds.PasswordHash.StartsWith("AQAAAA", StringComparison.Ordinal) &&
            passwords.VerifyHashedPassword(creds.Username, creds.PasswordHash, request.CurrentPassword) != PasswordVerificationResult.Failed;
        if (!verified)
            return Problem(statusCode: 400, title: "Current password is incorrect.");

        var (ok, status, message) = await profiles.DeactivateAccountAsync(UserId, cancellationToken);
        if (!ok)
            return Problem(statusCode: status ?? 400, title: message ?? "Could not deactivate account.");

        var (_, usesCookie) = SessionAuthentication.ReadCredentials(Request, environment, configuration);
        if (usesCookie)
        {
            Response.Cookies.Delete(
                SessionAuthentication.GetCookieName(Request),
                SessionAuthentication.WebCookieOptions(Request));
        }

        return Ok(new { deactivated = true, message = "Your account has been deactivated." });
    }

    private static string? OptionalText(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private static string? GetImageContentType(ReadOnlySpan<byte> bytes)
    {
        if (bytes.Length >= 4 && bytes[0] == 0xff && bytes[1] == 0xd8 && bytes[2] == 0xff)
            return "image/jpeg";

        if (bytes.Length >= 16 && bytes[0] == 0x89 && bytes[1..].StartsWith("PNG\r\n\u001a\n"u8) &&
            bytes[12..].StartsWith("IHDR"u8))
            return "image/png";

        if (bytes.Length >= 20 && bytes.StartsWith("RIFF"u8) && bytes[8..].StartsWith("WEBP"u8) &&
            BinaryPrimitives.ReadUInt32LittleEndian(bytes[4..]) == bytes.Length - 8 &&
            (bytes[12..].StartsWith("VP8 "u8) || bytes[12..].StartsWith("VP8L"u8) ||
                bytes[12..].StartsWith("VP8X"u8)))
            return "image/webp";

        return null;
    }

    public sealed record ProfilePlaceRequest(
        [Required, StringLength(80)] string PlaceLabel,
        [Range(-90, 90)] decimal Latitude,
        [Range(-180, 180)] decimal Longitude,
        [StringLength(200)] string? Notes = null);

    public sealed record UpdateProfileRequest(
        [Required, StringLength(UserProfileStore.FullNameLength)] string FullName,
        [EmailAddress, StringLength(UserProfileStore.EmailLength)] string? Email = null,
        [StringLength(UserProfileStore.NicknameLength)] string? Nickname = null,
        [StringLength(UserProfileStore.CityLength)] string? City = null,
        [StringLength(UserProfileStore.BioLength)] string? Bio = null,
        [RegularExpression("(?i:male|female|other)")] string? Gender = null,
        [StringLength(10)] string? Dob = null,
        [StringLength(UserProfileStore.BloodGroupLength)] string? BloodGroup = null,
        [StringLength(UserProfileStore.OccupationLength)] string? Occupation = null,
        [StringLength(UserProfileStore.BirthplaceLength)] string? Birthplace = null,
        [StringLength(UserProfileStore.PhoneLength)] string? Phone = null,
        [StringLength(65_536)] string? Notes = null,
        [MaxLength(20)] IReadOnlyList<ProfilePlaceRequest>? Places = null);

    public sealed record ChangePasswordRequest(
        [Required, StringLength(128)] string CurrentPassword,
        [Required, StringLength(128, MinimumLength = 12)] string NewPassword,
        [Required, StringLength(128)] string ConfirmPassword);

    public sealed class ProfilePhotoRequest
    {
        [Required]
        public required IFormFile Photo { get; init; }
    }

    public sealed record ClaimInviteRequest(
        [Required, StringLength(32, MinimumLength = 4), RegularExpression(@"^[A-Za-z0-9-]+$")] string ReferNo);

    public sealed record DeactivateAccountRequest(
        [Required, StringLength(128)] string CurrentPassword);
}
