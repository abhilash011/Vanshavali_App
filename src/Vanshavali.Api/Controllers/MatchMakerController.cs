using System.ComponentModel.DataAnnotations;
using System.Globalization;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Vanshavali.Infrastructure.Persistence;

namespace Vanshavali.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/v1/match-maker")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class MatchMakerController(
    MatchMakerStore store,
    NotificationsStore notificationsStore) : ControllerBase
{
    private int ActorId => int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!, CultureInfo.InvariantCulture);

    [HttpGet]
    public async Task<IActionResult> Feed(CancellationToken cancellationToken) =>
        Ok(await store.GetFeedAsync(ActorId, cancellationToken));

    [HttpPost("members/{memberId:int:min(1)}/save")]
    public async Task<IActionResult> Save(
        int memberId, MatchSaveInput input, CancellationToken cancellationToken)
    {
        var result = await store.SetSaveAsync(ActorId, memberId, input.Saved, cancellationToken);
        return result.Status is { } status
            ? Problem(statusCode: status, title: result.Message)
            : Ok(new { memberId, isSaved = result.Value });
    }

    [HttpPost("members/{memberId:int:min(1)}/interest")]
    public async Task<IActionResult> ExpressInterest(
        int memberId, MatchInterestInput input, CancellationToken cancellationToken)
    {
        var result = await store.SetInterestAsync(ActorId, memberId, input.Interested, cancellationToken);
        if (result.Status is { } status)
            return Problem(statusCode: status, title: result.Message);

        var dto = result.Value!;
        if (dto.IsInterested)
        {
            var actorName = User.Identity?.Name ?? "A Vanshavali member";
            var title = dto.IsMutualMatch ? "Mutual match on Match Maker!" : "New Match Maker interest";
            var message = dto.IsMutualMatch
                ? $"@{actorName} and {dto.MemberName} both expressed interest on Match Maker."
                : $"@{actorName} expressed matrimonial interest in {dto.MemberName}.";
            await notificationsStore.TryNotifyTreeStakeholdersAsync(
                dto.TreeId, memberId, ActorId,
                dto.IsMutualMatch ? "MatchMutual" : "MatchInterest",
                title, message, cancellationToken);
        }

        return Ok(new
        {
            dto.MemberId,
            dto.IsInterested,
            dto.IsMutualMatch,
            dto.Phone,
            dto.Email
        });
    }

    [HttpPut("members/{memberId:int:min(1)}")]
    public async Task<IActionResult> UpdateProfile(
        int memberId, MatchProfileUpdateRequest input, CancellationToken cancellationToken)
    {
        var result = await store.UpdateProfileAsync(
            ActorId,
            memberId,
            new MatchMakerStore.MatchProfileUpdateInput(
                input.IntentToMarry,
                input.Education,
                input.Languages,
                input.LookingFor,
                input.AboutMe),
            cancellationToken);
        return result.Status is { } status
            ? Problem(statusCode: status, title: result.Message)
            : Ok(new { memberId, updated = true });
    }

    [HttpGet("members/{memberId:int:min(1)}/photos/member")]
    public Task<IActionResult> MemberPhoto(int memberId, CancellationToken cancellationToken) =>
        ServePhoto(memberId, "member", null, cancellationToken);

    [HttpGet("members/{memberId:int:min(1)}/photos/account")]
    public Task<IActionResult> AccountPhoto(int memberId, CancellationToken cancellationToken) =>
        ServePhoto(memberId, "account", null, cancellationToken);

    [HttpGet("members/{memberId:int:min(1)}/photos/attachment/{attachmentId:int:min(1)}")]
    public Task<IActionResult> AttachmentPhoto(
        int memberId, int attachmentId, CancellationToken cancellationToken) =>
        ServePhoto(memberId, "attachment", attachmentId, cancellationToken);

    private async Task<IActionResult> ServePhoto(
        int memberId, string kind, int? attachmentId, CancellationToken cancellationToken)
    {
        Response.Headers.CacheControl = "private, no-store";
        Response.Headers.XContentTypeOptions = "nosniff";
        var result = await store.ReadPhotoAsync(ActorId, memberId, kind, attachmentId, cancellationToken);
        if (result.Status is { } status)
            return Problem(statusCode: status, title: result.Message);
        return File(result.Value!.Bytes, result.Value.ContentType);
    }

    public sealed record MatchSaveInput(bool Saved);

    public sealed record MatchInterestInput(bool Interested);

    public sealed record MatchProfileUpdateRequest
    {
        public bool? IntentToMarry { get; init; }
        [StringLength(120)] public string? Education { get; init; }
        [StringLength(150)] public string? Languages { get; init; }
        [StringLength(250)] public string? LookingFor { get; init; }
        [StringLength(1000)] public string? AboutMe { get; init; }
    }
}
