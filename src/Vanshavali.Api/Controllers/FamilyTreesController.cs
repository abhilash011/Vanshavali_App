using System.ComponentModel.DataAnnotations;
using System.Globalization;
using System.Security.Claims;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Vanshavali.Infrastructure.Persistence;
using static Vanshavali.Infrastructure.Persistence.StoredProcedureDatabase;

namespace Vanshavali.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/v1/family-trees")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class FamilyTreesController(FamilyProcedureStore store) : ControllerBase
{
    private static readonly JsonSerializerOptions PayloadOptions = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull
    };

    private int ActorId => int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!, CultureInfo.InvariantCulture);

    [HttpGet]
    public async Task<IActionResult> Trees(CancellationToken cancellationToken) =>
        Ok(await store.ListTreesAsync(ActorId, cancellationToken));

    [HttpGet("{treeId:int:min(1)}/members")]
    public Task<IActionResult> Members(int treeId, CancellationToken cancellationToken) =>
        Execute(treeId, "GET_ALL_JSON", cancellationToken);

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

    [HttpPost("{treeId:int:min(1)}/members")]
    [RequestSizeLimit(350_000)]
    public Task<IActionResult> Create(int treeId, MemberInput member, CancellationToken cancellationToken) =>
        Save(treeId, null, member, cancellationToken);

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
                >= 50001 and <= 50014 => Invalid("The database rejected the member operation. Check the supplied values."),
                _ => Problem(statusCode: 500, title: "The member operation could not be completed.")
            };
        }
        if (action == "CREATE_JSON" && result.TryGetProperty("data", out var data) &&
            data.TryGetProperty("id", out var createdId))
            return CreatedAtAction(nameof(Member), new { treeId, memberId = createdId.GetString() }, result);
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
        }

        private static bool ValidDate(string? value) => string.IsNullOrEmpty(value) ||
            DateOnly.TryParseExact(value, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _);
    }
}
