using System.Data;
using System.Text;
using System.Text.Json;
using Microsoft.Data.SqlClient;

namespace Vanshavali.Infrastructure.Persistence;

public sealed class StoredProcedureDatabase(string connectionString)
{
    public const string AuthProcedure = "dbo.usp_Auth_CRUD";
    public const string MembersProcedure = "dbo.usp_FamilyMember_CRUD";
    public const string TreeSpacesProcedure = "dbo.usp_TreeSpace_CRUD";

    public async Task<SqlConnection> OpenAsync(CancellationToken cancellationToken)
    {
        var connection = new SqlConnection(connectionString);
        try
        {
            await connection.OpenAsync(cancellationToken);
            return connection;
        }
        catch
        {
            await connection.DisposeAsync();
            throw;
        }
    }

    public async Task<JsonElement?> AuthAsync(string action, CancellationToken cancellationToken, params SqlParameter[] parameters)
    {
        await using var connection = await OpenAsync(cancellationToken);
        return await ExecuteJsonAsync(connection, null, AuthProcedure, action, cancellationToken, parameters);
    }

    public static async Task<JsonElement?> ExecuteJsonAsync(
        SqlConnection connection, SqlTransaction? transaction, string procedure, string action,
        CancellationToken cancellationToken, params SqlParameter[] parameters)
    {
        await using var command = Query(connection, transaction, procedure, parameters);
        command.CommandType = CommandType.StoredProcedure;
        command.Parameters.Add(Text("@Action", 30, action));
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);

        // SQL Server can split a FOR JSON document across several result rows.
        var json = new StringBuilder();
        while (await reader.ReadAsync(cancellationToken))
        {
            if (!reader.IsDBNull(0))
                json.Append(reader.GetString(0));
        }

        if (json.Length == 0)
            return null;

        using var document = JsonDocument.Parse(json.ToString());
        return document.RootElement.Clone();
    }

    public static SqlCommand Query(
        SqlConnection connection, SqlTransaction? transaction, string sql, params SqlParameter[] parameters)
    {
        var command = new SqlCommand(sql, connection, transaction);
        command.Parameters.AddRange(parameters);
        return command;
    }

    public static bool Failed(JsonElement? result) =>
        result is { ValueKind: JsonValueKind.Object } json &&
        json.TryGetProperty("success", out var success) && success.ValueKind == JsonValueKind.False;

    public static int? ErrorCode(JsonElement result) =>
        result.TryGetProperty("errorCode", out var code) && code.TryGetInt32(out var value) ? value : null;

    public static SqlParameter Text(string name, int size, string? value) =>
        new(name, SqlDbType.NVarChar, size) { Value = (object?)value ?? DBNull.Value };

    public static SqlParameter Number(string name, int? value) =>
        new(name, SqlDbType.Int) { Value = (object?)value ?? DBNull.Value };

    public static SqlParameter Flag(string name, bool value) =>
        new(name, SqlDbType.Bit) { Value = value };
}
