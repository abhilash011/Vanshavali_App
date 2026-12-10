using System.Buffers.Binary;
using System.ComponentModel.DataAnnotations;
using System.Globalization;
using System.Security.Claims;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Vanshavali.Infrastructure.Email;
using Vanshavali.Infrastructure.Persistence;
using static Vanshavali.Infrastructure.Persistence.StoredProcedureDatabase;

namespace Vanshavali.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/v1/family-trees")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class FamilyTreesController(
    FamilyProcedureStore store,
    MemberProfileExtrasStore extrasStore,
    MemberAttachmentsStore attachmentsStore,
    NotificationsStore notificationsStore,
    GmailEmailSender emailSender) : ControllerBase
{
    private static readonly JsonSerializerOptions PayloadOptions = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull
    };

    private int ActorId => int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!, CultureInfo.InvariantCulture);

    [HttpGet]
    public async Task<IActionResult> Trees(CancellationToken cancellationToken) =>
        Ok(await store.ListTreesAsync(ActorId, cancellationToken));

    [HttpGet("{treeId:int:min(1)}")]
    public Task<IActionResult> Tree(int treeId, CancellationToken cancellationToken) =>
        ExecuteTree(treeId, "GET_TREE_BY_ID_JSON", cancellationToken);

    [HttpPost]
    public Task<IActionResult> CreateTree(TreeInput tree, CancellationToken cancellationToken) =>
        ExecuteTree(null, "CREATE_TREE_JSON", cancellationToken,
            payload: JsonSerializer.Serialize(new
            {
                treeName = tree.TreeName.Trim(),
                description = tree.Description?.Trim(),
                spaceId = tree.SpaceId,
                isPublic = tree.IsPublic
            }, PayloadOptions));

    [HttpPut("{treeId:int:min(1)}")]
    public Task<IActionResult> UpdateTree(int treeId, TreeInput tree, CancellationToken cancellationToken) =>
        ExecuteTree(treeId, "UPDATE_TREE_JSON", cancellationToken,
            payload: JsonSerializer.Serialize(new
            {
                treeId,
                treeName = tree.TreeName.Trim(),
                description = tree.Description?.Trim(),
                spaceId = tree.SpaceId,
                defaultRootMemberId = tree.DefaultRootMemberId?.ToString(CultureInfo.InvariantCulture),
                isPublic = tree.IsPublic
            }, PayloadOptions));

    [HttpPut("{treeId:int:min(1)}/default-root/{memberId:int:min(1)}")]
    public Task<IActionResult> SetDefaultRoot(int treeId, int memberId, CancellationToken cancellationToken) =>
        ExecuteTree(treeId, "SET_DEFAULT_ROOT", cancellationToken, memberId: memberId);

    [HttpPut("{treeId:int:min(1)}/community-links")]
    public async Task<IActionResult> UpdateCommunityLinks(
        int treeId, TreeCommunityLinksInput input, CancellationToken cancellationToken)
    {
        var wa = NormalizeGroupUrl(input.WhatsAppGroupUrl);
        if (wa is not null && !IsAllowedGroupHost(wa, ["chat.whatsapp.com", "wa.me", "whatsapp.com", "api.whatsapp.com"]))
            return Invalid("Enter a valid https:// WhatsApp group link (for example, https://chat.whatsapp.com/...).");

        var tg = NormalizeGroupUrl(input.TelegramGroupUrl);
        if (tg is not null && !IsAllowedGroupHost(tg, ["t.me", "telegram.me", "telegram.dog"]))
            return Invalid("Enter a valid https:// Telegram group link (for example, https://t.me/...).");

        var (value, status, message) = await store.UpdateTreeCommunityLinksAsync(ActorId, treeId, wa, tg, cancellationToken);
        return status is { } code ? Problem(statusCode: code, title: message) : Ok(value);
    }

    private static string? NormalizeGroupUrl(string? raw)
    {
        var trimmed = raw?.Trim();
        return string.IsNullOrEmpty(trimmed) ? null : trimmed;
    }

    private static bool IsAllowedGroupHost(string url, string[] hosts)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || uri.Scheme != Uri.UriSchemeHttps)
            return false;
        var host = uri.Host.ToLowerInvariant();
        return hosts.Any(h => host == h || host.EndsWith("." + h, StringComparison.Ordinal));
    }

    [HttpDelete("{treeId:int:min(1)}")]
    public Task<IActionResult> DeleteTree(int treeId, CancellationToken cancellationToken,
        [FromQuery] bool force = false) =>
        ExecuteTree(treeId, "DELETE_TREE", cancellationToken, forceDelete: force);

    [HttpGet("{treeId:int:min(1)}/members")]
    public Task<IActionResult> Members(int treeId, CancellationToken cancellationToken) =>
        Execute(treeId, "GET_ALL_JSON", cancellationToken);

    [HttpGet("{treeId:int:min(1)}/members-metadata")]
    public async Task<IActionResult> MembersMetadata(int treeId, CancellationToken cancellationToken)
    {
        var result = await extrasStore.ReadTreeMetadataAsync(ActorId, treeId, cancellationToken);
        return result.Status is { } status
            ? Problem(statusCode: status, title: result.Message)
            : Ok(result.Value);
    }

    [HttpPost("{treeId:int:min(1)}/members/{memberId:int:min(1)}/invite")]
    public async Task<IActionResult> SaveMemberInvite(
        int treeId, int memberId, MemberInviteInput input, CancellationToken cancellationToken)
    {
        var email = (input.Email ?? string.Empty).Trim();
        if (input.ProfileScope == "Self" && string.IsNullOrWhiteSpace(email))
            return Problem(statusCode: 400, title: "Email address is required when validating your own profile.");

        if (!string.IsNullOrWhiteSpace(email) && !new EmailAddressAttribute().IsValid(email))
            return Problem(statusCode: 400, title: "Enter a valid email address for the invitation.");

        var result = await extrasStore.UpsertInvitationAsync(
            ActorId, treeId, memberId, input.ProfileScope, email, input.ReferNo, cancellationToken);
        if (result.Status is { } status)
            return Problem(statusCode: status, title: result.Message);

        return await DispatchInviteEmailAndBuildResponseAsync(result.Value!, sendWhenEmailPresent: true, cancellationToken);
    }

    [HttpPost("{treeId:int:min(1)}/members/{memberId:int:min(1)}/invite/send-email")]
    public async Task<IActionResult> SendInviteEmail(
        int treeId, int memberId, SendInviteEmailInput? input, CancellationToken cancellationToken)
    {
        var emailOverride = input?.Email?.Trim();
        if (!string.IsNullOrWhiteSpace(emailOverride) && !new EmailAddressAttribute().IsValid(emailOverride))
            return Problem(statusCode: 400, title: "Enter a valid email address before sending an email notification.");

        var result = await extrasStore.EnsurePendingInviteForEmailAsync(
            ActorId, treeId, memberId, emailOverride, input?.ReferNo, cancellationToken);
        if (result.Status is { } status)
            return Problem(statusCode: status, title: result.Message);

        return await DispatchInviteEmailAndBuildResponseAsync(result.Value!, sendWhenEmailPresent: true, cancellationToken);
    }

    private async Task<IActionResult> DispatchInviteEmailAndBuildResponseAsync(
        MemberProfileExtrasStore.MemberInvitationDto dto,
        bool sendWhenEmailPresent,
        CancellationToken cancellationToken)
    {
        var emailSent = false;
        string? emailStatusMessage = null;

        if (dto.Status == "Pending")
        {
            if (string.IsNullOrWhiteSpace(dto.Email))
            {
                emailStatusMessage = "No email entered yet. Copy/send ReferNo via WhatsApp, or add an email to send an email notification.";
            }
            else if (sendWhenEmailPresent)
            {
                var lookup = await extrasStore.LookupInviteByReferNoAsync(dto.ReferNo, cancellationToken);
                var origin = Request.Headers.Origin.ToString();
                if (string.IsNullOrWhiteSpace(origin))
                    origin = $"{Request.Scheme}://{Request.Host}";
                var registerUrl =
                    $"{origin.TrimEnd('/')}/register?referno={Uri.EscapeDataString(dto.ReferNo)}&email={Uri.EscapeDataString(dto.Email)}";

                var dispatch = await emailSender.SendReferralInviteAsync(
                    dto.Email,
                    lookup?.MemberName ?? "Family Member",
                    lookup?.TreeName ?? "Vanshavali Family Tree",
                    dto.ReferNo,
                    registerUrl,
                    cancellationToken);
                emailSent = dispatch.Sent;
                emailStatusMessage = dispatch.Message;
            }
        }

        return Ok(new
        {
            dto.MemberId,
            dto.ReferNo,
            dto.ProfileScope,
            dto.Email,
            dto.Status,
            dto.CreatedAtUtc,
            dto.ValidatedAtUtc,
            emailSent,
            emailStatusMessage
        });
    }

    [HttpPut("{treeId:int:min(1)}/members/{memberId:int:min(1)}/location")]
    public async Task<IActionResult> SaveMemberLocation(
        int treeId, int memberId, MemberLocationInput input, CancellationToken cancellationToken)
    {
        var result = await extrasStore.UpsertLocationAsync(
            ActorId, treeId, memberId,
            input.CurrentLat, input.CurrentLng, input.CurrentLabel,
            input.ResidenceLat, input.ResidenceLng, input.ResidenceLabel,
            cancellationToken);
        return result.Status is { } status
            ? Problem(statusCode: status, title: result.Message)
            : Ok(result.Value);
    }

    [HttpPut("{treeId:int:min(1)}/members/{memberId:int:min(1)}/places")]
    public async Task<IActionResult> SaveMemberPlaces(
        int treeId, int memberId, MemberPlacesUpdateInput input, CancellationToken cancellationToken)
    {
        if (input.Places.Length > 25)
            return Invalid("A member can have at most 25 saved locations.");

        var items = input.Places
            .Select(p => new MemberProfileExtrasStore.MemberPlaceInput(p.PlaceLabel, p.Latitude, p.Longitude, p.Notes))
            .ToArray();
        var result = await extrasStore.ReplaceMemberPlacesAsync(ActorId, treeId, memberId, items, cancellationToken);
        return result.Status is { } status
            ? Problem(statusCode: status, title: result.Message)
            : Ok(result.Value);
    }

    [HttpPut("{treeId:int:min(1)}/members/{memberId:int:min(1)}/photo")]
    [RequestSizeLimit(1_200_000)]
    public async Task<IActionResult> UploadMemberPhoto(
        int treeId, int memberId, MemberPhotoUploadInput input, CancellationToken cancellationToken)
    {
        if (!TryParseDataUrl(input.DataUrl, out var contentType, out var bytes))
            return Invalid("Upload a valid JPEG, PNG, or WebP image (up to 750 KB).");

        var result = await extrasStore.SaveMemberPhotoAsync(ActorId, treeId, memberId, contentType, bytes, cancellationToken);
        return result.Status is { } status
            ? Problem(statusCode: status, title: result.Message)
            : Ok(new { photoUrl = result.Value });
    }

    [HttpGet("{treeId:int:min(1)}/members/{memberId:int:min(1)}/photo")]
    public async Task<IActionResult> GetMemberPhoto(int treeId, int memberId, CancellationToken cancellationToken)
    {
        var result = await extrasStore.ReadMemberPhotoAsync(ActorId, treeId, memberId, cancellationToken);
        if (result.Status is { } status)
            return Problem(statusCode: status, title: result.Message);
        return File(result.Value!.PhotoBytes, result.Value.ContentType);
    }

    [HttpPost("{treeId:int:min(1)}/members/{memberId:int:min(1)}/approve")]
    public async Task<IActionResult> ApproveMember(
        int treeId, int memberId, MemberApprovalInput? input, CancellationToken cancellationToken)
    {
        var result = await extrasStore.UpsertMemberApprovalAsync(
            ActorId, treeId, memberId, input?.ValidationNote, cancellationToken);
        if (result.Status is { } status)
            return Problem(statusCode: status, title: result.Message);

        var actorName = User.Identity?.Name ?? "A family member";
        await notificationsStore.TryNotifyTreeStakeholdersAsync(
            treeId, memberId, ActorId,
            "MemberApproved",
            "Profile validated",
            $"@{actorName} validated a family profile on the tree.",
            cancellationToken);
        return Ok(result.Value);
    }

    [HttpGet("{treeId:int:min(1)}/members/{memberId:int:min(1)}/attachments")]
    public async Task<IActionResult> ListAttachments(int treeId, int memberId, CancellationToken cancellationToken)
    {
        var result = await attachmentsStore.ListAsync(ActorId, treeId, memberId, cancellationToken);
        return result.Status is { } status
            ? Problem(statusCode: status, title: result.Message)
            : Ok(result.Value);
    }

    [HttpPost("{treeId:int:min(1)}/members/{memberId:int:min(1)}/attachments")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(MemberAttachmentsStore.MaxAttachmentBytes + 64 * 1024)]
    public async Task<IActionResult> UploadAttachment(
        int treeId, int memberId, [FromForm] MemberAttachmentUploadInput input, CancellationToken cancellationToken)
    {
        var file = input.File;
        if (file is null || file.Length == 0)
            return Invalid("Choose a photo or PDF document to upload.");
        if (file.Length > MemberAttachmentsStore.MaxAttachmentBytes)
            return Problem(statusCode: 413, title: "Attachments must be 2 MiB or smaller.");

        var bytes = new byte[(int)file.Length];
        await using var stream = file.OpenReadStream();
        await stream.ReadExactlyAsync(bytes, cancellationToken);

        var contentType = DetectAttachmentContentType(bytes);
        if (contentType is null)
            return Problem(statusCode: 415, title: "Use a JPEG, PNG, WebP image, or PDF document.");

        var safeFileName = Path.GetFileName(string.IsNullOrWhiteSpace(file.FileName) ? "attachment" : file.FileName.Trim());
        if (safeFileName.Length > 180) safeFileName = safeFileName[..180];
        var title = string.IsNullOrWhiteSpace(input.Title) ? Path.GetFileNameWithoutExtension(safeFileName) : input.Title.Trim();
        if (string.IsNullOrWhiteSpace(title)) title = "Family Attachment";
        if (title.Length > 120) title = title[..120];
        var category = input.Category is ("Photo" or "Document" or "Certificate" or "Story")
            ? input.Category
            : (contentType == "application/pdf" ? "Document" : "Photo");

        var result = await attachmentsStore.SaveAsync(
            ActorId, treeId, memberId, title, category, safeFileName, contentType, bytes, input.Notes, cancellationToken);
        return result.Status is { } status
            ? Problem(statusCode: status, title: result.Message)
            : StatusCode(201, result.Value);
    }

    [HttpGet("{treeId:int:min(1)}/members/{memberId:int:min(1)}/attachments/{attachmentId:int:min(1)}")]
    [ResponseCache(Duration = 300, Location = ResponseCacheLocation.Client)]
    public async Task<IActionResult> DownloadAttachment(
        int treeId, int memberId, int attachmentId, CancellationToken cancellationToken)
    {
        Response.Headers.XContentTypeOptions = "nosniff";
        var result = await attachmentsStore.ReadFileAsync(ActorId, treeId, memberId, attachmentId, cancellationToken);
        if (result.Status is { } status)
            return Problem(statusCode: status, title: result.Message);
        var file = result.Value!;
        return File(file.FileBytes, file.ContentType, enableRangeProcessing: true);
    }

    [HttpDelete("{treeId:int:min(1)}/members/{memberId:int:min(1)}/attachments/{attachmentId:int:min(1)}")]
    public async Task<IActionResult> DeleteAttachment(
        int treeId, int memberId, int attachmentId, CancellationToken cancellationToken)
    {
        var result = await attachmentsStore.DeleteAsync(ActorId, treeId, memberId, attachmentId, cancellationToken);
        return result.Status is { } status
            ? Problem(statusCode: status, title: result.Message)
            : NoContent();
    }

    [HttpDelete("{treeId:int:min(1)}/members/{memberId:int:min(1)}/approve")]
    public async Task<IActionResult> RevokeMemberApproval(
        int treeId, int memberId, CancellationToken cancellationToken)
    {
        var result = await extrasStore.DeleteMemberApprovalAsync(
            ActorId, treeId, memberId, cancellationToken);
        return result.Status is { } status
            ? Problem(statusCode: status, title: result.Message)
            : Ok(result.Value);
    }

    [HttpGet("{treeId:int:min(1)}/members/{memberId:int:min(1)}")]
    public Task<IActionResult> Member(int treeId, int memberId, CancellationToken cancellationToken) =>
        Execute(treeId, "GET_BY_ID_JSON", cancellationToken, memberId: memberId);

    [HttpGet("{treeId:int:min(1)}/members/search")]
    public Task<IActionResult> Search(int treeId, [FromQuery, Required, StringLength(150)] string q,
        CancellationToken cancellationToken) =>
        Execute(treeId, "SEARCH_JSON", cancellationToken, search: q.Trim());

    [HttpGet("{treeId:int:min(1)}/members/memorials")]
    public Task<IActionResult> Memorials(int treeId, CancellationToken cancellationToken) =>
        Execute(treeId, "GET_MEMORIALS_JSON", cancellationToken);

    [HttpGet("{treeId:int:min(1)}/members/deleted")]
    public Task<IActionResult> DeletedMembers(int treeId, CancellationToken cancellationToken) =>
        Execute(treeId, "LIST_DELETED_JSON", cancellationToken);

    [HttpPost("{treeId:int:min(1)}/members")]
    [RequestSizeLimit(350_000)]
    public async Task<IActionResult> Create(int treeId, MemberInput member, CancellationToken cancellationToken)
    {
        var actionResult = await Save(treeId, null, member, cancellationToken);
        if (actionResult is CreatedAtActionResult { Value: JsonElement body } &&
            body.TryGetProperty("data", out var data) &&
            data.TryGetProperty("id", out var idEl) &&
            int.TryParse(idEl.GetString(), NumberStyles.None, CultureInfo.InvariantCulture, out var createdMemberId))
        {
            var actorName = User.Identity?.Name ?? "A member";
            await notificationsStore.TryNotifyTreeStakeholdersAsync(
                treeId, createdMemberId, ActorId,
                "MemberAdded",
                "New member added",
                $"@{actorName} added {member.Name.Trim()} to the family tree.",
                cancellationToken);
        }
        return actionResult;
    }

    [HttpPut("{treeId:int:min(1)}/members/{memberId:int:min(1)}")]
    [RequestSizeLimit(350_000)]
    public Task<IActionResult> Update(int treeId, int memberId, MemberInput member, CancellationToken cancellationToken) =>
        Save(treeId, memberId, member, cancellationToken);

    [HttpDelete("{treeId:int:min(1)}/members/{memberId:int:min(1)}")]
    public Task<IActionResult> Delete(int treeId, int memberId, CancellationToken cancellationToken,
        [FromQuery] bool permanent = false) =>
        Execute(treeId, "DELETE", cancellationToken, memberId: memberId, hardDelete: permanent);

    [HttpPost("{treeId:int:min(1)}/members/{memberId:int:min(1)}/restore")]
    public Task<IActionResult> Restore(int treeId, int memberId, CancellationToken cancellationToken) =>
        Execute(treeId, "RESTORE", cancellationToken, memberId: memberId);

    [HttpPost("{treeId:int:min(1)}/members/import")]
    [RequestSizeLimit(3_000_000)]
    public async Task<IActionResult> Import(int treeId, [FromBody] MemberInput[] members, CancellationToken cancellationToken)
    {
        if (members.Length is < 1 or > 1000 || members.Any(member => member is null))
            return Invalid("Import must contain between 1 and 1,000 member objects.");

        var knownIds = new HashSet<string>(StringComparer.Ordinal);
        foreach (var member in members)
        {
            if (!TryLegacyKey(member.Id, out var oldId) || (oldId is not null && !knownIds.Add(oldId)))
                return Invalid("Import IDs must be unique strings or integers no longer than 50 characters.");
        }

        foreach (var member in members)
        {
            TryLegacyKey(member.Id, out var oldId);
            foreach (var value in GetRelationshipValues(member))
            {
                if (!TryLegacyKey(value, out var relatedId) || relatedId is null ||
                    !knownIds.Contains(relatedId) || relatedId == oldId)
                    return Invalid("Imported relationships must point to another member in the same import.");
            }
        }

        return await Execute(treeId, "IMPORT_JSON", cancellationToken, payload: JsonSerializer.Serialize(members, PayloadOptions));
    }

    private async Task<IActionResult> Save(int treeId, int? memberId, MemberInput member, CancellationToken cancellationToken)
    {
        var relatedIds = new HashSet<int>();
        foreach (var value in GetRelationshipValues(member))
        {
            if (!TryLegacyKey(value, out var key) ||
                !int.TryParse(key, NumberStyles.None, CultureInfo.InvariantCulture, out var id) || id <= 0 || id == memberId)
                return Invalid("Parent and partner IDs must be positive integers and cannot refer to the member being saved.");
            relatedIds.Add(id);
        }

        // The route is authoritative for updates. The SP can otherwise fall back to the JSON id.
        var json = JsonSerializer.Serialize(member with { Id = null }, PayloadOptions);
        return await Execute(treeId, memberId is null ? "CREATE_JSON" : "UPDATE_JSON",
            cancellationToken, memberId: memberId, payload: json, relatedIds: relatedIds);
    }

    private async Task<IActionResult> Execute(int treeId, string action, CancellationToken cancellationToken,
        int? memberId = null, string? search = null, string? payload = null,
        IReadOnlySet<int>? relatedIds = null, bool hardDelete = false)
    {
        var response = await store.ExecuteAsync(ActorId, treeId, action, cancellationToken, memberId,
            search, payload, relatedIds, hardDelete);
        if (response.Status is { } status)
            return Problem(statusCode: status, title: response.Message);
        if (response.Body is not { } result)
            return Problem(statusCode: 500, title: "The database returned no result.");
        if (Failed(result))
        {
            return ErrorCode(result) switch
            {
                50003 or 50009 => Problem(statusCode: 404, title: "Family member not found."),
                2601 or 2627 or 547 => Problem(statusCode: 409, title: "The change conflicts with an existing database record."),
                >= 50001 and <= 50015 => Invalid("The database rejected the member operation. Check the supplied values."),
                _ => Problem(statusCode: 500, title: "The member operation could not be completed.")
            };
        }
        if (action == "CREATE_JSON" && result.TryGetProperty("data", out var data) &&
            data.TryGetProperty("id", out var createdId))
            return CreatedAtAction(nameof(Member), new { treeId, memberId = createdId.GetString() }, result);
        return Ok(result);
    }

    private async Task<IActionResult> ExecuteTree(int? treeId, string action, CancellationToken cancellationToken,
        int? memberId = null, string? payload = null, bool forceDelete = false)
    {
        var response = await store.ExecuteTreeAsync(ActorId, action, cancellationToken,
            treeId: treeId, memberId: memberId, payload: payload, forceDelete: forceDelete);
        if (response.Status is { } status)
            return Problem(statusCode: status, title: response.Message);
        if (response.Body is not { } result)
            return Problem(statusCode: 500, title: "The database returned no result.");
        if (Failed(result))
        {
            return ErrorCode(result) switch
            {
                52002 or 52010 or 52015 or 52019 => Problem(statusCode: 404, title: "Family tree not found."),
                52008 or 52020 => Problem(statusCode: 409, title: "The tree still contains active members. Remove members first or confirm force delete."),
                >= 52001 and <= 52099 => Invalid("The database rejected the family tree operation. Check the supplied values."),
                _ => Problem(statusCode: 500, title: "The family tree operation could not be completed.")
            };
        }
        if (response.CanEdit is { } canEdit && response.CanContribute is { } canContribute &&
            result.TryGetProperty("data", out var data) && data.ValueKind == JsonValueKind.Object)
        {
            var body = JsonNode.Parse(result.GetRawText())!.AsObject();
            body["data"]!["canEdit"] = canEdit;
            body["data"]!["canContribute"] = canContribute;
            if (action == "CREATE_TREE_JSON" && data.TryGetProperty("treeId", out var createdTreeId) &&
                createdTreeId.TryGetInt32(out var newTreeId))
                return CreatedAtAction(nameof(Tree), new { treeId = newTreeId }, body);
            return Ok(body);
        }
        return Ok(result);
    }

    private IActionResult Invalid(string message) => Problem(statusCode: 400, title: message);

    private static IEnumerable<JsonElement> GetRelationshipValues(MemberInput member)
    {
        foreach (var optional in new[] { member.FatherId, member.MotherId })
            if (optional is { } value && (value.ValueKind != JsonValueKind.String || !string.IsNullOrEmpty(value.GetString())))
                yield return value;
        if (member.PartnerIds is not null)
            foreach (var partner in member.PartnerIds)
                yield return partner;
        if (member.Partnerships is not null)
            foreach (var item in member.Partnerships)
                if (item?.PartnerId is { } pid)
                    yield return pid;
    }

    private static bool TryLegacyKey(JsonElement? value, out string? key)
    {
        key = null;
        if (value is null or { ValueKind: JsonValueKind.Null })
            return true;
        if (value.Value.ValueKind == JsonValueKind.String)
            key = value.Value.GetString();
        else if (value.Value.ValueKind == JsonValueKind.Number && value.Value.TryGetInt64(out var number))
            key = number.ToString(CultureInfo.InvariantCulture);
        else
            return false;
        return key is { Length: > 0 and <= 50 } && !string.IsNullOrWhiteSpace(key);
    }

    public sealed record MemberInput : IValidatableObject
    {
        public JsonElement? Id { get; init; }
        [Required, StringLength(150)] public required string Name { get; init; }
        [RegularExpression("(?i:male|female|other)")] public string? Gender { get; init; }
        [RegularExpression("Living|Deceased")] public string? Status { get; init; }
        public string? Dob { get; init; }
        public string? Dod { get; init; }
        [JsonPropertyName("fid")] public JsonElement? FatherId { get; init; }
        [JsonPropertyName("mid")] public JsonElement? MotherId { get; init; }
        [JsonPropertyName("pids"), MaxLength(1000)] public JsonElement[]? PartnerIds { get; init; }
        [JsonPropertyName("partnerships"), MaxLength(100)] public PartnerDetailsInput[]? Partnerships { get; init; }
        [StringLength(150)] public string? PassingPlace { get; init; }
        [StringLength(150)] public string? RestingPlace { get; init; }
        [StringLength(200)] public string? CauseOfDeath { get; init; }
        [StringLength(65_536)] public string? Tribute { get; init; }
        [StringLength(120)] public string? Occupation { get; init; }
        [StringLength(10)] public string? BloodGroup { get; init; }
        [StringLength(150)] public string? Birthplace { get; init; }
        [StringLength(150)] public string? City { get; init; }
        [StringLength(30)] public string? Phone { get; init; }
        [StringLength(150)] public string? Email { get; init; }
        [StringLength(500)] public string? Img { get; init; }
        [StringLength(65_536)] public string? Notes { get; init; }

        public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
        {
            if (!ValidDate(Dob))
                yield return new("Use yyyy-MM-dd for date of birth.", new[] { nameof(Dob) });
            if (!ValidDate(Dod))
                yield return new("Use yyyy-MM-dd for date of passing.", new[] { nameof(Dod) });
            if (Partnerships is not null)
            {
                foreach (var p in Partnerships)
                {
                    if (!ValidDate(p.StartDate))
                        yield return new("Use yyyy-MM-dd for partnership start date.", new[] { nameof(Partnerships) });
                    if (!ValidDate(p.EndDate))
                        yield return new("Use yyyy-MM-dd for partnership end date.", new[] { nameof(Partnerships) });
                }
            }
        }

        private static bool ValidDate(string? value) => string.IsNullOrEmpty(value) ||
            DateOnly.TryParseExact(value, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _);
    }

    public sealed record PartnerDetailsInput
    {
        public JsonElement? PartnerId { get; init; }
        [RegularExpression("Married|Partner|Divorced|Widowed")] public string? RelationshipType { get; init; }
        public string? StartDate { get; init; }
        public string? EndDate { get; init; }
        public bool? IsCurrent { get; init; }
    }

    public sealed record TreeInput
    {
        [Required, StringLength(150)] public required string TreeName { get; init; }
        [StringLength(500)] public string? Description { get; init; }
        public Guid? SpaceId { get; init; }
        [Range(1, int.MaxValue)] public int? DefaultRootMemberId { get; init; }
        public bool IsPublic { get; init; }
    }

    public sealed record TreeCommunityLinksInput
    {
        [JsonPropertyName("whatsappGroupUrl"), StringLength(400)] public string? WhatsAppGroupUrl { get; init; }
        [JsonPropertyName("telegramGroupUrl"), StringLength(400)] public string? TelegramGroupUrl { get; init; }
    }

    public sealed record MemberInviteInput
    {
        [Required, RegularExpression("Self|Behalf")] public required string ProfileScope { get; init; }
        [StringLength(150)] public string? Email { get; init; }
        [StringLength(32), RegularExpression(@"^[A-Za-z0-9-]+$")] public string? ReferNo { get; init; }
    }

    public sealed record SendInviteEmailInput
    {
        [StringLength(150)] public string? Email { get; init; }
        [StringLength(32), RegularExpression(@"^[A-Za-z0-9-]+$")] public string? ReferNo { get; init; }
    }

    private static bool TryParseDataUrl(string dataUrl, out string contentType, out byte[] bytes)
    {
        contentType = string.Empty;
        bytes = Array.Empty<byte>();
        if (string.IsNullOrWhiteSpace(dataUrl) || !dataUrl.StartsWith("data:image/", StringComparison.OrdinalIgnoreCase))
            return false;

        var commaIndex = dataUrl.IndexOf(',');
        if (commaIndex < 0) return false;

        var header = dataUrl[5..commaIndex];
        var semiIndex = header.IndexOf(';');
        if (semiIndex < 0 || !header[(semiIndex + 1)..].Equals("base64", StringComparison.OrdinalIgnoreCase))
            return false;

        var mime = header[..semiIndex].Trim().ToLowerInvariant();
        if (mime is not ("image/jpeg" or "image/jpg" or "image/png" or "image/webp"))
            return false;

        try
        {
            var decoded = Convert.FromBase64String(dataUrl[(commaIndex + 1)..]);
            if (decoded.Length == 0 || decoded.Length > 750_000)
                return false;
            contentType = mime == "image/jpg" ? "image/jpeg" : mime;
            bytes = decoded;
            return true;
        }
        catch (FormatException)
        {
            return false;
        }
    }

    public sealed record MemberLocationInput
    {
        [Range(-90, 90)] public decimal? CurrentLat { get; init; }
        [Range(-180, 180)] public decimal? CurrentLng { get; init; }
        [StringLength(200)] public string? CurrentLabel { get; init; }
        [Range(-90, 90)] public decimal? ResidenceLat { get; init; }
        [Range(-180, 180)] public decimal? ResidenceLng { get; init; }
        [StringLength(200)] public string? ResidenceLabel { get; init; }
    }

    public sealed record MemberPlaceItemInput
    {
        [Required, StringLength(80)] public required string PlaceLabel { get; init; }
        [Range(-90, 90)] public decimal Latitude { get; init; }
        [Range(-180, 180)] public decimal Longitude { get; init; }
        [StringLength(200)] public string? Notes { get; init; }
    }

    public sealed record MemberPlacesUpdateInput
    {
        [Required] public required MemberPlaceItemInput[] Places { get; init; }
    }

    public sealed record MemberPhotoUploadInput
    {
        [Required, StringLength(1_100_000)] public required string DataUrl { get; init; }
    }

    public sealed record MemberApprovalInput
    {
        [StringLength(250)] public string? ValidationNote { get; init; }
    }

    public sealed class MemberAttachmentUploadInput
    {
        [Required] public required IFormFile File { get; init; }
        [StringLength(120)] public string? Title { get; init; }
        [RegularExpression("Photo|Document|Certificate|Story")] public string? Category { get; init; }
        [StringLength(300)] public string? Notes { get; init; }
    }

    private static string? DetectAttachmentContentType(ReadOnlySpan<byte> bytes)
    {
        if (bytes.Length >= 5 && bytes.StartsWith("%PDF-"u8))
            return "application/pdf";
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
}
