using System.Data;
using System.Globalization;
using System.Security.Cryptography;
using Microsoft.Data.SqlClient;
using static Vanshavali.Infrastructure.Persistence.StoredProcedureDatabase;

namespace Vanshavali.Infrastructure.Persistence;

public sealed class MemberProfileExtrasStore(StoredProcedureDatabase database)
{
    public sealed record MemberInvitationDto(
        int MemberId,
        string ReferNo,
        string ProfileScope,
        string Email,
        string Status,
        DateTime CreatedAtUtc,
        DateTime? ValidatedAtUtc);

    public sealed record MemberLocationDto(
        int MemberId,
        decimal? CurrentLat,
        decimal? CurrentLng,
        string? CurrentLabel,
        decimal? ResidenceLat,
        decimal? ResidenceLng,
        string? ResidenceLabel,
        DateTime UpdatedAtUtc);

    public sealed record MemberPlaceDto(
        int PlaceId,
        int MemberId,
        string PlaceLabel,
        decimal Latitude,
        decimal Longitude,
        string? Notes,
        DateTime UpdatedAtUtc);

    public sealed record MemberPlaceInput(
        string PlaceLabel,
        decimal Latitude,
        decimal Longitude,
        string? Notes);

    public sealed record MemberPhotoData(string ContentType, byte[] PhotoBytes);

    public sealed record MemberApprovalDto(
        int ApprovalId,
        int MemberId,
        int ApprovedByUserId,
        string ApproverUsername,
        string ApproverName,
        string? ValidationNote,
        DateTime ApprovedAtUtc);

    public sealed record TreeMetadataDto(
        IReadOnlyList<MemberInvitationDto> Invitations,
        IReadOnlyList<MemberLocationDto> Locations,
        IReadOnlyList<MemberPlaceDto> Places,
        IReadOnlyList<int> CreatedMemberIds,
        IReadOnlyList<MemberApprovalDto> Approvals);

    public sealed record InviteLookupDto(
        string ReferNo,
        int TreeId,
        string TreeName,
        int MemberId,
        string MemberName,
        string Gender,
        string Dob,
        string BloodGroup,
        string Occupation,
        string Birthplace,
        string City,
        string Phone,
        string Email,
        string Notes,
        string Status);

    public sealed record InviteCompleteProfile(
        string FullName,
        string Email,
        string? Phone,
        string? Gender,
        string? Dob,
        string? BloodGroup,
        string? Occupation,
        string? Birthplace,
        string? City,
        string? Notes);

    public sealed record StoreResult<T>(T? Value, int? Status = null, string? Message = null);

    public async Task<StoreResult<TreeMetadataDto>> ReadTreeMetadataAsync(
        int userId, int treeId, CancellationToken cancellationToken)
    {
        await using var connection = await database.OpenAsync(cancellationToken);
        var access = await GetTreeAccessAsync(connection, treeId, userId, cancellationToken, includeGlobalAdmins: true);
        if (access is null)
            return new(null, 404, "Family tree not found.");
        if (!access.HasMemberScope)
            return new(new TreeMetadataDto([], [], [], [], []));

        const string sql = """
            SELECT i.MemberId, i.ReferNo, i.ProfileScope, i.Email, i.Status, i.CreatedAtUtc, i.ValidatedAtUtc
            FROM dbo.MemberInvitations i
            INNER JOIN dbo.FamilyMembers m ON m.MemberId = i.MemberId AND m.TreeId = @TreeId AND m.IsDeleted = 0
            WHERE i.TreeId = @TreeId;

            SELECT l.MemberId, l.CurrentLat, l.CurrentLng, l.CurrentLabel,
                   l.ResidenceLat, l.ResidenceLng, l.ResidenceLabel, l.UpdatedAtUtc
            FROM dbo.MemberLocations l
            INNER JOIN dbo.FamilyMembers m ON m.MemberId = l.MemberId AND m.TreeId = @TreeId AND m.IsDeleted = 0;

            SELECT p.PlaceId, p.MemberId, p.PlaceLabel, p.Latitude, p.Longitude, p.Notes, p.UpdatedAtUtc
            FROM dbo.MemberLocationPlaces p
            INNER JOIN dbo.FamilyMembers m ON m.MemberId = p.MemberId AND m.TreeId = @TreeId AND m.IsDeleted = 0
            WHERE p.TreeId = @TreeId
            ORDER BY p.PlaceId;

            SELECT m.MemberId
            FROM dbo.FamilyMembers m
            WHERE m.TreeId = @TreeId AND m.CreatedByUserId = @UserId AND m.IsDeleted = 0
            ORDER BY m.MemberId;

            SELECT a.ApprovalId, a.MemberId, a.ApprovedByUserId, u.Username, u.FullName, a.ValidationNote, a.ApprovedAtUtc
            FROM dbo.MemberApprovals a
            INNER JOIN dbo.FamilyMembers m ON m.MemberId = a.MemberId AND m.TreeId = @TreeId AND m.IsDeleted = 0
            INNER JOIN dbo.Users u ON u.UserId = a.ApprovedByUserId AND u.IsActive = 1
            WHERE a.TreeId = @TreeId
            ORDER BY a.ApprovedAtUtc DESC, a.ApprovalId DESC;
            """;

        await using var command = Query(connection, null, sql, Number("@TreeId", treeId), Number("@UserId", userId));
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);

        var invitations = new List<MemberInvitationDto>();
        while (await reader.ReadAsync(cancellationToken))
        {
            invitations.Add(new(
                reader.GetInt32(0),
                reader.GetString(1),
                reader.GetString(2),
                reader.GetString(3),
                reader.GetString(4),
                reader.GetDateTime(5),
                reader.IsDBNull(6) ? null : reader.GetDateTime(6)));
        }

        await reader.NextResultAsync(cancellationToken);
        var locations = new List<MemberLocationDto>();
        while (await reader.ReadAsync(cancellationToken))
        {
            locations.Add(new(
                reader.GetInt32(0),
                reader.IsDBNull(1) ? null : reader.GetDecimal(1),
                reader.IsDBNull(2) ? null : reader.GetDecimal(2),
                reader.IsDBNull(3) ? null : reader.GetString(3),
                reader.IsDBNull(4) ? null : reader.GetDecimal(4),
                reader.IsDBNull(5) ? null : reader.GetDecimal(5),
                reader.IsDBNull(6) ? null : reader.GetString(6),
                reader.GetDateTime(7)));
        }

        await reader.NextResultAsync(cancellationToken);
        var places = new List<MemberPlaceDto>();
        while (await reader.ReadAsync(cancellationToken))
        {
            places.Add(new(
                reader.GetInt32(0),
                reader.GetInt32(1),
                reader.GetString(2),
                reader.GetDecimal(3),
                reader.GetDecimal(4),
                reader.IsDBNull(5) ? null : reader.GetString(5),
                reader.GetDateTime(6)));
        }

        await reader.NextResultAsync(cancellationToken);
        var createdMemberIds = new List<int>();
        while (await reader.ReadAsync(cancellationToken))
        {
            createdMemberIds.Add(reader.GetInt32(0));
        }

        await reader.NextResultAsync(cancellationToken);
        var approvals = new List<MemberApprovalDto>();
        while (await reader.ReadAsync(cancellationToken))
        {
            approvals.Add(new(
                reader.GetInt32(0),
                reader.GetInt32(1),
                reader.GetInt32(2),
                reader.GetString(3),
                reader.GetString(4),
                reader.IsDBNull(5) ? null : reader.GetString(5),
                reader.GetDateTime(6)));
        }

        return new(new(invitations, locations, places, createdMemberIds, approvals));
    }

    public async Task<StoreResult<MemberInvitationDto>> UpsertInvitationAsync(
        int userId, int treeId, int memberId, string profileScope, string email, string? requestedReferNo,
        CancellationToken cancellationToken)
    {
        await using var connection = await database.OpenAsync(cancellationToken);
        await using var transaction = (SqlTransaction)await connection.BeginTransactionAsync(IsolationLevel.ReadCommitted, cancellationToken);

        var writeError = await CheckMemberWriteAccessAsync(connection, transaction, treeId, memberId, userId, cancellationToken);
        if (writeError is { } err)
            return new(null, err.Status, err.Message);

        var normalizedScope = string.Equals(profileScope, "Behalf", StringComparison.OrdinalIgnoreCase)
            ? "Behalf"
            : "Self";
        var normalizedEmail = email.Trim();
        var status = normalizedScope == "Self" ? "Validated" : "Pending";

        string referNo;
        if (!string.IsNullOrWhiteSpace(requestedReferNo))
        {
            referNo = requestedReferNo.Trim().ToUpperInvariant();
        }
        else
        {
            const string existingSql = "SELECT ReferNo FROM dbo.MemberInvitations WHERE MemberId = @MemberId;";
            await using var existingCmd = Query(connection, transaction, existingSql, Number("@MemberId", memberId));
            var existing = await existingCmd.ExecuteScalarAsync(cancellationToken) as string;
            referNo = !string.IsNullOrWhiteSpace(existing) && normalizedScope == "Behalf"
                ? existing
                : GenerateReferNo(memberId);
        }

        const string conflictSql = "SELECT 1 FROM dbo.MemberInvitations WHERE ReferNo = @ReferNo AND MemberId <> @MemberId;";
        await using var conflictCmd = Query(connection, transaction, conflictSql,
            Text("@ReferNo", 32, referNo), Number("@MemberId", memberId));
        if (await conflictCmd.ExecuteScalarAsync(cancellationToken) is not null)
            return new(null, 409, "That referral number is already assigned to another member.");

        const string upsertSql = """
            UPDATE dbo.FamilyMembers
            SET Email = NULLIF(@Email, N''), UpdatedAtUtc = SYSUTCDATETIME()
            WHERE MemberId = @MemberId AND TreeId = @TreeId AND IsDeleted = 0;

            MERGE dbo.MemberInvitations AS tgt
            USING (SELECT @MemberId AS MemberId) AS src
               ON tgt.MemberId = src.MemberId
            WHEN MATCHED THEN
                UPDATE SET
                    TreeId = @TreeId,
                    ReferNo = @ReferNo,
                    ProfileScope = @ProfileScope,
                    Email = @Email,
                    Status = @Status,
                    InvitedByUserId = @UserId,
                    AcceptedByUserId = CASE WHEN @Status = N'Validated' THEN @UserId ELSE NULL END,
                    ValidatedAtUtc = CASE WHEN @Status = N'Validated' THEN SYSUTCDATETIME() ELSE NULL END
            WHEN NOT MATCHED THEN
                INSERT (TreeId, MemberId, ReferNo, ProfileScope, Email, Status, InvitedByUserId, AcceptedByUserId, ValidatedAtUtc)
                VALUES (
                    @TreeId, @MemberId, @ReferNo, @ProfileScope, @Email, @Status, @UserId,
                    CASE WHEN @Status = N'Validated' THEN @UserId ELSE NULL END,
                    CASE WHEN @Status = N'Validated' THEN SYSUTCDATETIME() ELSE NULL END
                )
            OUTPUT INSERTED.MemberId, INSERTED.ReferNo, INSERTED.ProfileScope, INSERTED.Email,
                   INSERTED.Status, INSERTED.CreatedAtUtc, INSERTED.ValidatedAtUtc;
            """;

        await using var cmd = Query(connection, transaction, upsertSql,
            Number("@TreeId", treeId),
            Number("@MemberId", memberId),
            Text("@ReferNo", 32, referNo),
            Text("@ProfileScope", 20, normalizedScope),
            Text("@Email", 150, normalizedEmail),
            Text("@Status", 20, status),
            Number("@UserId", userId));

        await using var reader = await cmd.ExecuteReaderAsync(cancellationToken);
        if (!await reader.ReadAsync(cancellationToken))
            return new(null, 500, "Could not save member invitation.");

        var dto = ReadInvitationDto(reader);

        await reader.DisposeAsync();
        await transaction.CommitAsync(cancellationToken);
        return new(dto);
    }

    public async Task<StoreResult<MemberInvitationDto>> EnsurePendingInviteForEmailAsync(
        int userId, int treeId, int memberId, string? overrideEmail, string? requestedReferNo,
        CancellationToken cancellationToken)
    {
        await using var connection = await database.OpenAsync(cancellationToken);
        await using var transaction = (SqlTransaction)await connection.BeginTransactionAsync(IsolationLevel.ReadCommitted, cancellationToken);

        var writeError = await CheckMemberWriteAccessAsync(connection, transaction, treeId, memberId, userId, cancellationToken);
        if (writeError is { } err)
            return new(null, err.Status, err.Message);

        const string readSql = """
            SELECT m.Email, i.ReferNo, i.Email, i.Status
            FROM dbo.FamilyMembers m
            LEFT JOIN dbo.MemberInvitations i ON i.MemberId = m.MemberId
            WHERE m.MemberId = @MemberId AND m.TreeId = @TreeId AND m.IsDeleted = 0;
            """;

        await using var readCmd = Query(connection, transaction, readSql,
            Number("@MemberId", memberId), Number("@TreeId", treeId));
        string? memberEmail;
        string? existingReferNo;
        string? existingInviteEmail;
        string? existingStatus;

        await using (var readReader = await readCmd.ExecuteReaderAsync(cancellationToken))
        {
            if (!await readReader.ReadAsync(cancellationToken))
                return new(null, 404, "Family member not found.");

            memberEmail = readReader.IsDBNull(0) ? null : readReader.GetString(0);
            existingReferNo = readReader.IsDBNull(1) ? null : readReader.GetString(1);
            existingInviteEmail = readReader.IsDBNull(2) ? null : readReader.GetString(2);
            existingStatus = readReader.IsDBNull(3) ? null : readReader.GetString(3);
        }

        if (string.Equals(existingStatus, "Validated", StringComparison.OrdinalIgnoreCase))
            return new(null, 400, "This member has already validated their account.");

        var resolvedEmail = !string.IsNullOrWhiteSpace(overrideEmail)
            ? overrideEmail.Trim()
            : !string.IsNullOrWhiteSpace(existingInviteEmail)
                ? existingInviteEmail.Trim()
                : (memberEmail ?? string.Empty).Trim();

        if (string.IsNullOrWhiteSpace(resolvedEmail))
            return new(null, 400, "Add an email address for this member before sending an email notification.");

        var referNo = !string.IsNullOrWhiteSpace(existingReferNo)
            ? existingReferNo
            : !string.IsNullOrWhiteSpace(requestedReferNo)
                ? requestedReferNo.Trim().ToUpperInvariant()
                : GenerateReferNo(memberId);

        const string conflictSql = "SELECT 1 FROM dbo.MemberInvitations WHERE ReferNo = @ReferNo AND MemberId <> @MemberId;";
        await using var conflictCmd = Query(connection, transaction, conflictSql,
            Text("@ReferNo", 32, referNo), Number("@MemberId", memberId));
        if (await conflictCmd.ExecuteScalarAsync(cancellationToken) is not null)
            return new(null, 409, "That referral number is already assigned to another member.");

        const string saveSql = """
            UPDATE dbo.FamilyMembers
            SET Email = @Email, UpdatedAtUtc = SYSUTCDATETIME()
            WHERE MemberId = @MemberId AND TreeId = @TreeId AND IsDeleted = 0;

            MERGE dbo.MemberInvitations AS tgt
            USING (SELECT @MemberId AS MemberId) AS src
               ON tgt.MemberId = src.MemberId
            WHEN MATCHED THEN
                UPDATE SET
                    TreeId = @TreeId,
                    ReferNo = @ReferNo,
                    ProfileScope = N'Behalf',
                    Email = @Email,
                    Status = N'Pending',
                    InvitedByUserId = @UserId
            WHEN NOT MATCHED THEN
                INSERT (TreeId, MemberId, ReferNo, ProfileScope, Email, Status, InvitedByUserId)
                VALUES (@TreeId, @MemberId, @ReferNo, N'Behalf', @Email, N'Pending', @UserId)
            OUTPUT INSERTED.MemberId, INSERTED.ReferNo, INSERTED.ProfileScope, INSERTED.Email,
                   INSERTED.Status, INSERTED.CreatedAtUtc, INSERTED.ValidatedAtUtc;
            """;

        await using var saveCmd = Query(connection, transaction, saveSql,
            Number("@TreeId", treeId),
            Number("@MemberId", memberId),
            Text("@ReferNo", 32, referNo),
            Text("@Email", 150, resolvedEmail),
            Number("@UserId", userId));

        await using var saveReader = await saveCmd.ExecuteReaderAsync(cancellationToken);
        if (!await saveReader.ReadAsync(cancellationToken))
            return new(null, 500, "Could not prepare member invitation for email delivery.");

        var dto = ReadInvitationDto(saveReader);
        await saveReader.DisposeAsync();
        await transaction.CommitAsync(cancellationToken);
        return new(dto);
    }

    private static MemberInvitationDto ReadInvitationDto(SqlDataReader reader) => new(
        reader.GetInt32(0),
        reader.GetString(1),
        reader.GetString(2),
        reader.GetString(3),
        reader.GetString(4),
        reader.GetDateTime(5),
        reader.IsDBNull(6) ? null : reader.GetDateTime(6));

    public async Task<StoreResult<MemberLocationDto>> UpsertLocationAsync(
        int userId, int treeId, int memberId,
        decimal? currentLat, decimal? currentLng, string? currentLabel,
        decimal? residenceLat, decimal? residenceLng, string? residenceLabel,
        CancellationToken cancellationToken)
    {
        await using var connection = await database.OpenAsync(cancellationToken);
        await using var transaction = (SqlTransaction)await connection.BeginTransactionAsync(IsolationLevel.ReadCommitted, cancellationToken);

        var writeError = await CheckMemberWriteAccessAsync(connection, transaction, treeId, memberId, userId, cancellationToken);
        if (writeError is { } err)
            return new(null, err.Status, err.Message);

        const string sql = """
            MERGE dbo.MemberLocations AS tgt
            USING (SELECT @MemberId AS MemberId) AS src
               ON tgt.MemberId = src.MemberId
            WHEN MATCHED THEN
                UPDATE SET
                    CurrentLat = @CurrentLat,
                    CurrentLng = @CurrentLng,
                    CurrentLabel = @CurrentLabel,
                    ResidenceLat = @ResidenceLat,
                    ResidenceLng = @ResidenceLng,
                    ResidenceLabel = @ResidenceLabel,
                    UpdatedAtUtc = SYSUTCDATETIME()
            WHEN NOT MATCHED THEN
                INSERT (MemberId, CurrentLat, CurrentLng, CurrentLabel, ResidenceLat, ResidenceLng, ResidenceLabel)
                VALUES (@MemberId, @CurrentLat, @CurrentLng, @CurrentLabel, @ResidenceLat, @ResidenceLng, @ResidenceLabel)
            OUTPUT INSERTED.MemberId, INSERTED.CurrentLat, INSERTED.CurrentLng, INSERTED.CurrentLabel,
                   INSERTED.ResidenceLat, INSERTED.ResidenceLng, INSERTED.ResidenceLabel, INSERTED.UpdatedAtUtc;
            """;

        await using var cmd = Query(connection, transaction, sql,
            Number("@MemberId", memberId),
            Coord("@CurrentLat", currentLat),
            Coord("@CurrentLng", currentLng),
            Text("@CurrentLabel", 200, NullIfBlank(currentLabel)),
            Coord("@ResidenceLat", residenceLat),
            Coord("@ResidenceLng", residenceLng),
            Text("@ResidenceLabel", 200, NullIfBlank(residenceLabel)));

        await using var reader = await cmd.ExecuteReaderAsync(cancellationToken);
        if (!await reader.ReadAsync(cancellationToken))
            return new(null, 500, "Could not save member location.");

        var dto = new MemberLocationDto(
            reader.GetInt32(0),
            reader.IsDBNull(1) ? null : reader.GetDecimal(1),
            reader.IsDBNull(2) ? null : reader.GetDecimal(2),
            reader.IsDBNull(3) ? null : reader.GetString(3),
            reader.IsDBNull(4) ? null : reader.GetDecimal(4),
            reader.IsDBNull(5) ? null : reader.GetDecimal(5),
            reader.IsDBNull(6) ? null : reader.GetString(6),
            reader.GetDateTime(7));

        await reader.DisposeAsync();
        await transaction.CommitAsync(cancellationToken);
        return new(dto);
    }

    public async Task<StoreResult<IReadOnlyList<MemberPlaceDto>>> ReplaceMemberPlacesAsync(
        int userId, int treeId, int memberId, IReadOnlyList<MemberPlaceInput> places,
        CancellationToken cancellationToken)
    {
        await using var connection = await database.OpenAsync(cancellationToken);
        await using var transaction = (SqlTransaction)await connection.BeginTransactionAsync(IsolationLevel.ReadCommitted, cancellationToken);

        var writeError = await CheckMemberWriteAccessAsync(connection, transaction, treeId, memberId, userId, cancellationToken);
        if (writeError is { } err)
            return new(null, err.Status, err.Message);

        const string deleteSql = "DELETE FROM dbo.MemberLocationPlaces WHERE TreeId = @TreeId AND MemberId = @MemberId;";
        await using (var del = Query(connection, transaction, deleteSql, Number("@TreeId", treeId), Number("@MemberId", memberId)))
        {
            await del.ExecuteNonQueryAsync(cancellationToken);
        }

        var saved = new List<MemberPlaceDto>(places.Count);
        const string insertSql = """
            INSERT INTO dbo.MemberLocationPlaces (TreeId, MemberId, PlaceLabel, Latitude, Longitude, Notes)
            OUTPUT INSERTED.PlaceId, INSERTED.MemberId, INSERTED.PlaceLabel, INSERTED.Latitude, INSERTED.Longitude, INSERTED.Notes, INSERTED.UpdatedAtUtc
            VALUES (@TreeId, @MemberId, @PlaceLabel, @Latitude, @Longitude, @Notes);
            """;

        foreach (var place in places)
        {
            await using var ins = Query(connection, transaction, insertSql,
                Number("@TreeId", treeId),
                Number("@MemberId", memberId),
                Text("@PlaceLabel", 80, place.PlaceLabel.Trim()),
                Coord("@Latitude", place.Latitude),
                Coord("@Longitude", place.Longitude),
                Text("@Notes", 200, NullIfBlank(place.Notes)));

            await using var r = await ins.ExecuteReaderAsync(cancellationToken);
            if (await r.ReadAsync(cancellationToken))
            {
                saved.Add(new(
                    r.GetInt32(0),
                    r.GetInt32(1),
                    r.GetString(2),
                    r.GetDecimal(3),
                    r.GetDecimal(4),
                    r.IsDBNull(5) ? null : r.GetString(5),
                    r.GetDateTime(6)));
            }
        }

        await transaction.CommitAsync(cancellationToken);
        return new(saved);
    }

    public async Task<StoreResult<string>> SaveMemberPhotoAsync(
        int userId, int treeId, int memberId, string contentType, byte[] photoBytes,
        CancellationToken cancellationToken)
    {
        await using var connection = await database.OpenAsync(cancellationToken);
        await using var transaction = (SqlTransaction)await connection.BeginTransactionAsync(IsolationLevel.ReadCommitted, cancellationToken);

        var writeError = await CheckMemberWriteAccessAsync(connection, transaction, treeId, memberId, userId, cancellationToken);
        if (writeError is { } err)
            return new(null, err.Status, err.Message);

        var version = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        var photoUrl = string.Create(CultureInfo.InvariantCulture,
            $"/api/v1/family-trees/{treeId}/members/{memberId}/photo?v={version}");

        const string sql = """
            MERGE dbo.MemberPhotos AS tgt
            USING (SELECT @MemberId AS MemberId) AS src
               ON tgt.MemberId = src.MemberId
            WHEN MATCHED THEN
                UPDATE SET
                    TreeId = @TreeId,
                    ContentType = @ContentType,
                    PhotoBytes = @PhotoBytes,
                    UpdatedAtUtc = SYSUTCDATETIME()
            WHEN NOT MATCHED THEN
                INSERT (MemberId, TreeId, ContentType, PhotoBytes)
                VALUES (@MemberId, @TreeId, @ContentType, @PhotoBytes);

            UPDATE dbo.FamilyMembers
            SET PhotoUrl = @PhotoUrl, UpdatedAtUtc = SYSUTCDATETIME()
            WHERE MemberId = @MemberId AND TreeId = @TreeId AND IsDeleted = 0;
            """;

        var bytesParam = new SqlParameter("@PhotoBytes", SqlDbType.VarBinary, -1) { Value = photoBytes };
        await using var cmd = Query(connection, transaction, sql,
            Number("@MemberId", memberId),
            Number("@TreeId", treeId),
            Text("@ContentType", 60, contentType),
            bytesParam,
            Text("@PhotoUrl", 500, photoUrl));

        await cmd.ExecuteNonQueryAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return new(photoUrl);
    }

    public async Task<StoreResult<MemberPhotoData>> ReadMemberPhotoAsync(
        int userId, int treeId, int memberId, CancellationToken cancellationToken)
    {
        await using var connection = await database.OpenAsync(cancellationToken);
        var access = await GetTreeAccessAsync(connection, treeId, userId, cancellationToken, includeGlobalAdmins: true);
        if (access is null)
            return new(null, 404, "Family tree not found.");

        const string sql = """
            SELECT p.ContentType, p.PhotoBytes
            FROM dbo.MemberPhotos p
            INNER JOIN dbo.FamilyMembers m ON m.MemberId = p.MemberId AND m.TreeId = @TreeId AND m.IsDeleted = 0
            WHERE p.MemberId = @MemberId AND p.TreeId = @TreeId;
            """;
        await using var cmd = Query(connection, null, sql, Number("@MemberId", memberId), Number("@TreeId", treeId));
        await using var reader = await cmd.ExecuteReaderAsync(cancellationToken);
        if (!await reader.ReadAsync(cancellationToken))
            return new(null, 404, "Photo not found.");

        return new(new(reader.GetString(0), (byte[])reader[1]));
    }

    public async Task<InviteLookupDto?> LookupInviteByReferNoAsync(string referNo, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(referNo)) return null;
        await using var connection = await database.OpenAsync(cancellationToken);
        const string sql = """
            SELECT i.ReferNo, i.TreeId, t.TreeName, i.MemberId, m.FullName,
                   ISNULL(m.Gender, N'male'),
                   ISNULL(CONVERT(VARCHAR(10), m.DateOfBirth, 23), N''),
                   ISNULL(m.BloodGroup, N''),
                   ISNULL(m.Occupation, N''),
                   ISNULL(m.Birthplace, N''),
                   ISNULL(m.City, N''),
                   ISNULL(m.Phone, N''),
                   i.Email,
                   ISNULL(m.Notes, N''),
                   i.Status
            FROM dbo.MemberInvitations i
            INNER JOIN dbo.FamilyMembers m ON m.MemberId = i.MemberId AND m.IsDeleted = 0
            INNER JOIN dbo.FamilyTrees t ON t.TreeId = i.TreeId
            WHERE i.ReferNo = @ReferNo;
            """;
        await using var cmd = Query(connection, null, sql, Text("@ReferNo", 32, referNo.Trim().ToUpperInvariant()));
        await using var reader = await cmd.ExecuteReaderAsync(cancellationToken);
        if (!await reader.ReadAsync(cancellationToken)) return null;
        return new(
            reader.GetString(0),
            reader.GetInt32(1),
            reader.GetString(2),
            reader.GetInt32(3),
            reader.GetString(4),
            reader.GetString(5),
            reader.GetString(6),
            reader.GetString(7),
            reader.GetString(8),
            reader.GetString(9),
            reader.GetString(10),
            reader.GetString(11),
            reader.GetString(12),
            reader.GetString(13),
            reader.GetString(14));
    }

    public async Task<string?> ResolveUsernameByReferNoAsync(string identifier, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(identifier)) return null;
        await using var connection = await database.OpenAsync(cancellationToken);
        const string sql = """
            SELECT TOP (1) u.Username
            FROM dbo.MemberInvitations i
            INNER JOIN dbo.Users u ON u.UserId = i.AcceptedByUserId AND u.IsActive = 1
            WHERE i.ReferNo = @ReferNo AND i.Status = N'Validated';
            """;
        await using var cmd = Query(connection, null, sql, Text("@ReferNo", 32, identifier.Trim().ToUpperInvariant()));
        return await cmd.ExecuteScalarAsync(cancellationToken) as string;
    }

    public async Task<StoreResult<MemberInvitationDto>> CompleteInviteAfterRegisterAsync(
        string referNo, int userId, InviteCompleteProfile profile, CancellationToken cancellationToken)
    {
        await using var connection = await database.OpenAsync(cancellationToken);
        await using var transaction = (SqlTransaction)await connection.BeginTransactionAsync(IsolationLevel.ReadCommitted, cancellationToken);

        const string findSql = """
            SELECT i.MemberId, i.Status
            FROM dbo.MemberInvitations i
            INNER JOIN dbo.FamilyMembers m ON m.MemberId = i.MemberId AND m.IsDeleted = 0
            WHERE i.ReferNo = @ReferNo;
            """;
        await using var findCmd = Query(connection, transaction, findSql, Text("@ReferNo", 32, referNo.Trim().ToUpperInvariant()));
        int memberId;
        string currentStatus;
        await using (var r = await findCmd.ExecuteReaderAsync(cancellationToken))
        {
            if (!await r.ReadAsync(cancellationToken))
                return new(null, 404, "Referral number was not found.");
            memberId = r.GetInt32(0);
            currentStatus = r.GetString(1);
        }

        if (currentStatus == "Validated")
            return new(null, 409, "This referral invitation has already been validated.");

        DateTime? parsedDob = DateTime.TryParseExact(profile.Dob?.Trim(), "yyyy-MM-dd",
            CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d : null;
        var normalizedGender = profile.Gender?.Trim().ToLowerInvariant() is "male" or "female" or "other"
            ? profile.Gender.Trim().ToLowerInvariant()
            : null;

        const string completeSql = """
            UPDATE dbo.Users
            SET LinkedMemberId = COALESCE(LinkedMemberId, @MemberId),
                FullName = @FullName,
                Email = @Email,
                UpdatedAtUtc = SYSUTCDATETIME()
            WHERE UserId = @UserId;

            UPDATE dbo.FamilyMembers
            SET FullName    = @FullName,
                Email       = @Email,
                Phone       = COALESCE(@Phone, Phone),
                Gender      = COALESCE(@Gender, Gender),
                DateOfBirth = COALESCE(@Dob, DateOfBirth),
                BloodGroup  = COALESCE(@BloodGroup, BloodGroup),
                Occupation  = COALESCE(@Occupation, Occupation),
                Birthplace  = COALESCE(@Birthplace, Birthplace),
                City        = COALESCE(@City, City),
                Notes       = COALESCE(@Notes, Notes),
                UpdatedAtUtc = SYSUTCDATETIME()
            WHERE MemberId = @MemberId AND IsDeleted = 0;

            UPDATE dbo.MemberInvitations
            SET Email = @Email,
                Status = N'Validated',
                AcceptedByUserId = @UserId,
                ValidatedAtUtc = SYSUTCDATETIME()
            OUTPUT INSERTED.MemberId, INSERTED.ReferNo, INSERTED.ProfileScope, INSERTED.Email,
                   INSERTED.Status, INSERTED.CreatedAtUtc, INSERTED.ValidatedAtUtc
            WHERE ReferNo = @ReferNo;
            """;

        await using var completeCmd = Query(connection, transaction, completeSql,
            Number("@MemberId", memberId),
            Number("@UserId", userId),
            Text("@FullName", 150, profile.FullName.Trim()),
            Text("@Email", 150, profile.Email.Trim()),
            Text("@Phone", 30, NullIfBlank(profile.Phone)),
            Text("@Gender", 10, normalizedGender),
            new SqlParameter("@Dob", SqlDbType.Date) { Value = parsedDob is { } dobVal ? dobVal : DBNull.Value },
            Text("@BloodGroup", 10, NullIfBlank(profile.BloodGroup)),
            Text("@Occupation", 120, NullIfBlank(profile.Occupation)),
            Text("@Birthplace", 150, NullIfBlank(profile.Birthplace)),
            Text("@City", 150, NullIfBlank(profile.City)),
            Text("@Notes", -1, NullIfBlank(profile.Notes)),
            Text("@ReferNo", 32, referNo.Trim().ToUpperInvariant()));

        await using var outReader = await completeCmd.ExecuteReaderAsync(cancellationToken);
        if (!await outReader.ReadAsync(cancellationToken))
            return new(null, 500, "Could not validate invitation.");

        var dto = new MemberInvitationDto(
            outReader.GetInt32(0),
            outReader.GetString(1),
            outReader.GetString(2),
            outReader.GetString(3),
            outReader.GetString(4),
            outReader.GetDateTime(5),
            outReader.IsDBNull(6) ? null : outReader.GetDateTime(6));

        await outReader.DisposeAsync();
        await transaction.CommitAsync(cancellationToken);
        return new(dto);
    }

    private static string GenerateReferNo(int memberId)
    {
        const string alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        Span<char> suffix = stackalloc char[4];
        for (var i = 0; i < suffix.Length; i++)
            suffix[i] = alphabet[RandomNumberGenerator.GetInt32(alphabet.Length)];
        return string.Create(CultureInfo.InvariantCulture, $"VSH-{memberId}-{suffix}");
    }

    private static string? NullIfBlank(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private static SqlParameter Coord(string name, decimal? value) =>
        new(name, SqlDbType.Decimal)
        {
            Precision = 9,
            Scale = 6,
            Value = value is { } d ? d : DBNull.Value
        };

    private static async Task<TreeAccess?> GetTreeAccessAsync(
        SqlConnection connection, int treeId, int userId, CancellationToken cancellationToken,
        SqlTransaction? transaction = null, bool includeGlobalAdmins = false)
    {
        const string sql = """
            SELECT CONVERT(bit, CASE WHEN t.OwnerUserId = u.UserId THEN 1 ELSE 0 END), u.Role,
                CONVERT(bit, CASE WHEN t.OwnerUserId = u.UserId OR m.TreeId = t.TreeId THEN 1 ELSE 0 END)
            FROM dbo.FamilyTrees t
            JOIN dbo.Users u ON u.UserId = @UserId AND u.IsActive = 1
            LEFT JOIN dbo.FamilyMembers m ON m.MemberId = u.LinkedMemberId AND m.IsDeleted = 0
            WHERE t.TreeId = @TreeId AND (
                t.OwnerUserId = u.UserId OR m.TreeId = t.TreeId OR (@IncludeGlobalAdmins = 1 AND u.Role = N'Admin')
            );
            """;
        await using var command = Query(connection, transaction, sql,
            Number("@TreeId", treeId), Number("@UserId", userId), Flag("@IncludeGlobalAdmins", includeGlobalAdmins));
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        return await reader.ReadAsync(cancellationToken)
            ? new(reader.GetBoolean(0), reader.GetString(1), reader.GetBoolean(2))
            : null;
    }

    public async Task<StoreResult<IReadOnlyList<MemberApprovalDto>>> UpsertMemberApprovalAsync(
        int userId, int treeId, int memberId, string? validationNote, CancellationToken cancellationToken)
    {
        await using var connection = await database.OpenAsync(cancellationToken);
        await using var transaction = (SqlTransaction)await connection.BeginTransactionAsync(IsolationLevel.ReadCommitted, cancellationToken);

        var access = await GetTreeAccessAsync(connection, treeId, userId, cancellationToken, transaction);
        if (access is null)
            return new(null, 404, "Family tree not found.");

        const string memberSql = """
            SELECT u.LinkedMemberId
            FROM dbo.FamilyMembers m
            INNER JOIN dbo.Users u ON u.UserId = @UserId AND u.IsActive = 1
            WHERE m.MemberId = @MemberId AND m.TreeId = @TreeId AND m.IsDeleted = 0;
            """;
        int? linkedMemberId;
        await using (var checkCmd = Query(connection, transaction, memberSql,
            Number("@MemberId", memberId), Number("@TreeId", treeId), Number("@UserId", userId)))
        await using (var r = await checkCmd.ExecuteReaderAsync(cancellationToken))
        {
            if (!await r.ReadAsync(cancellationToken))
                return new(null, 404, "Family member not found.");
            linkedMemberId = r.IsDBNull(0) ? null : r.GetInt32(0);
        }

        if (linkedMemberId == memberId)
            return new(null, 400, "Edit your own profile directly; validations are for other family members.");

        const string upsertSql = """
            MERGE dbo.MemberApprovals AS tgt
            USING (SELECT @MemberId AS MemberId, @UserId AS ApprovedByUserId) AS src
               ON tgt.MemberId = src.MemberId AND tgt.ApprovedByUserId = src.ApprovedByUserId
            WHEN MATCHED THEN
                UPDATE SET TreeId = @TreeId, ValidationNote = @ValidationNote, ApprovedAtUtc = SYSUTCDATETIME()
            WHEN NOT MATCHED THEN
                INSERT (TreeId, MemberId, ApprovedByUserId, ValidationNote)
                VALUES (@TreeId, @MemberId, @UserId, @ValidationNote);
            """;
        await using (var upsertCmd = Query(connection, transaction, upsertSql,
            Number("@TreeId", treeId), Number("@MemberId", memberId), Number("@UserId", userId),
            Text("@ValidationNote", 250, NullIfBlank(validationNote))))
        {
            await upsertCmd.ExecuteNonQueryAsync(cancellationToken);
        }

        var list = await ReadApprovalsForMemberAsync(connection, transaction, treeId, memberId, cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return new(list);
    }

    public async Task<StoreResult<IReadOnlyList<MemberApprovalDto>>> DeleteMemberApprovalAsync(
        int userId, int treeId, int memberId, CancellationToken cancellationToken)
    {
        await using var connection = await database.OpenAsync(cancellationToken);
        await using var transaction = (SqlTransaction)await connection.BeginTransactionAsync(IsolationLevel.ReadCommitted, cancellationToken);

        var access = await GetTreeAccessAsync(connection, treeId, userId, cancellationToken, transaction);
        if (access is null)
            return new(null, 404, "Family tree not found.");

        const string delSql = """
            DELETE FROM dbo.MemberApprovals
            WHERE TreeId = @TreeId AND MemberId = @MemberId AND ApprovedByUserId = @UserId;
            """;
        await using (var delCmd = Query(connection, transaction, delSql,
            Number("@TreeId", treeId), Number("@MemberId", memberId), Number("@UserId", userId)))
        {
            await delCmd.ExecuteNonQueryAsync(cancellationToken);
        }

        var list = await ReadApprovalsForMemberAsync(connection, transaction, treeId, memberId, cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return new(list);
    }

    private static async Task<IReadOnlyList<MemberApprovalDto>> ReadApprovalsForMemberAsync(
        SqlConnection connection, SqlTransaction transaction, int treeId, int memberId, CancellationToken cancellationToken)
    {
        const string sql = """
            SELECT a.ApprovalId, a.MemberId, a.ApprovedByUserId, u.Username, u.FullName, a.ValidationNote, a.ApprovedAtUtc
            FROM dbo.MemberApprovals a
            INNER JOIN dbo.Users u ON u.UserId = a.ApprovedByUserId AND u.IsActive = 1
            WHERE a.TreeId = @TreeId AND a.MemberId = @MemberId
            ORDER BY a.ApprovedAtUtc DESC, a.ApprovalId DESC;
            """;
        await using var cmd = Query(connection, transaction, sql, Number("@TreeId", treeId), Number("@MemberId", memberId));
        await using var reader = await cmd.ExecuteReaderAsync(cancellationToken);
        var items = new List<MemberApprovalDto>();
        while (await reader.ReadAsync(cancellationToken))
        {
            items.Add(new(
                reader.GetInt32(0),
                reader.GetInt32(1),
                reader.GetInt32(2),
                reader.GetString(3),
                reader.GetString(4),
                reader.IsDBNull(5) ? null : reader.GetString(5),
                reader.GetDateTime(6)));
        }
        return items;
    }

    private async Task<(int Status, string Message)?> CheckMemberWriteAccessAsync(
        SqlConnection connection, SqlTransaction transaction, int treeId, int memberId, int userId,
        CancellationToken cancellationToken)
    {
        var access = await GetTreeAccessAsync(connection, treeId, userId, cancellationToken, transaction);
        if (access is null)
            return (404, "Family tree not found.");

        const string ownerSql = """
            SELECT m.CreatedByUserId, u.LinkedMemberId
            FROM dbo.FamilyMembers m
            INNER JOIN dbo.Users u ON u.UserId = @UserId
            WHERE m.MemberId = @MemberId AND m.TreeId = @TreeId AND m.IsDeleted = 0;
            """;
        await using var cmd = Query(connection, transaction, ownerSql,
            Number("@MemberId", memberId), Number("@TreeId", treeId), Number("@UserId", userId));
        await using var reader = await cmd.ExecuteReaderAsync(cancellationToken);
        if (!await reader.ReadAsync(cancellationToken))
            return (404, "Family member not found.");

        var createdByUserId = reader.IsDBNull(0) ? (int?)null : reader.GetInt32(0);
        var linkedMemberId = reader.IsDBNull(1) ? (int?)null : reader.GetInt32(1);
        if (access.Owner || access.Role is ("Editor" or "Admin"))
            return null;

        return createdByUserId == userId || linkedMemberId == memberId
            ? null
            : (403, "You can only update details for your own profile or family members that you added.");
    }

    private sealed record TreeAccess(bool Owner, string Role, bool HasMemberScope);
}
