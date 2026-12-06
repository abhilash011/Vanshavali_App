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

    public async Task<(bool Connected, int Tables, int Procedures, string? Error)> CheckHealthAsync(
        bool ensureSchemaIfConfigured, CancellationToken cancellationToken = default)
    {
        try
        {
            if (ensureSchemaIfConfigured && !_initialized)
                await EnsureSchemaAsync(cancellationToken);

            await using var connection = new SqlConnection(connectionString);
            await connection.OpenAsync(cancellationToken);

            const string sql = """
                SELECT
                    (SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_TYPE = N'BASE TABLE'),
                    (SELECT COUNT(*) FROM INFORMATION_SCHEMA.ROUTINES WHERE ROUTINE_TYPE = N'PROCEDURE');
                """;
            await using var cmd = new SqlCommand(sql, connection);
            await using var reader = await cmd.ExecuteReaderAsync(cancellationToken);
            if (await reader.ReadAsync(cancellationToken))
                return (true, reader.GetInt32(0), reader.GetInt32(1), null);

            return (true, 0, 0, null);
        }
        catch (Exception ex)
        {
            return (false, 0, 0, ex.Message);
        }
    }
}
