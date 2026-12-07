using System.Data;
using Microsoft.Data.SqlClient;
using static Vanshavali.Infrastructure.Persistence.StoredProcedureDatabase;

namespace Vanshavali.Infrastructure.Persistence;

public sealed class MemberAttachmentsStore(StoredProcedureDatabase database)
{
    public const int MaxAttachmentBytes = 2 * 1024 * 1024;

    public sealed record AttachmentItemDto(
        int AttachmentId,
        int MemberId,
        string Title,
        string Category,
        string FileName,
        string ContentType,
        long SizeBytes,
        string? Notes,
        int? UploadedByUserId,
        DateTime CreatedAtUtc);

    public sealed record AttachmentFileData(
        string FileName,
        string ContentType,
        byte[] FileBytes);

    public sealed record StoreResult<T>(T? Value, int? Status = null, string? Message = null);

    public async Task<StoreResult<IReadOnlyList<AttachmentItemDto>>> ListAsync(
        int userId, int treeId, int memberId, CancellationToken cancellationToken)
    {
        await using var connection = await database.OpenAsync(cancellationToken);
        var access = await GetTreeAccessAsync(connection, null, treeId, userId, cancellationToken);
        if (access is null)
            return new(null, 404, "Family tree not found.");

        const string existsSql = "SELECT 1 FROM dbo.FamilyMembers WHERE MemberId = @MemberId AND TreeId = @TreeId AND IsDeleted = 0;";
        await using (var existsCmd = Query(connection, null, existsSql, Number("@MemberId", memberId), Number("@TreeId", treeId)))
        {
            if (await existsCmd.ExecuteScalarAsync(cancellationToken) is null)
                return new(null, 404, "Family member not found.");
        }

        const string sql = """
            SELECT AttachmentId, MemberId, Title, Category, FileName, ContentType,
                   DATALENGTH(FileBytes) AS SizeBytes, Notes, UploadedByUserId, CreatedAtUtc
            FROM dbo.MemberAttachments
            WHERE TreeId = @TreeId AND MemberId = @MemberId
            ORDER BY CreatedAtUtc DESC, AttachmentId DESC;
            """;
        await using var cmd = Query(connection, null, sql, Number("@TreeId", treeId), Number("@MemberId", memberId));
        await using var reader = await cmd.ExecuteReaderAsync(cancellationToken);
        var items = new List<AttachmentItemDto>();
        while (await reader.ReadAsync(cancellationToken))
        {
            items.Add(new(
                reader.GetInt32(0),
                reader.GetInt32(1),
                reader.GetString(2),
                reader.GetString(3),
                reader.GetString(4),
                reader.GetString(5),
                reader.GetInt64(6),
                reader.IsDBNull(7) ? null : reader.GetString(7),
                reader.IsDBNull(8) ? null : reader.GetInt32(8),
                reader.GetDateTime(9)));
        }
        return new(items);
    }

    public async Task<StoreResult<AttachmentItemDto>> SaveAsync(
        int userId, int treeId, int memberId, string title, string category,
        string fileName, string contentType, byte[] bytes, string? notes, CancellationToken cancellationToken)
    {
        await using var connection = await database.OpenAsync(cancellationToken);
        await using var transaction = (SqlTransaction)await connection.BeginTransactionAsync(IsolationLevel.ReadCommitted, cancellationToken);

        var err = await CheckMemberWriteAccessAsync(connection, transaction, treeId, memberId, userId, cancellationToken);
        if (err is not null)
            return new(null, err.Value.Status, err.Value.Message);

        const string sql = """
            INSERT INTO dbo.MemberAttachments (TreeId, MemberId, UploadedByUserId, Title, Category, FileName, ContentType, FileBytes, Notes)
            OUTPUT INSERTED.AttachmentId, INSERTED.MemberId, INSERTED.Title, INSERTED.Category,
                   INSERTED.FileName, INSERTED.ContentType, DATALENGTH(INSERTED.FileBytes),
                   INSERTED.Notes, INSERTED.UploadedByUserId, INSERTED.CreatedAtUtc
            VALUES (@TreeId, @MemberId, @UploadedByUserId, @Title, @Category, @FileName, @ContentType, @FileBytes, @Notes);
            """;
        await using var cmd = Query(connection, transaction, sql,
            Number("@TreeId", treeId),
            Number("@MemberId", memberId),
            Number("@UploadedByUserId", userId),
            Text("@Title", 120, title),
            Text("@Category", 30, category),
            Text("@FileName", 180, fileName),
            Text("@ContentType", 80, contentType),
            new SqlParameter("@FileBytes", SqlDbType.VarBinary, -1) { Value = bytes },
            Text("@Notes", 300, NullIfBlank(notes)));

        await using var reader = await cmd.ExecuteReaderAsync(cancellationToken);
        if (!await reader.ReadAsync(cancellationToken))
            return new(null, 500, "Could not save attachment.");

        var dto = new AttachmentItemDto(
            reader.GetInt32(0),
            reader.GetInt32(1),
            reader.GetString(2),
            reader.GetString(3),
            reader.GetString(4),
            reader.GetString(5),
            reader.GetInt64(6),
            reader.IsDBNull(7) ? null : reader.GetString(7),
            reader.IsDBNull(8) ? null : reader.GetInt32(8),
            reader.GetDateTime(9));

        await reader.DisposeAsync();
        await transaction.CommitAsync(cancellationToken);
        return new(dto);
    }

    public async Task<StoreResult<AttachmentFileData>> ReadFileAsync(
        int userId, int treeId, int memberId, int attachmentId, CancellationToken cancellationToken)
    {
        await using var connection = await database.OpenAsync(cancellationToken);
        var access = await GetTreeAccessAsync(connection, null, treeId, userId, cancellationToken);
        if (access is null)
            return new(null, 404, "Family tree not found.");

        const string sql = """
            SELECT a.FileName, a.ContentType, a.FileBytes
            FROM dbo.MemberAttachments a
            INNER JOIN dbo.FamilyMembers m ON m.MemberId = a.MemberId AND m.TreeId = a.TreeId AND m.IsDeleted = 0
            WHERE a.AttachmentId = @AttachmentId AND a.TreeId = @TreeId AND a.MemberId = @MemberId;
            """;
        await using var cmd = Query(connection, null, sql,
            Number("@AttachmentId", attachmentId),
            Number("@TreeId", treeId),
            Number("@MemberId", memberId));
        await using var reader = await cmd.ExecuteReaderAsync(CommandBehavior.SequentialAccess | CommandBehavior.SingleRow, cancellationToken);
        if (!await reader.ReadAsync(cancellationToken))
            return new(null, 404, "Attachment not found.");

        var fileName = reader.GetString(0);
        var contentType = reader.GetString(1);
        var bytes = reader.GetFieldValue<byte[]>(2);
        return new(new AttachmentFileData(fileName, contentType, bytes));
    }

    public async Task<StoreResult<bool>> DeleteAsync(
        int userId, int treeId, int memberId, int attachmentId, CancellationToken cancellationToken)
    {
        await using var connection = await database.OpenAsync(cancellationToken);
        await using var transaction = (SqlTransaction)await connection.BeginTransactionAsync(IsolationLevel.ReadCommitted, cancellationToken);

        var err = await CheckMemberWriteAccessAsync(connection, transaction, treeId, memberId, userId, cancellationToken);
        if (err is not null)
        {
            const string ownerCheckSql = "SELECT UploadedByUserId FROM dbo.MemberAttachments WHERE AttachmentId = @AttachmentId AND TreeId = @TreeId AND MemberId = @MemberId;";
            await using var ownerCmd = Query(connection, transaction, ownerCheckSql,
                Number("@AttachmentId", attachmentId), Number("@TreeId", treeId), Number("@MemberId", memberId));
            var uploadedBy = await ownerCmd.ExecuteScalarAsync(cancellationToken);
            if (uploadedBy is null)
                return new(false, 404, "Attachment not found.");
            if (!Equals(uploadedBy, userId))
                return new(false, err.Value.Status, err.Value.Message);
        }

        const string delSql = """
            DELETE FROM dbo.MemberAttachments
            WHERE AttachmentId = @AttachmentId AND TreeId = @TreeId AND MemberId = @MemberId;
            """;
        await using var delCmd = Query(connection, transaction, delSql,
            Number("@AttachmentId", attachmentId), Number("@TreeId", treeId), Number("@MemberId", memberId));
        var rows = await delCmd.ExecuteNonQueryAsync(cancellationToken);
        if (rows == 0)
            return new(false, 404, "Attachment not found.");

        await transaction.CommitAsync(cancellationToken);
        return new(true);
    }

    private static async Task<TreeAccess?> GetTreeAccessAsync(
        SqlConnection connection, SqlTransaction? transaction, int treeId, int userId, CancellationToken cancellationToken)
    {
        const string sql = """
            SELECT CONVERT(bit, CASE WHEN t.OwnerUserId = u.UserId THEN 1 ELSE 0 END), u.Role
            FROM dbo.FamilyTrees t
            JOIN dbo.Users u ON u.UserId = @UserId AND u.IsActive = 1
            LEFT JOIN dbo.FamilyMembers m ON m.MemberId = u.LinkedMemberId AND m.IsDeleted = 0
            WHERE t.TreeId = @TreeId AND (t.OwnerUserId = u.UserId OR m.TreeId = t.TreeId);
            """;
        await using var cmd = Query(connection, transaction, sql, Number("@TreeId", treeId), Number("@UserId", userId));
        await using var reader = await cmd.ExecuteReaderAsync(cancellationToken);
        return await reader.ReadAsync(cancellationToken) ? new(reader.GetBoolean(0), reader.GetString(1)) : null;
    }

    private static async Task<(int Status, string Message)?> CheckMemberWriteAccessAsync(
        SqlConnection connection, SqlTransaction transaction, int treeId, int memberId, int userId,
        CancellationToken cancellationToken)
    {
        var access = await GetTreeAccessAsync(connection, transaction, treeId, userId, cancellationToken);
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
            : (403, "You can only update attachments for your own profile or family members that you added.");
    }

    private static string? NullIfBlank(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private sealed record TreeAccess(bool Owner, string Role);
}
