using System.Data;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.Data.SqlClient;
using static Vanshavali.Infrastructure.Persistence.StoredProcedureDatabase;

namespace Vanshavali.Infrastructure.Persistence;

public sealed class FamilyProcedureStore(StoredProcedureDatabase database)
{
    public sealed record TreeSummary(
        int TreeId, string TreeName, string? Description, int? DefaultRootMemberId,
        int MemberCount, int MemorialCount, bool CanEdit, bool CanContribute,
        [property: JsonPropertyName("whatsappGroupUrl")] string? WhatsAppGroupUrl,
        [property: JsonPropertyName("telegramGroupUrl")] string? TelegramGroupUrl);
    public sealed record TreeCommunityLinksDto(
        int TreeId,
        [property: JsonPropertyName("whatsappGroupUrl")] string? WhatsAppGroupUrl,
        [property: JsonPropertyName("telegramGroupUrl")] string? TelegramGroupUrl);
    public sealed record ScopedResult(
        JsonElement? Body, int? Status = null, string? Message = null,
        bool? CanEdit = null, bool? CanContribute = null);

    private static volatile bool _communityLinksTableEnsured;

    public async Task<IReadOnlyList<TreeSummary>> ListTreesAsync(int userId, CancellationToken cancellationToken)
    {
        await using var connection = await database.OpenAsync(cancellationToken);
        await EnsureCommunityLinksTableAsync(connection, cancellationToken);
        const string sql = """
            SELECT t.TreeId, t.TreeName, t.Description, t.DefaultRootMemberId, counts.MemberCount, counts.MemorialCount,
                CONVERT(bit, CASE WHEN t.OwnerUserId = u.UserId THEN 1 ELSE 0 END), u.Role,
                CONVERT(bit, CASE WHEN linked.TreeId = t.TreeId THEN 1 ELSE 0 END),
                cl.WhatsAppGroupUrl, cl.TelegramGroupUrl
            FROM dbo.FamilyTrees t
            JOIN dbo.Users u ON u.UserId = @UserId AND u.IsActive = 1
            LEFT JOIN dbo.FamilyMembers linked ON linked.MemberId = u.LinkedMemberId AND linked.IsDeleted = 0
            LEFT JOIN dbo.TreeCommunityLinks cl ON cl.TreeId = t.TreeId
            CROSS APPLY (
                SELECT COUNT(*) AS MemberCount,
                    COUNT(CASE WHEN m.LifeStatus = N'Deceased' OR memorial.DateOfPassing IS NOT NULL THEN 1 END) AS MemorialCount
                FROM dbo.FamilyMembers m
                LEFT JOIN dbo.MemberMemorials memorial ON memorial.MemberId = m.MemberId
                WHERE m.TreeId = t.TreeId AND m.IsDeleted = 0
            ) counts
            WHERE t.OwnerUserId = u.UserId OR linked.TreeId = t.TreeId OR u.Role = N'Admin'
            ORDER BY t.TreeName, t.TreeId;
            """;
        await using var command = Query(connection, null, sql, Number("@UserId", userId));
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        var trees = new List<TreeSummary>();
        while (await reader.ReadAsync(cancellationToken))
        {
            var access = new TreeAccess(reader.GetBoolean(6), reader.GetString(7), reader.GetBoolean(8));
            trees.Add(new(reader.GetInt32(0), reader.GetString(1), reader.IsDBNull(2) ? null : reader.GetString(2),
                reader.IsDBNull(3) ? null : reader.GetInt32(3), reader.GetInt32(4), reader.GetInt32(5),
                access.CanEdit, access.CanContribute,
                reader.IsDBNull(9) ? null : reader.GetString(9),
                reader.IsDBNull(10) ? null : reader.GetString(10)));
        }
        return trees;
    }

    public async Task<(TreeCommunityLinksDto? Value, int? Status, string? Message)> UpdateTreeCommunityLinksAsync(
        int userId, int treeId, string? whatsappGroupUrl, string? telegramGroupUrl, CancellationToken cancellationToken)
    {
        await using var connection = await database.OpenAsync(cancellationToken);
        await EnsureCommunityLinksTableAsync(connection, cancellationToken);

        const string roleSql = "SELECT Role FROM dbo.Users WHERE UserId = @UserId AND IsActive = 1;";
        await using var roleCmd = Query(connection, null, roleSql, Number("@UserId", userId));
        var roleObj = await roleCmd.ExecuteScalarAsync(cancellationToken);
        if (roleObj is not string role)
            return (null, 403, "User account is not active.");
        if (!string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase))
            return (null, 403, "Only an Admin user can update family tree group links.");

        const string treeExistsSql = "SELECT 1 FROM dbo.FamilyTrees WHERE TreeId = @TreeId;";
        await using var treeCmd = Query(connection, null, treeExistsSql, Number("@TreeId", treeId));
        if (await treeCmd.ExecuteScalarAsync(cancellationToken) is null)
            return (null, 404, "Family tree not found.");

        if (string.IsNullOrWhiteSpace(whatsappGroupUrl) && string.IsNullOrWhiteSpace(telegramGroupUrl))
        {
            const string delSql = "DELETE FROM dbo.TreeCommunityLinks WHERE TreeId = @TreeId;";
            await using var delCmd = Query(connection, null, delSql, Number("@TreeId", treeId));
            await delCmd.ExecuteNonQueryAsync(cancellationToken);
            return (new TreeCommunityLinksDto(treeId, null, null), null, null);
        }

        const string upsertSql = """
            IF EXISTS (SELECT 1 FROM dbo.TreeCommunityLinks WHERE TreeId = @TreeId)
                UPDATE dbo.TreeCommunityLinks
                SET WhatsAppGroupUrl = @WhatsAppGroupUrl,
                    TelegramGroupUrl = @TelegramGroupUrl,
                    UpdatedByUserId = @UserId,
                    UpdatedAtUtc = SYSUTCDATETIME()
                WHERE TreeId = @TreeId;
            ELSE
                INSERT INTO dbo.TreeCommunityLinks (TreeId, WhatsAppGroupUrl, TelegramGroupUrl, UpdatedByUserId)
                VALUES (@TreeId, @WhatsAppGroupUrl, @TelegramGroupUrl, @UserId);
            """;
        await using var upsertCmd = Query(connection, null, upsertSql,
            Number("@TreeId", treeId),
            Number("@UserId", userId),
            Text("@WhatsAppGroupUrl", 400, whatsappGroupUrl),
            Text("@TelegramGroupUrl", 400, telegramGroupUrl));
        await upsertCmd.ExecuteNonQueryAsync(cancellationToken);

        return (new TreeCommunityLinksDto(treeId, whatsappGroupUrl, telegramGroupUrl), null, null);
    }

    private static async Task EnsureCommunityLinksTableAsync(SqlConnection connection, CancellationToken cancellationToken)
    {
        if (_communityLinksTableEnsured) return;
        const string ddl = """
            IF OBJECT_ID(N'dbo.TreeCommunityLinks', N'U') IS NULL
            BEGIN
                CREATE TABLE dbo.TreeCommunityLinks
                (
                    TreeId           INT            NOT NULL,
                    WhatsAppGroupUrl NVARCHAR(400)  NULL,
                    TelegramGroupUrl NVARCHAR(400)  NULL,
                    UpdatedByUserId  INT            NULL,
                    UpdatedAtUtc     DATETIME2(7)   NOT NULL CONSTRAINT DF_TreeCommunityLinks_Updated DEFAULT (SYSUTCDATETIME()),
                    CONSTRAINT PK_TreeCommunityLinks PRIMARY KEY (TreeId),
                    CONSTRAINT FK_TreeCommunityLinks_Tree FOREIGN KEY (TreeId) REFERENCES dbo.FamilyTrees (TreeId) ON DELETE CASCADE,
                    CONSTRAINT FK_TreeCommunityLinks_User FOREIGN KEY (UpdatedByUserId) REFERENCES dbo.Users (UserId) ON DELETE SET NULL
                );
            END;
            """;
        await using var cmd = Query(connection, null, ddl);
        await cmd.ExecuteNonQueryAsync(cancellationToken);
        _communityLinksTableEnsured = true;
    }

    public async Task<ScopedResult> ExecuteAsync(
        int userId, int treeId, string action, CancellationToken cancellationToken, int? memberId = null,
        string? search = null, string? payload = null, IReadOnlySet<int>? relatedIds = null, bool hardDelete = false)
    {
        var write = action is "CREATE_JSON" or "UPDATE_JSON" or "IMPORT_JSON" or "DELETE" or "RESTORE";
        await using var connection = await database.OpenAsync(cancellationToken);
        await using var transaction = write
            ? (SqlTransaction)await connection.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken)
            : null;

        var access = await GetTreeAccessAsync(connection, transaction, treeId, userId, cancellationToken);
        if (access is null)
            return new(null, 404, "Family tree not found.");
        if (!access.CanContribute && (write || action == "LIST_DELETED_JSON"))
            return new(null, 403, "You have read-only access to this family tree.");
        if (hardDelete && (!access.Owner || access.Role != "Admin"))
            return new(null, 403, "Permanent removal requires a tree owner with the Admin role.");

        if (write && !access.CanEdit)
        {
            if (action is "IMPORT_JSON")
                return new(null, 403, "Bulk import requires a tree owner, Editor, or Admin.");
            if (action is not ("CREATE_JSON" or "UPDATE_JSON" or "DELETE" or "RESTORE"))
                return new(null, 403, "You do not have permission to edit this family tree.");
        }

        if (memberId is { } id)
        {
            const string memberSql = """
                SELECT m.CreatedByUserId, u.LinkedMemberId
                FROM dbo.FamilyMembers m
                INNER JOIN dbo.Users u ON u.UserId = @UserId
                WHERE m.MemberId = @MemberId AND m.TreeId = @TreeId
                  AND (@IncludeDeleted = 1 OR m.IsDeleted = 0)
                  AND (@DeletedOnly = 0 OR m.IsDeleted = 1);
                """;
            await using var member = Query(connection, transaction, memberSql,
                Number("@MemberId", id), Number("@TreeId", treeId), Number("@UserId", userId),
                Flag("@IncludeDeleted", action == "RESTORE" || hardDelete), Flag("@DeletedOnly", action == "RESTORE"));
            await using var memberReader = await member.ExecuteReaderAsync(cancellationToken);
            if (!await memberReader.ReadAsync(cancellationToken))
                return new(null, 404, "Family member not found.");

            var createdByUserId = memberReader.IsDBNull(0) ? (int?)null : memberReader.GetInt32(0);
            var linkedMemberId = memberReader.IsDBNull(1) ? (int?)null : memberReader.GetInt32(1);
            await memberReader.DisposeAsync();

            if (write && !access.CanEdit && createdByUserId != userId && linkedMemberId != id)
                return new(null, 403, "You can only edit or delete your own profile or family members that you added.");

            if ((action == "DELETE" || (action == "UPDATE_JSON" && payload is not null)) &&
                await HasCrossTreeLinksAsync(connection, transaction, treeId, id, cancellationToken))
                return new(null, 409, "This member has a legacy link to another tree. Review that link before changing the member.");
        }

        if (relatedIds is { Count: > 0 })
        {
            const string relationSql = """
                SELECT COUNT(*) FROM dbo.FamilyMembers
                WHERE MemberId IN (SELECT CONVERT(int, value) FROM OPENJSON(@Ids))
                  AND TreeId = @TreeId AND IsDeleted = 0;
                """;
            await using var relations = Query(connection, transaction, relationSql,
                Text("@Ids", -1, JsonSerializer.Serialize(relatedIds)), Number("@TreeId", treeId));
            if (!Equals(await relations.ExecuteScalarAsync(cancellationToken), relatedIds.Count))
                return new(null, 400, "Parents and partners must be active members of the same family tree.");
        }

        var scopedUserId = action == "LIST_DELETED_JSON" && access.CanEdit ? (int?)null : userId;
        if (action == "DELETE" && hardDelete && memberId is { } hardDelId)
        {
            const string cleanupMatchSql = """
                IF OBJECT_ID(N'dbo.MemberMatchInterests', N'U') IS NOT NULL
                    DELETE FROM dbo.MemberMatchInterests WHERE MemberId = @MemberId;
                IF OBJECT_ID(N'dbo.MemberMatchProfiles', N'U') IS NOT NULL
                    DELETE FROM dbo.MemberMatchProfiles WHERE MemberId = @MemberId;
                """;
            await using var cleanupCmd = Query(connection, transaction, cleanupMatchSql, Number("@MemberId", hardDelId));
            await cleanupCmd.ExecuteNonQueryAsync(cancellationToken);
        }

        var result = await ExecuteJsonAsync(connection, transaction, MembersProcedure, action, cancellationToken,
            Number("@TreeId", treeId), Number("@MemberId", memberId), Text("@SearchQuery", 150, search),
            Text("@JsonPayload", -1, payload), Number("@UserId", scopedUserId), Flag("@HardDelete", hardDelete));

        // A caught procedure error can already have rolled back the enclosing transaction.
        if (transaction is not null && result is not null && !Failed(result))
            await transaction.CommitAsync(cancellationToken);
        return new(result);
    }

    public async Task<ScopedResult> ExecuteTreeAsync(
        int userId, string action, CancellationToken cancellationToken, int? treeId = null,
        int? memberId = null, Guid? spaceId = null, string? payload = null, bool forceDelete = false)
    {
        var write = action is "CREATE_TREE_JSON" or "UPDATE_TREE_JSON" or "SET_DEFAULT_ROOT" or "DELETE_TREE";
        await using var connection = await database.OpenAsync(cancellationToken);
        await using var transaction = write
            ? (SqlTransaction)await connection.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken)
            : null;

        bool? canEdit = null;
        bool? canContribute = null;
        if (action == "CREATE_TREE_JSON")
        {
            const string activeUserSql = "SELECT 1 FROM dbo.Users WHERE UserId = @UserId AND IsActive = 1;";
            await using var userCheck = Query(connection, transaction, activeUserSql, Number("@UserId", userId));
            if (await userCheck.ExecuteScalarAsync(cancellationToken) is null)
                return new(null, 403, "User account is not active.");
            canEdit = true;
            canContribute = true;
        }
        else if (treeId is { } existingTreeId)
        {
            var access = await GetTreeAccessAsync(connection, transaction, existingTreeId, userId, cancellationToken);
            if (access is null)
                return new(null, 404, "Family tree not found.");
            if (write && action != "DELETE_TREE" && !access.CanEdit)
                return new(null, 403, "You do not have permission to edit this family tree.");
            if (action == "DELETE_TREE")
            {
                if (!access.Owner)
                    return new(null, 403, "Only the tree owner can delete a family tree.");
                if (forceDelete && access.Role != "Admin")
                    return new(null, 403, "Force deleting a non-empty tree requires the Admin role.");
            }
            else
            {
                canEdit = access.CanEdit;
                canContribute = access.CanContribute;
            }
        }

        if (action == "DELETE_TREE" && treeId is { } delTreeId)
        {
            const string cleanupTreeMatchSql = """
                IF OBJECT_ID(N'dbo.MemberMatchInterests', N'U') IS NOT NULL
                    DELETE FROM dbo.MemberMatchInterests WHERE MemberId IN (SELECT MemberId FROM dbo.FamilyMembers WHERE TreeId = @TreeId);
                IF OBJECT_ID(N'dbo.MemberMatchProfiles', N'U') IS NOT NULL
                    DELETE FROM dbo.MemberMatchProfiles WHERE TreeId = @TreeId;
                """;
            await using var cleanupTreeCmd = Query(connection, transaction, cleanupTreeMatchSql, Number("@TreeId", delTreeId));
            await cleanupTreeCmd.ExecuteNonQueryAsync(cancellationToken);
        }

        var result = await ExecuteJsonAsync(connection, transaction, TreeSpacesProcedure, action, cancellationToken,
            SpaceParameter("@SpaceId", spaceId), Number("@TreeId", treeId), Number("@MemberId", memberId),
            Number("@UserId", userId), Text("@JsonPayload", -1, payload), Flag("@ForceDelete", forceDelete));

        if (transaction is not null && result is not null && !Failed(result))
            await transaction.CommitAsync(cancellationToken);
        return new(result, CanEdit: canEdit, CanContribute: canContribute);
    }

    private static SqlParameter SpaceParameter(string name, Guid? value) =>
        new(name, SqlDbType.UniqueIdentifier) { Value = (object?)value ?? DBNull.Value };

    private static async Task<TreeAccess?> GetTreeAccessAsync(
        SqlConnection connection, SqlTransaction? transaction, int treeId, int userId, CancellationToken cancellationToken)
    {
        const string sql = """
            SELECT CONVERT(bit, CASE WHEN t.OwnerUserId = u.UserId THEN 1 ELSE 0 END), u.Role,
                CONVERT(bit, CASE WHEN m.TreeId = t.TreeId THEN 1 ELSE 0 END)
            FROM dbo.FamilyTrees t
            JOIN dbo.Users u ON u.UserId = @UserId AND u.IsActive = 1
            LEFT JOIN dbo.FamilyMembers m ON m.MemberId = u.LinkedMemberId AND m.IsDeleted = 0
            WHERE t.TreeId = @TreeId AND (t.OwnerUserId = u.UserId OR m.TreeId = t.TreeId OR u.Role = N'Admin');
            """;
        await using var command = Query(connection, transaction, sql, Number("@TreeId", treeId), Number("@UserId", userId));
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        return await reader.ReadAsync(cancellationToken)
            ? new(reader.GetBoolean(0), reader.GetString(1), reader.GetBoolean(2))
            : null;
    }

    private static async Task<bool> HasCrossTreeLinksAsync(
        SqlConnection connection, SqlTransaction? transaction, int treeId, int memberId, CancellationToken cancellationToken)
    {
        const string sql = """
            SELECT 1
            WHERE EXISTS (
                SELECT 1 FROM dbo.FamilyMembers m
                WHERE (m.FatherId = @MemberId OR m.MotherId = @MemberId) AND m.TreeId <> @TreeId)
            OR EXISTS (
                SELECT 1 FROM dbo.MemberPartnerships p
                JOIN dbo.FamilyMembers m ON m.MemberId = CASE WHEN p.Member1Id = @MemberId THEN p.Member2Id ELSE p.Member1Id END
                WHERE (p.Member1Id = @MemberId OR p.Member2Id = @MemberId) AND m.TreeId <> @TreeId)
            OR EXISTS (SELECT 1 FROM dbo.FamilyTrees WHERE DefaultRootMemberId = @MemberId AND TreeId <> @TreeId);
            """;
        await using var command = Query(connection, transaction, sql, Number("@TreeId", treeId), Number("@MemberId", memberId));
        return await command.ExecuteScalarAsync(cancellationToken) is not null;
    }

    private sealed record TreeAccess(bool Owner, string Role, bool Linked)
    {
        public bool CanContribute => Owner || Linked;
        public bool CanEdit => Owner || (Linked && Role is "Editor" or "Admin");
    }
}
