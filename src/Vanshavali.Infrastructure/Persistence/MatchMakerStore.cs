using System.Data;
using System.Globalization;
using System.Text.Json;
using Microsoft.Data.SqlClient;
using static Vanshavali.Infrastructure.Persistence.StoredProcedureDatabase;

namespace Vanshavali.Infrastructure.Persistence;

public sealed class MatchMakerStore(StoredProcedureDatabase database)
{
    private static volatile bool _tablesEnsured;

    public sealed record MatchMakerPhotoDto(string Url, string Alt);

    public sealed record MatchMakerProfileDto(
        int MemberId,
        int TreeId,
        string TreeName,
        string Name,
        string Gender,
        int? Age,
        bool AgeVerified,
        string Dob,
        string MaritalStatus,
        bool? IntentToMarry,
        bool IsSelf,
        bool CanManage,
        string Occupation,
        string Education,
        string Languages,
        string LookingFor,
        string AboutMe,
        string City,
        string Birthplace,
        string BloodGroup,
        string? Phone,
        string? Email,
        bool IsSaved,
        bool IsInterested,
        bool IsMutualMatch,
        IReadOnlyList<MatchMakerPhotoDto> Photos);

    public sealed record MatchMakerCountsDto(
        int All,
        int Unmarried,
        int Divorced,
        int Widowed,
        int Saved,
        int Interested,
        int Mutual,
        int ConfirmedIntent);

    public sealed record MatchMakerFeedDto(
        int? CurrentUserLinkedMemberId,
        MatchMakerCountsDto Counts,
        IReadOnlyList<MatchMakerProfileDto> Items,
        IReadOnlyList<MatchMakerProfileDto> HiddenItems);

    public sealed record MatchProfileUpdateInput(
        bool? IntentToMarry,
        string? Education,
        string? Languages,
        string? LookingFor,
        string? AboutMe);

    public sealed record MatchInterestResultDto(
        int MemberId,
        bool IsInterested,
        bool IsMutualMatch,
        int TreeId,
        int? TargetUserId,
        int TreeOwnerUserId,
        string MemberName,
        string? Phone,
        string? Email);

    public sealed record MatchPhotoData(string ContentType, byte[] Bytes);

    public sealed record StoreResult<T>(T? Value, int? Status = null, string? Message = null);

    private sealed record CandidateRow(
        int MemberId,
        int TreeId,
        string TreeName,
        int TreeOwnerUserId,
        string Name,
        string Gender,
        string LifeStatus,
        DateOnly? Dob,
        string Occupation,
        string BloodGroup,
        string Birthplace,
        string City,
        string Phone,
        string Email,
        string PhotoUrl,
        string Notes,
        int? CreatedByUserId,
        bool? IntentToMarry,
        string? Education,
        string? Languages,
        string? LookingFor,
        string? AboutMe,
        int? LinkedUserId,
        string? LinkedBio,
        bool HasAccountPhoto,
        bool HasMemberPhoto,
        bool IsSaved,
        bool IsInterested,
        bool ReverseInterested,
        bool CanManage);

    public async Task<MatchMakerFeedDto> GetFeedAsync(int userId, CancellationToken cancellationToken)
    {
        await using var connection = await database.OpenAsync(cancellationToken);
        await EnsureTablesAsync(connection, cancellationToken);

        int? actorLinkedMemberId = null;
        const string actorSql = """
            SELECT u.LinkedMemberId
            FROM dbo.Users u
            WHERE u.UserId = @UserId AND u.IsActive = 1;
            """;
        await using (var actorCmd = Query(connection, null, actorSql, Number("@UserId", userId)))
        {
            var obj = await actorCmd.ExecuteScalarAsync(cancellationToken);
            if (obj is int lid) actorLinkedMemberId = lid;
        }

        const string candidatesSql = """
            SELECT m.MemberId, m.TreeId, t.TreeName, t.OwnerUserId, m.FullName, m.Gender, m.LifeStatus, m.DateOfBirth,
                   ISNULL(m.Occupation, N''), ISNULL(m.BloodGroup, N''), ISNULL(m.Birthplace, N''), ISNULL(m.City, N''),
                   ISNULL(m.Phone, N''), ISNULL(m.Email, N''), ISNULL(m.PhotoUrl, N''), ISNULL(m.Notes, N''),
                   m.CreatedByUserId,
                   mp.IntentToMarry, mp.Education, mp.Languages, mp.LookingFor, mp.AboutMe,
                   lu.UserId, up.Bio,
                   CONVERT(bit, CASE WHEN up.PhotoBytes IS NOT NULL THEN 1 ELSE 0 END),
                   CONVERT(bit, CASE WHEN mphot.MemberId IS NOT NULL THEN 1 ELSE 0 END),
                   ISNULL(mi.IsSaved, CONVERT(bit, 0)),
                   ISNULL(mi.IsInterested, CONVERT(bit, 0)),
                   CONVERT(bit, CASE
                       WHEN @ActorLinkedMemberId IS NOT NULL AND lu.UserId IS NOT NULL AND EXISTS (
                           SELECT 1 FROM dbo.MemberMatchInterests rmi
                           WHERE rmi.UserId = lu.UserId AND rmi.MemberId = @ActorLinkedMemberId AND rmi.IsInterested = 1
                       ) THEN 1 ELSE 0 END),
                   CONVERT(bit, CASE
                       WHEN au.Role = N'Admin'
                         OR t.OwnerUserId = au.UserId
                         OR m.CreatedByUserId = au.UserId
                         OR au.LinkedMemberId = m.MemberId
                         OR (actorLinked.TreeId = t.TreeId AND au.Role IN (N'Admin', N'Editor'))
                       THEN 1 ELSE 0 END)
            FROM dbo.FamilyMembers m
            INNER JOIN dbo.FamilyTrees t ON t.TreeId = m.TreeId
            INNER JOIN dbo.Users au ON au.UserId = @UserId AND au.IsActive = 1
            LEFT JOIN dbo.FamilyMembers actorLinked ON actorLinked.MemberId = au.LinkedMemberId AND actorLinked.IsDeleted = 0
            LEFT JOIN dbo.MemberMatchProfiles mp ON mp.MemberId = m.MemberId
            LEFT JOIN dbo.Users lu ON lu.LinkedMemberId = m.MemberId AND lu.IsActive = 1
            LEFT JOIN dbo.UserProfiles up ON up.UserId = lu.UserId
            LEFT JOIN dbo.MemberPhotos mphot ON mphot.MemberId = m.MemberId
            LEFT JOIN dbo.MemberMatchInterests mi ON mi.UserId = @UserId AND mi.MemberId = m.MemberId
            WHERE m.IsDeleted = 0
              AND m.LifeStatus = N'Living'
              AND (t.OwnerUserId = au.UserId OR actorLinked.TreeId = t.TreeId OR au.Role = N'Admin' OR t.IsPublic = 1)
            ORDER BY t.TreeId, m.MemberId;
            """;

        var candidates = new List<CandidateRow>();
        await using (var cmd = Query(connection, null, candidatesSql,
            Number("@UserId", userId), Number("@ActorLinkedMemberId", actorLinkedMemberId)))
        {
            await using var reader = await cmd.ExecuteReaderAsync(cancellationToken);
            while (await reader.ReadAsync(cancellationToken))
            {
                DateOnly? dob = reader.IsDBNull(7) ? null : DateOnly.FromDateTime(reader.GetDateTime(7));
                candidates.Add(new(
                    MemberId: reader.GetInt32(0),
                    TreeId: reader.GetInt32(1),
                    TreeName: reader.GetString(2),
                    TreeOwnerUserId: reader.GetInt32(3),
                    Name: reader.GetString(4),
                    Gender: reader.GetString(5),
                    LifeStatus: reader.GetString(6),
                    Dob: dob,
                    Occupation: reader.GetString(8),
                    BloodGroup: reader.GetString(9),
                    Birthplace: reader.GetString(10),
                    City: reader.GetString(11),
                    Phone: reader.GetString(12),
                    Email: reader.GetString(13),
                    PhotoUrl: reader.GetString(14),
                    Notes: reader.GetString(15),
                    CreatedByUserId: reader.IsDBNull(16) ? null : reader.GetInt32(16),
                    IntentToMarry: reader.IsDBNull(17) ? null : reader.GetBoolean(17),
                    Education: reader.IsDBNull(18) ? null : reader.GetString(18),
                    Languages: reader.IsDBNull(19) ? null : reader.GetString(19),
                    LookingFor: reader.IsDBNull(20) ? null : reader.GetString(20),
                    AboutMe: reader.IsDBNull(21) ? null : reader.GetString(21),
                    LinkedUserId: reader.IsDBNull(22) ? null : reader.GetInt32(22),
                    LinkedBio: reader.IsDBNull(23) ? null : reader.GetString(23),
                    HasAccountPhoto: reader.GetBoolean(24),
                    HasMemberPhoto: reader.GetBoolean(25),
                    IsSaved: reader.GetBoolean(26),
                    IsInterested: reader.GetBoolean(27),
                    ReverseInterested: reader.GetBoolean(28),
                    CanManage: reader.GetBoolean(29)));
            }
        }

        if (candidates.Count == 0)
        {
            return new(
                actorLinkedMemberId,
                new(0, 0, 0, 0, 0, 0, 0, 0),
                [],
                []);
        }

        var memberIds = candidates.Select(c => c.MemberId).Distinct().ToArray();
        var idsJson = JsonSerializer.Serialize(memberIds);

        var partnershipsByMember = await LoadPartnershipsAsync(connection, idsJson, cancellationToken);
        var attachmentIdsByMember = await LoadPhotoAttachmentIdsAsync(connection, idsJson, cancellationToken);

        var items = new List<MatchMakerProfileDto>();
        var hiddenItems = new List<MatchMakerProfileDto>();

        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        foreach (var row in candidates)
        {
            var partnerships = partnershipsByMember.GetValueOrDefault(row.MemberId);
            var maritalStatus = ResolveMaritalStatus(partnerships);
            if (maritalStatus is null)
                continue; // Currently Married or Partnered with a living spouse

            var age = ComputeAge(row.Dob, today);
            if (age is < 18)
                continue; // Exclude minors

            var photos = BuildPhotos(row, attachmentIdsByMember.GetValueOrDefault(row.MemberId));
            var isSelf = actorLinkedMemberId == row.MemberId;
            var isMutual = row.IsInterested && row.ReverseInterested;
            var canSeeContact = isMutual || isSelf || row.CanManage;

            var about = !string.IsNullOrWhiteSpace(row.AboutMe)
                ? row.AboutMe!
                : !string.IsNullOrWhiteSpace(row.LinkedBio)
                    ? row.LinkedBio!
                    : row.Notes;

            var lookingFor = !string.IsNullOrWhiteSpace(row.LookingFor)
                ? row.LookingFor!
                : "A compatible life partner within shared family values";

            var dto = new MatchMakerProfileDto(
                MemberId: row.MemberId,
                TreeId: row.TreeId,
                TreeName: row.TreeName,
                Name: row.Name,
                Gender: row.Gender,
                Age: age,
                AgeVerified: row.Dob.HasValue,
                Dob: row.Dob?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) ?? "",
                MaritalStatus: maritalStatus,
                IntentToMarry: row.IntentToMarry,
                IsSelf: isSelf,
                CanManage: row.CanManage,
                Occupation: row.Occupation,
                Education: row.Education ?? "",
                Languages: row.Languages ?? "",
                LookingFor: lookingFor,
                AboutMe: about,
                City: row.City,
                Birthplace: row.Birthplace,
                BloodGroup: row.BloodGroup,
                Phone: canSeeContact && !string.IsNullOrWhiteSpace(row.Phone) ? row.Phone : null,
                Email: canSeeContact && !string.IsNullOrWhiteSpace(row.Email) ? row.Email : null,
                IsSaved: row.IsSaved,
                IsInterested: row.IsInterested,
                IsMutualMatch: isMutual,
                Photos: photos);

            if (row.IntentToMarry == false)
            {
                if (row.CanManage)
                    hiddenItems.Add(dto);
            }
            else
            {
                items.Add(dto);
            }
        }

        // Order confirmed intent first, then with photos, then by memberId desc/name
        items.Sort((a, b) =>
        {
            var intentA = a.IntentToMarry == true ? 0 : 1;
            var intentB = b.IntentToMarry == true ? 0 : 1;
            if (intentA != intentB) return intentA.CompareTo(intentB);

            var statusOrderA = MaritalOrder(a.MaritalStatus);
            var statusOrderB = MaritalOrder(b.MaritalStatus);
            if (statusOrderA != statusOrderB) return statusOrderA.CompareTo(statusOrderB);

            var photoA = a.Photos.Count > 0 ? 0 : 1;
            var photoB = b.Photos.Count > 0 ? 0 : 1;
            if (photoA != photoB) return photoA.CompareTo(photoB);

            return string.Compare(a.Name, b.Name, StringComparison.OrdinalIgnoreCase);
        });

        var counts = new MatchMakerCountsDto(
            All: items.Count,
            Unmarried: items.Count(i => i.MaritalStatus == "Unmarried"),
            Divorced: items.Count(i => i.MaritalStatus == "Divorced"),
            Widowed: items.Count(i => i.MaritalStatus == "Widowed"),
            Saved: items.Count(i => i.IsSaved),
            Interested: items.Count(i => i.IsInterested),
            Mutual: items.Count(i => i.IsMutualMatch),
            ConfirmedIntent: items.Count(i => i.IntentToMarry == true));

        return new(actorLinkedMemberId, counts, items, hiddenItems);
    }

    public async Task<StoreResult<bool>> SetSaveAsync(int userId, int memberId, bool saved, CancellationToken cancellationToken)
    {
        await using var connection = await database.OpenAsync(cancellationToken);
        await EnsureTablesAsync(connection, cancellationToken);

        if (!await CanViewMemberAsync(connection, userId, memberId, cancellationToken))
            return new(false, 404, "Family member not found.");

        const string sql = """
            IF EXISTS (SELECT 1 FROM dbo.MemberMatchInterests WHERE UserId = @UserId AND MemberId = @MemberId)
                UPDATE dbo.MemberMatchInterests
                SET IsSaved = @Saved, UpdatedAtUtc = SYSUTCDATETIME()
                WHERE UserId = @UserId AND MemberId = @MemberId;
            ELSE
                INSERT INTO dbo.MemberMatchInterests (UserId, MemberId, IsSaved, IsInterested)
                VALUES (@UserId, @MemberId, @Saved, 0);
            """;
        await using var cmd = Query(connection, null, sql,
            Number("@UserId", userId), Number("@MemberId", memberId), Flag("@Saved", saved));
        await cmd.ExecuteNonQueryAsync(cancellationToken);
        return new(saved);
    }

    public async Task<StoreResult<MatchInterestResultDto>> SetInterestAsync(
        int userId, int memberId, bool interested, CancellationToken cancellationToken)
    {
        await using var connection = await database.OpenAsync(cancellationToken);
        await EnsureTablesAsync(connection, cancellationToken);

        const string targetSql = """
            SELECT m.TreeId, m.FullName, t.OwnerUserId, lu.UserId, m.Phone, m.Email,
                   au.LinkedMemberId
            FROM dbo.FamilyMembers m
            INNER JOIN dbo.FamilyTrees t ON t.TreeId = m.TreeId
            INNER JOIN dbo.Users au ON au.UserId = @UserId AND au.IsActive = 1
            LEFT JOIN dbo.FamilyMembers actorLinked ON actorLinked.MemberId = au.LinkedMemberId AND actorLinked.IsDeleted = 0
            LEFT JOIN dbo.Users lu ON lu.LinkedMemberId = m.MemberId AND lu.IsActive = 1
            WHERE m.MemberId = @MemberId
              AND m.IsDeleted = 0
              AND m.LifeStatus = N'Living'
              AND (t.OwnerUserId = au.UserId OR actorLinked.TreeId = t.TreeId OR au.Role = N'Admin' OR t.IsPublic = 1);
            """;

        int treeId;
        string memberName;
        int treeOwnerUserId;
        int? targetUserId;
        string? phone;
        string? email;
        int? actorLinkedMemberId;

        await using (var targetCmd = Query(connection, null, targetSql, Number("@UserId", userId), Number("@MemberId", memberId)))
        {
            await using var reader = await targetCmd.ExecuteReaderAsync(cancellationToken);
            if (!await reader.ReadAsync(cancellationToken))
                return new(null, 404, "Family member not found.");

            treeId = reader.GetInt32(0);
            memberName = reader.GetString(1);
            treeOwnerUserId = reader.GetInt32(2);
            targetUserId = reader.IsDBNull(3) ? null : reader.GetInt32(3);
            phone = reader.IsDBNull(4) ? null : reader.GetString(4);
            email = reader.IsDBNull(5) ? null : reader.GetString(5);
            actorLinkedMemberId = reader.IsDBNull(6) ? null : reader.GetInt32(6);
        }

        const string upsertSql = """
            IF EXISTS (SELECT 1 FROM dbo.MemberMatchInterests WHERE UserId = @UserId AND MemberId = @MemberId)
                UPDATE dbo.MemberMatchInterests
                SET IsInterested = @Interested, UpdatedAtUtc = SYSUTCDATETIME()
                WHERE UserId = @UserId AND MemberId = @MemberId;
            ELSE
                INSERT INTO dbo.MemberMatchInterests (UserId, MemberId, IsSaved, IsInterested)
                VALUES (@UserId, @MemberId, 0, @Interested);
            """;
        await using (var upsertCmd = Query(connection, null, upsertSql,
            Number("@UserId", userId), Number("@MemberId", memberId), Flag("@Interested", interested)))
        {
            await upsertCmd.ExecuteNonQueryAsync(cancellationToken);
        }

        var isMutual = false;
        if (interested && actorLinkedMemberId is { } actorMid && targetUserId is { } targetUid)
        {
            const string mutualSql = """
                SELECT 1
                FROM dbo.MemberMatchInterests
                WHERE UserId = @TargetUserId AND MemberId = @ActorMemberId AND IsInterested = 1;
                """;
            await using var mutualCmd = Query(connection, null, mutualSql,
                Number("@TargetUserId", targetUid), Number("@ActorMemberId", actorMid));
            isMutual = await mutualCmd.ExecuteScalarAsync(cancellationToken) is not null;
        }

        return new(new MatchInterestResultDto(
            memberId,
            interested,
            isMutual,
            treeId,
            targetUserId,
            treeOwnerUserId,
            memberName,
            isMutual && !string.IsNullOrWhiteSpace(phone) ? phone : null,
            isMutual && !string.IsNullOrWhiteSpace(email) ? email : null));
    }

    public async Task<StoreResult<bool>> UpdateProfileAsync(
        int userId, int memberId, MatchProfileUpdateInput input, CancellationToken cancellationToken)
    {
        await using var connection = await database.OpenAsync(cancellationToken);
        await EnsureTablesAsync(connection, cancellationToken);

        const string accessSql = """
            SELECT m.TreeId,
                   CONVERT(bit, CASE
                       WHEN au.Role = N'Admin'
                         OR t.OwnerUserId = au.UserId
                         OR m.CreatedByUserId = au.UserId
                         OR au.LinkedMemberId = m.MemberId
                         OR (actorLinked.TreeId = t.TreeId AND au.Role IN (N'Admin', N'Editor'))
                       THEN 1 ELSE 0 END)
            FROM dbo.FamilyMembers m
            INNER JOIN dbo.FamilyTrees t ON t.TreeId = m.TreeId
            INNER JOIN dbo.Users au ON au.UserId = @UserId AND au.IsActive = 1
            LEFT JOIN dbo.FamilyMembers actorLinked ON actorLinked.MemberId = au.LinkedMemberId AND actorLinked.IsDeleted = 0
            WHERE m.MemberId = @MemberId
              AND m.IsDeleted = 0
              AND m.LifeStatus = N'Living'
              AND (t.OwnerUserId = au.UserId OR actorLinked.TreeId = t.TreeId OR au.Role = N'Admin');
            """;

        int treeId;
        bool canManage;
        await using (var accessCmd = Query(connection, null, accessSql, Number("@UserId", userId), Number("@MemberId", memberId)))
        {
            await using var reader = await accessCmd.ExecuteReaderAsync(cancellationToken);
            if (!await reader.ReadAsync(cancellationToken))
                return new(false, 404, "Family member not found.");
            treeId = reader.GetInt32(0);
            canManage = reader.GetBoolean(1);
        }

        if (!canManage)
            return new(false, 403, "Only this member, the tree owner, an Editor, or an Admin can update Match Maker settings.");

        var intentParam = new SqlParameter("@IntentToMarry", SqlDbType.Bit)
        {
            Value = input.IntentToMarry.HasValue ? input.IntentToMarry.Value : DBNull.Value
        };

        const string sql = """
            IF EXISTS (SELECT 1 FROM dbo.MemberMatchProfiles WHERE MemberId = @MemberId)
                UPDATE dbo.MemberMatchProfiles
                SET IntentToMarry = @IntentToMarry,
                    Education = @Education,
                    Languages = @Languages,
                    LookingFor = @LookingFor,
                    AboutMe = @AboutMe,
                    UpdatedByUserId = @UserId,
                    UpdatedAtUtc = SYSUTCDATETIME()
                WHERE MemberId = @MemberId;
            ELSE
                INSERT INTO dbo.MemberMatchProfiles
                    (MemberId, TreeId, IntentToMarry, Education, Languages, LookingFor, AboutMe, UpdatedByUserId)
                VALUES
                    (@MemberId, @TreeId, @IntentToMarry, @Education, @Languages, @LookingFor, @AboutMe, @UserId);
            """;
        await using var cmd = Query(connection, null, sql,
            Number("@MemberId", memberId),
            Number("@TreeId", treeId),
            intentParam,
            Text("@Education", 120, NullIfBlank(input.Education)),
            Text("@Languages", 150, NullIfBlank(input.Languages)),
            Text("@LookingFor", 250, NullIfBlank(input.LookingFor)),
            Text("@AboutMe", 1000, NullIfBlank(input.AboutMe)),
            Number("@UserId", userId));
        await cmd.ExecuteNonQueryAsync(cancellationToken);
        return new(true);
    }

    public async Task<StoreResult<MatchPhotoData>> ReadPhotoAsync(
        int userId, int memberId, string kind, int? attachmentId, CancellationToken cancellationToken)
    {
        await using var connection = await database.OpenAsync(cancellationToken);
        if (!await CanViewMemberAsync(connection, userId, memberId, cancellationToken))
            return new(null, 404, "Family member not found.");

        if (kind == "member")
        {
            const string sql = "SELECT ContentType, PhotoBytes FROM dbo.MemberPhotos WHERE MemberId = @MemberId;";
            await using var cmd = Query(connection, null, sql, Number("@MemberId", memberId));
            await using var reader = await cmd.ExecuteReaderAsync(cancellationToken);
            if (!await reader.ReadAsync(cancellationToken))
                return new(null, 404, "Photo not found.");
            return new(new MatchPhotoData(reader.GetString(0), (byte[])reader[1]));
        }

        if (kind == "account")
        {
            const string sql = """
                SELECT up.PhotoContentType, up.PhotoBytes
                FROM dbo.Users u
                INNER JOIN dbo.UserProfiles up ON up.UserId = u.UserId
                WHERE u.LinkedMemberId = @MemberId AND u.IsActive = 1 AND up.PhotoBytes IS NOT NULL;
                """;
            await using var cmd = Query(connection, null, sql, Number("@MemberId", memberId));
            await using var reader = await cmd.ExecuteReaderAsync(cancellationToken);
            if (!await reader.ReadAsync(cancellationToken))
                return new(null, 404, "Photo not found.");
            return new(new MatchPhotoData(reader.GetString(0), (byte[])reader[1]));
        }

        if (kind == "attachment" && attachmentId is { } attId)
        {
            const string sql = """
                SELECT ContentType, FileBytes
                FROM dbo.MemberAttachments
                WHERE AttachmentId = @AttachmentId AND MemberId = @MemberId AND ContentType LIKE N'image/%';
                """;
            await using var cmd = Query(connection, null, sql, Number("@AttachmentId", attId), Number("@MemberId", memberId));
            await using var reader = await cmd.ExecuteReaderAsync(CommandBehavior.SequentialAccess | CommandBehavior.SingleRow, cancellationToken);
            if (!await reader.ReadAsync(cancellationToken))
                return new(null, 404, "Photo not found.");
            return new(new MatchPhotoData(reader.GetString(0), reader.GetFieldValue<byte[]>(1)));
        }

        return new(null, 404, "Photo not found.");
    }

    private static async Task<bool> CanViewMemberAsync(
        SqlConnection connection, int userId, int memberId, CancellationToken cancellationToken)
    {
        const string sql = """
            SELECT 1
            FROM dbo.FamilyMembers m
            INNER JOIN dbo.FamilyTrees t ON t.TreeId = m.TreeId
            INNER JOIN dbo.Users au ON au.UserId = @UserId AND au.IsActive = 1
            LEFT JOIN dbo.FamilyMembers actorLinked ON actorLinked.MemberId = au.LinkedMemberId AND actorLinked.IsDeleted = 0
            WHERE m.MemberId = @MemberId
              AND m.IsDeleted = 0
              AND (t.OwnerUserId = au.UserId OR actorLinked.TreeId = t.TreeId OR au.Role = N'Admin' OR t.IsPublic = 1);
            """;
        await using var cmd = Query(connection, null, sql, Number("@UserId", userId), Number("@MemberId", memberId));
        return await cmd.ExecuteScalarAsync(cancellationToken) is not null;
    }

    private static async Task<Dictionary<int, List<(string RelType, bool IsCurrent, string PartnerLifeStatus)>>> LoadPartnershipsAsync(
        SqlConnection connection, string idsJson, CancellationToken cancellationToken)
    {
        const string sql = """
            SELECT m.MemberId, p.RelationshipType, p.IsCurrent, pm.LifeStatus
            FROM dbo.FamilyMembers m
            INNER JOIN dbo.MemberPartnerships p ON p.Member1Id = m.MemberId OR p.Member2Id = m.MemberId
            INNER JOIN dbo.FamilyMembers pm
                ON pm.MemberId = CASE WHEN p.Member1Id = m.MemberId THEN p.Member2Id ELSE p.Member1Id END
               AND pm.IsDeleted = 0
            WHERE m.MemberId IN (SELECT CONVERT(int, value) FROM OPENJSON(@Ids));
            """;
        var map = new Dictionary<int, List<(string, bool, string)>>();
        await using var cmd = Query(connection, null, sql, Text("@Ids", -1, idsJson));
        await using var reader = await cmd.ExecuteReaderAsync(cancellationToken);
        while (await reader.ReadAsync(cancellationToken))
        {
            var id = reader.GetInt32(0);
            if (!map.TryGetValue(id, out var list))
            {
                list = [];
                map[id] = list;
            }
            list.Add((reader.GetString(1), reader.GetBoolean(2), reader.GetString(3)));
        }
        return map;
    }

    private static async Task<Dictionary<int, List<int>>> LoadPhotoAttachmentIdsAsync(
        SqlConnection connection, string idsJson, CancellationToken cancellationToken)
    {
        const string sql = """
            SELECT AttachmentId, MemberId
            FROM dbo.MemberAttachments
            WHERE MemberId IN (SELECT CONVERT(int, value) FROM OPENJSON(@Ids))
              AND (Category = N'Photo' OR ContentType LIKE N'image/%')
            ORDER BY CreatedAtUtc DESC, AttachmentId DESC;
            """;
        var map = new Dictionary<int, List<int>>();
        await using var cmd = Query(connection, null, sql, Text("@Ids", -1, idsJson));
        await using var reader = await cmd.ExecuteReaderAsync(cancellationToken);
        while (await reader.ReadAsync(cancellationToken))
        {
            var attId = reader.GetInt32(0);
            var mid = reader.GetInt32(1);
            if (!map.TryGetValue(mid, out var list))
            {
                list = [];
                map[mid] = list;
            }
            if (list.Count < 6)
                list.Add(attId);
        }
        return map;
    }

    private static string? ResolveMaritalStatus(List<(string RelType, bool IsCurrent, string PartnerLifeStatus)>? partnerships)
    {
        if (partnerships is null || partnerships.Count == 0)
            return "Unmarried";

        // Active living marriage or partner => not eligible
        if (partnerships.Any(p =>
            (p.RelType == "Married" || p.RelType == "Partner") &&
            p.IsCurrent &&
            p.PartnerLifeStatus == "Living"))
        {
            return null;
        }

        if (partnerships.Any(p => p.RelType == "Widowed" || ((p.RelType == "Married" || p.RelType == "Partner") && p.PartnerLifeStatus == "Deceased")))
            return "Widowed";

        if (partnerships.Any(p => p.RelType == "Divorced"))
            return "Divorced";

        return "Unmarried";
    }

    private static int MaritalOrder(string status) => status switch
    {
        "Unmarried" => 0,
        "Divorced" => 1,
        "Widowed" => 2,
        _ => 3
    };

    private static int? ComputeAge(DateOnly? dob, DateOnly today)
    {
        if (dob is not { } b) return null;
        var age = today.Year - b.Year;
        if (b > today.AddYears(-age)) age--;
        return age >= 0 && age <= 125 ? age : null;
    }

    private static List<MatchMakerPhotoDto> BuildPhotos(CandidateRow row, List<int>? attachmentIds)
    {
        var photos = new List<MatchMakerPhotoDto>();
        if (row.HasMemberPhoto)
        {
            photos.Add(new(
                $"/api/v1/match-maker/members/{row.MemberId}/photos/member",
                $"{row.Name} portrait"));
        }
        else if (!string.IsNullOrWhiteSpace(row.PhotoUrl) && !row.PhotoUrl.StartsWith("data:", StringComparison.OrdinalIgnoreCase))
        {
            var url = row.PhotoUrl.Trim();
            if (!url.Contains("/members/", StringComparison.OrdinalIgnoreCase))
                photos.Add(new(url, $"{row.Name} photo"));
        }

        if (row.HasAccountPhoto)
        {
            photos.Add(new(
                $"/api/v1/match-maker/members/{row.MemberId}/photos/account",
                $"{row.Name} profile photo"));
        }

        if (attachmentIds is not null)
        {
            foreach (var attId in attachmentIds)
            {
                photos.Add(new(
                    $"/api/v1/match-maker/members/{row.MemberId}/photos/attachment/{attId}",
                    $"{row.Name} gallery photo"));
            }
        }

        return photos;
    }

    private static string? NullIfBlank(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private static async Task EnsureTablesAsync(SqlConnection connection, CancellationToken cancellationToken)
    {
        if (_tablesEnsured) return;
        const string ddl = """
            IF OBJECT_ID(N'dbo.MemberMatchProfiles', N'U') IS NULL
            BEGIN
                CREATE TABLE dbo.MemberMatchProfiles
                (
                    MemberId        INT            NOT NULL,
                    TreeId          INT            NOT NULL,
                    IntentToMarry   BIT            NULL,
                    Education       NVARCHAR(120)  NULL,
                    Languages       NVARCHAR(150)  NULL,
                    LookingFor      NVARCHAR(250)  NULL,
                    AboutMe         NVARCHAR(1000) NULL,
                    UpdatedByUserId INT            NULL,
                    UpdatedAtUtc    DATETIME2(7)   NOT NULL CONSTRAINT DF_MemberMatchProfiles_Updated DEFAULT (SYSUTCDATETIME()),
                    CONSTRAINT PK_MemberMatchProfiles PRIMARY KEY (MemberId),
                    CONSTRAINT FK_MemberMatchProfiles_Tree FOREIGN KEY (TreeId) REFERENCES dbo.FamilyTrees (TreeId),
                    CONSTRAINT FK_MemberMatchProfiles_Member FOREIGN KEY (MemberId) REFERENCES dbo.FamilyMembers (MemberId),
                    CONSTRAINT FK_MemberMatchProfiles_User FOREIGN KEY (UpdatedByUserId) REFERENCES dbo.Users (UserId)
                );

                CREATE INDEX IX_MemberMatchProfiles_Tree
                    ON dbo.MemberMatchProfiles (TreeId, IntentToMarry);
            END;

            IF OBJECT_ID(N'dbo.MemberMatchInterests', N'U') IS NULL
            BEGIN
                CREATE TABLE dbo.MemberMatchInterests
                (
                    UserId       INT          NOT NULL,
                    MemberId     INT          NOT NULL,
                    IsSaved      BIT          NOT NULL CONSTRAINT DF_MemberMatchInterests_Saved DEFAULT ((0)),
                    IsInterested BIT          NOT NULL CONSTRAINT DF_MemberMatchInterests_Interested DEFAULT ((0)),
                    UpdatedAtUtc DATETIME2(7) NOT NULL CONSTRAINT DF_MemberMatchInterests_Updated DEFAULT (SYSUTCDATETIME()),
                    CONSTRAINT PK_MemberMatchInterests PRIMARY KEY (UserId, MemberId),
                    CONSTRAINT FK_MemberMatchInterests_User FOREIGN KEY (UserId) REFERENCES dbo.Users (UserId),
                    CONSTRAINT FK_MemberMatchInterests_Member FOREIGN KEY (MemberId) REFERENCES dbo.FamilyMembers (MemberId)
                );

                CREATE INDEX IX_MemberMatchInterests_Member
                    ON dbo.MemberMatchInterests (MemberId, IsInterested, IsSaved);
            END;
            """;
        await using var cmd = Query(connection, null, ddl);
        await cmd.ExecuteNonQueryAsync(cancellationToken);
        _tablesEnsured = true;
    }
}
