using System.Data;
using System.Text.Json;
using Microsoft.Data.SqlClient;
using static Vanshavali.Infrastructure.Persistence.StoredProcedureDatabase;

namespace Vanshavali.Infrastructure.Persistence;

public sealed class FamilyProcedureStore(StoredProcedureDatabase database)
{
    public sealed record TreeSummary(int TreeId, string TreeName, string? Description, int? DefaultRootMemberId);
    public sealed record ScopedResult(JsonElement? Body, int? Status = null, string? Message = null);

    public async Task<IReadOnlyList<TreeSummary>> ListTreesAsync(int userId, CancellationToken cancellationToken)
    {
        const string sql = """
            SELECT t.TreeId, t.TreeName, t.Description, t.DefaultRootMemberId
            FROM dbo.FamilyTrees t
            WHERE t.OwnerUserId = @UserId OR EXISTS (
                SELECT 1 FROM dbo.Users u
                JOIN dbo.FamilyMembers m ON m.MemberId = u.LinkedMemberId
                WHERE u.UserId = @UserId AND u.IsActive = 1 AND m.TreeId = t.TreeId AND m.IsDeleted = 0)
            ORDER BY t.TreeName, t.TreeId;
            """;
        await using var connection = await database.OpenAsync(cancellationToken);
        await using var command = Query(connection, null, sql, Number("@UserId", userId));
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        var trees = new List<TreeSummary>();
        while (await reader.ReadAsync(cancellationToken))
            trees.Add(new(reader.GetInt32(0), reader.GetString(1), reader.IsDBNull(2) ? null : reader.GetString(2),
                reader.IsDBNull(3) ? null : reader.GetInt32(3)));
        return trees;
    }

    public async Task<ScopedResult> ExecuteAsync(
        int userId, int treeId, string action, CancellationToken cancellationToken, int? memberId = null,
        string? search = null, string? payload = null, IReadOnlySet<int>? relatedIds = null, bool hardDelete = false)
    {
        var write = action is "CREATE_JSON" or "UPDATE_JSON" or "IMPORT_JSON" or "DELETE" or "RESTORE";
        await using var connection = await database.OpenAsync(cancellationToken);
        await using var transaction = (SqlTransaction)await connection.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);

        var access = await GetTreeAccessAsync(connection, transaction, treeId, userId, cancellationToken);
        if (access is null)
            return new(null, 404, "Family tree not found.");
        if (write && !access.Owner && access.Role is not ("Editor" or "Admin"))
            return new(null, 403, "You do not have permission to edit this family tree.");
        if (hardDelete && (!access.Owner || access.Role != "Admin"))
            return new(null, 403, "Permanent removal requires a tree owner with the Admin role.");

        if (memberId is { } id)
        {
            const string memberSql = """
                SELECT 1 FROM dbo.FamilyMembers
                WHERE MemberId = @MemberId AND TreeId = @TreeId
                  AND (@IncludeDeleted = 1 OR IsDeleted = 0)
                  AND (@DeletedOnly = 0 OR IsDeleted = 1);
                """;
            await using var member = Query(connection, transaction, memberSql,
                Number("@MemberId", id), Number("@TreeId", treeId),
                Flag("@IncludeDeleted", action == "RESTORE" || hardDelete), Flag("@DeletedOnly", action == "RESTORE"));
            if (await member.ExecuteScalarAsync(cancellationToken) is null)
                return new(null, 404, "Family member not found.");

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

        var result = await ExecuteJsonAsync(connection, transaction, MembersProcedure, action, cancellationToken,
            Number("@TreeId", treeId), Number("@MemberId", memberId), Text("@SearchQuery", 150, search),
            Text("@JsonPayload", -1, payload), Number("@UserId", userId), Flag("@HardDelete", hardDelete));

        // A caught procedure error can already have rolled back the enclosing transaction.
        if (result is not null && !Failed(result))
            await transaction.CommitAsync(cancellationToken);
        return new(result);
    }

    private static async Task<TreeAccess?> GetTreeAccessAsync(
        SqlConnection connection, SqlTransaction transaction, int treeId, int userId, CancellationToken cancellationToken)
    {
        const string sql = """
            SELECT CONVERT(bit, CASE WHEN t.OwnerUserId = u.UserId THEN 1 ELSE 0 END), u.Role
            FROM dbo.FamilyTrees t
            JOIN dbo.Users u ON u.UserId = @UserId AND u.IsActive = 1
            LEFT JOIN dbo.FamilyMembers m ON m.MemberId = u.LinkedMemberId AND m.IsDeleted = 0
            WHERE t.TreeId = @TreeId AND (t.OwnerUserId = u.UserId OR m.TreeId = t.TreeId);
            """;
        await using var command = Query(connection, transaction, sql, Number("@TreeId", treeId), Number("@UserId", userId));
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        return await reader.ReadAsync(cancellationToken) ? new(reader.GetBoolean(0), reader.GetString(1)) : null;
    }

    private static async Task<bool> HasCrossTreeLinksAsync(
        SqlConnection connection, SqlTransaction transaction, int treeId, int memberId, CancellationToken cancellationToken)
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

    private sealed record TreeAccess(bool Owner, string Role);
}
