using System.Text.RegularExpressions;
using Microsoft.Data.SqlClient;

namespace Vanshavali.Infrastructure.Persistence;

public sealed class DatabaseBootstrapper(string connectionString)
{
    private static readonly string[] OrderedScripts =
    [
        "Vanshavali.Infrastructure.Database.00-base-schema.sql",
        "Vanshavali.Infrastructure.Database.01-stored-procedures.sql",
        "Vanshavali.Infrastructure.Database.create-gmail-settings.sql",
        "Vanshavali.Infrastructure.Database.create-user-profiles.sql",
        "Vanshavali.Infrastructure.Database.add-member-invites-and-locations.sql",
        "Vanshavali.Infrastructure.Database.add-member-places-and-photos.sql",
        "Vanshavali.Infrastructure.Database.add-member-approvals.sql",
        "Vanshavali.Infrastructure.Database.add-member-attachments.sql",
        "Vanshavali.Infrastructure.Database.add-notifications-and-selfservice.sql",
        "Vanshavali.Infrastructure.Database.add-tree-community-links.sql",
        "Vanshavali.Infrastructure.Database.add-matchmaker-profiles.sql",
    ];

    private static readonly Regex BatchSplitter = new(
        @"^\s*GO\s*;?\s*$",
        RegexOptions.Multiline | RegexOptions.IgnoreCase | RegexOptions.Compiled);

    private readonly SemaphoreSlim _gate = new(1, 1);
    private volatile bool _initialized;

    public async Task EnsureSchemaAsync(CancellationToken cancellationToken = default)
    {
        if (_initialized) return;

        await _gate.WaitAsync(cancellationToken);
        try
        {
            if (_initialized) return;

            var assembly = typeof(DatabaseBootstrapper).Assembly;
            await using var connection = new SqlConnection(connectionString);
            await connection.OpenAsync(cancellationToken);

            foreach (var resourceName in OrderedScripts)
            {
                await using var stream = assembly.GetManifestResourceStream(resourceName)
                    ?? throw new InvalidOperationException($"Missing embedded SQL resource '{resourceName}'.");
                using var reader = new StreamReader(stream);
                var sql = await reader.ReadToEndAsync(cancellationToken);

                foreach (var rawBatch in BatchSplitter.Split(sql))
                {
                    var batch = rawBatch.Trim();
                    if (string.IsNullOrEmpty(batch)) continue;

                    await using var command = new SqlCommand(batch, connection) { CommandTimeout = 60 };
                    await command.ExecuteNonQueryAsync(cancellationToken);
                }
            }

            _initialized = true;
        }
        finally
        {
            _gate.Release();
        }
    }

    public async Task TryApplyOneTimeSeedFileAsync(string seedFilePath, CancellationToken cancellationToken = default)
    {
        if (!File.Exists(seedFilePath)) return;

        await EnsureSchemaAsync(cancellationToken);
        await using var connection = new SqlConnection(connectionString);
        await connection.OpenAsync(cancellationToken);

        await using var countCmd = new SqlCommand(
            "IF EXISTS (SELECT 1 FROM dbo.Users) SELECT 1 ELSE SELECT 0;", connection);
        var hasUsers = Convert.ToInt32(await countCmd.ExecuteScalarAsync(cancellationToken)) > 0;

        if (!hasUsers)
        {
            var sql = await File.ReadAllTextAsync(seedFilePath, cancellationToken);
            foreach (var rawBatch in BatchSplitter.Split(sql))
            {
                var batch = rawBatch.Trim();
                if (string.IsNullOrEmpty(batch)) continue;

                await using var cmd = new SqlCommand(batch, connection) { CommandTimeout = 120 };
                await cmd.ExecuteNonQueryAsync(cancellationToken);
            }
        }

        try { File.Delete(seedFilePath); } catch { /* ignore if file locked */ }
    }

    public async Task<(bool Connected, int Tables, int Procedures, int Users, bool GmailConfigured, string? Error)> CheckHealthAsync(
        bool ensureSchemaIfConfigured, string? optionalSeedPath = null, CancellationToken cancellationToken = default)
    {
        try
        {
            if (ensureSchemaIfConfigured && !_initialized)
                await EnsureSchemaAsync(cancellationToken);

            if (ensureSchemaIfConfigured && !string.IsNullOrEmpty(optionalSeedPath))
                await TryApplyOneTimeSeedFileAsync(optionalSeedPath, cancellationToken);

            await using var connection = new SqlConnection(connectionString);
            await connection.OpenAsync(cancellationToken);

            const string sql = """
                SELECT
                    (SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_TYPE = N'BASE TABLE'),
                    (SELECT COUNT(*) FROM INFORMATION_SCHEMA.ROUTINES WHERE ROUTINE_TYPE = N'PROCEDURE'),
                    CASE WHEN OBJECT_ID(N'dbo.Users', N'U') IS NOT NULL
                         THEN (SELECT COUNT(*) FROM dbo.Users)
                         ELSE 0
                    END,
                    CASE WHEN OBJECT_ID(N'dbo.GmailSettings', N'U') IS NOT NULL
                              AND EXISTS (SELECT 1 FROM dbo.GmailSettings)
                         THEN CAST(1 AS BIT)
                         ELSE CAST(0 AS BIT)
                    END;
                """;
            await using var cmd = new SqlCommand(sql, connection);
            await using var reader = await cmd.ExecuteReaderAsync(cancellationToken);
            if (await reader.ReadAsync(cancellationToken))
                return (true, reader.GetInt32(0), reader.GetInt32(1), reader.GetInt32(2), reader.GetBoolean(3), null);

            return (true, 0, 0, 0, false, null);
        }
        catch (Exception ex)
        {
            return (false, 0, 0, 0, false, ex.Message);
        }
    }
}
