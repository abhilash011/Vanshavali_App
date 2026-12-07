using Microsoft.Data.SqlClient;
using static Vanshavali.Infrastructure.Persistence.StoredProcedureDatabase;

namespace Vanshavali.Infrastructure.Persistence;

public sealed class NotificationsStore(StoredProcedureDatabase database)
{
    public sealed record NotificationDto(
        int NotificationId,
        int? TreeId,
        int? MemberId,
        string Kind,
        string Title,
        string Message,
        bool IsRead,
        DateTime CreatedAtUtc);

    public sealed record NotificationFeedDto(
        int UnreadCount,
        IReadOnlyList<NotificationDto> Items);

    public async Task<NotificationFeedDto> ListForUserAsync(int userId, CancellationToken cancellationToken)
    {
        await using var connection = await database.OpenAsync(cancellationToken);
        const string sql = """
            SELECT TOP (40) NotificationId, TreeId, MemberId, Kind, Title, Message, IsRead, CreatedAtUtc
            FROM dbo.UserNotifications
            WHERE UserId = @UserId
            ORDER BY IsRead ASC, CreatedAtUtc DESC, NotificationId DESC;
            """;
        await using var cmd = Query(connection, null, sql, Number("@UserId", userId));
        await using var reader = await cmd.ExecuteReaderAsync(cancellationToken);
        var items = new List<NotificationDto>();
        var unread = 0;
        while (await reader.ReadAsync(cancellationToken))
        {
            var isRead = reader.GetBoolean(6);
            if (!isRead) unread++;
            items.Add(new(
                reader.GetInt32(0),
                reader.IsDBNull(1) ? null : reader.GetInt32(1),
                reader.IsDBNull(2) ? null : reader.GetInt32(2),
                reader.GetString(3),
                reader.GetString(4),
                reader.GetString(5),
                isRead,
                reader.GetDateTime(7)));
        }
        return new(unread, items);
    }

    public async Task<bool> MarkReadAsync(int userId, int notificationId, CancellationToken cancellationToken)
    {
        await using var connection = await database.OpenAsync(cancellationToken);
        const string sql = "UPDATE dbo.UserNotifications SET IsRead = 1 WHERE NotificationId = @NotificationId AND UserId = @UserId;";
        await using var cmd = Query(connection, null, sql, Number("@NotificationId", notificationId), Number("@UserId", userId));
        return await cmd.ExecuteNonQueryAsync(cancellationToken) > 0;
    }

    public async Task MarkAllReadAsync(int userId, CancellationToken cancellationToken)
    {
        await using var connection = await database.OpenAsync(cancellationToken);
        const string sql = "UPDATE dbo.UserNotifications SET IsRead = 1 WHERE UserId = @UserId AND IsRead = 0;";
        await using var cmd = Query(connection, null, sql, Number("@UserId", userId));
        await cmd.ExecuteNonQueryAsync(cancellationToken);
    }

    public async Task TryNotifyTreeStakeholdersAsync(
        int treeId, int? memberId, int? actorUserId, string kind, string title, string message,
        CancellationToken cancellationToken)
    {
        try
        {
            await using var connection = await database.OpenAsync(cancellationToken);
            const string recipientSql = """
                SELECT DISTINCT u.UserId
                FROM dbo.Users u
                INNER JOIN dbo.FamilyTrees t ON t.TreeId = @TreeId
                LEFT JOIN dbo.FamilyMembers m ON m.MemberId = @MemberId AND m.TreeId = @TreeId AND m.IsDeleted = 0
                WHERE u.IsActive = 1
                  AND (@ActorUserId IS NULL OR u.UserId <> @ActorUserId)
                  AND (
                      u.UserId = t.OwnerUserId
                      OR u.UserId = m.CreatedByUserId
                      OR (@MemberId IS NOT NULL AND u.LinkedMemberId = @MemberId)
                  );
                """;
            var recipientIds = new List<int>();
            await using (var recCmd = Query(connection, null, recipientSql,
                Number("@TreeId", treeId), Number("@MemberId", memberId), Number("@ActorUserId", actorUserId)))
            await using (var reader = await recCmd.ExecuteReaderAsync(cancellationToken))
            {
                while (await reader.ReadAsync(cancellationToken))
                    recipientIds.Add(reader.GetInt32(0));
            }

            const string insertSql = """
                INSERT INTO dbo.UserNotifications (UserId, TreeId, MemberId, Kind, Title, Message)
                VALUES (@UserId, @TreeId, @MemberId, @Kind, @Title, @Message);
                """;
            foreach (var uid in recipientIds)
            {
                await using var insCmd = Query(connection, null, insertSql,
                    Number("@UserId", uid),
                    Number("@TreeId", treeId),
                    Number("@MemberId", memberId),
                    Text("@Kind", 40, kind),
                    Text("@Title", 140, title),
                    Text("@Message", 400, message));
                await insCmd.ExecuteNonQueryAsync(cancellationToken);
            }
        }
        catch (SqlException)
        {
            // Keep primary tree/auth workflows resilient if notifications table is unavailable.
        }
    }
}
