using System.Data;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.Data.SqlClient;
using Microsoft.Extensions.Configuration;
using static Vanshavali.Infrastructure.Persistence.StoredProcedureDatabase;

namespace Vanshavali.Infrastructure.Persistence;

public sealed class GmailSettingsStore(StoredProcedureDatabase database, IConfiguration configuration)
{
    private const byte PayloadVersion = 1;
    private const int NonceSize = 12;
    private const int TagSize = 16;
    private const int HeaderSize = 1 + NonceSize + TagSize;
    private static ReadOnlySpan<byte> PayloadPurpose => "Vanshavali.GmailSettings.v1"u8;

    public async Task<GmailSettingsStatus> ReadAsync(CancellationToken cancellationToken)
    {
        await using var connection = await database.OpenAsync(cancellationToken);
        await using var command = Query(connection, null,
            "SELECT EncryptedPayload, UpdatedAtUtc FROM dbo.GmailSettings WHERE Id = 1;");
        await using var reader = await command.ExecuteReaderAsync(CommandBehavior.SingleRow, cancellationToken);

        if (!await reader.ReadAsync(cancellationToken))
            return new GmailSettingsStatus(false, null, null, null);

        var settings = Decrypt(reader.GetFieldValue<byte[]>(0));
        return new GmailSettingsStatus(true, settings.SenderEmail, settings.SenderName,
            DateTime.SpecifyKind(reader.GetDateTime(1), DateTimeKind.Utc));
    }

    public async Task<(string SenderEmail, string SenderName, string AppPassword)?> TryReadCredentialsAsync(
        CancellationToken cancellationToken)
    {
        try
        {
            await using var connection = await database.OpenAsync(cancellationToken);
            await using var command = Query(connection, null,
                "SELECT EncryptedPayload FROM dbo.GmailSettings WHERE Id = 1;");
            await using var reader = await command.ExecuteReaderAsync(CommandBehavior.SingleRow, cancellationToken);
            if (!await reader.ReadAsync(cancellationToken))
                return null;

            var settings = Decrypt(reader.GetFieldValue<byte[]>(0));
            return (settings.SenderEmail, settings.SenderName, settings.AppPassword);
        }
        catch (GmailSettingsUnavailableException)
        {
            return null;
        }
    }

    public async Task<GmailSettingsStatus> SaveAsync(
        string senderEmail, string senderName, string appPassword, CancellationToken cancellationToken)
    {
        var payload = Encrypt(new GmailCredentials
        {
            SenderEmail = senderEmail,
            SenderName = senderName,
            AppPassword = appPassword
        });

        await using var connection = await database.OpenAsync(cancellationToken);
        await using var command = Query(connection, null, """
            SET NOCOUNT ON;
            SET XACT_ABORT ON;
            BEGIN TRANSACTION;

            UPDATE dbo.GmailSettings WITH (UPDLOCK, SERIALIZABLE)
            SET EncryptedPayload = @Payload, UpdatedAtUtc = SYSUTCDATETIME()
            WHERE Id = 1;

            IF @@ROWCOUNT = 0
                INSERT dbo.GmailSettings (Id, EncryptedPayload, UpdatedAtUtc)
                VALUES (1, @Payload, SYSUTCDATETIME());

            DECLARE @SavedAt datetime2(7);
            SELECT @SavedAt = UpdatedAtUtc FROM dbo.GmailSettings WHERE Id = 1;
            COMMIT TRANSACTION;
            SELECT @SavedAt;
            """, new SqlParameter("@Payload", SqlDbType.VarBinary, 4096) { Value = payload });

        var savedAt = (DateTime)(await command.ExecuteScalarAsync(cancellationToken)
            ?? throw new InvalidOperationException("The Gmail settings write did not return a timestamp."));

        return new GmailSettingsStatus(true, senderEmail, senderName, DateTime.SpecifyKind(savedAt, DateTimeKind.Utc));
    }

    public async Task DeleteAsync(CancellationToken cancellationToken)
    {
        await using var connection = await database.OpenAsync(cancellationToken);
        await using var command = Query(connection, null, "DELETE FROM dbo.GmailSettings WHERE Id = 1;");
        await command.ExecuteNonQueryAsync(cancellationToken);
    }

    private byte[] Encrypt(GmailCredentials credentials)
    {
        using var cipher = CreateCipher();
        var plaintext = JsonSerializer.SerializeToUtf8Bytes(credentials);
        try
        {
            var payload = new byte[HeaderSize + plaintext.Length];
            payload[0] = PayloadVersion;
            var nonce = payload.AsSpan(1, NonceSize);
            RandomNumberGenerator.Fill(nonce);
            cipher.Encrypt(nonce, plaintext, payload.AsSpan(HeaderSize),
                payload.AsSpan(1 + NonceSize, TagSize), PayloadPurpose);
            return payload;
        }
        finally
        {
            CryptographicOperations.ZeroMemory(plaintext);
        }
    }

    private GmailCredentials Decrypt(byte[] payload)
    {
        if (payload.Length <= HeaderSize || payload[0] != PayloadVersion)
            throw new GmailSettingsUnavailableException();

        using var cipher = CreateCipher();
        var plaintext = new byte[payload.Length - HeaderSize];
        try
        {
            cipher.Decrypt(payload.AsSpan(1, NonceSize), payload.AsSpan(HeaderSize),
                payload.AsSpan(1 + NonceSize, TagSize), plaintext, PayloadPurpose);
            return JsonSerializer.Deserialize<GmailCredentials>(plaintext)
                ?? throw new GmailSettingsUnavailableException();
        }
        catch (Exception exception) when (exception is CryptographicException or JsonException)
        {
            throw new GmailSettingsUnavailableException();
        }
        finally
        {
            CryptographicOperations.ZeroMemory(plaintext);
        }
    }

    private AesGcm CreateCipher()
    {
        Span<byte> key = stackalloc byte[32];
        try
        {
            if (!Convert.TryFromBase64String(configuration["GmailSettings:EncryptionKey"] ?? "", key, out var length)
                || length != key.Length)
                throw new GmailSettingsUnavailableException();

            return new AesGcm(key, TagSize);
        }
        finally
        {
            CryptographicOperations.ZeroMemory(key);
        }
    }

    private sealed class GmailCredentials
    {
        public required string SenderEmail { get; init; }
        public required string SenderName { get; init; }
        public required string AppPassword { get; init; }
    }
}

public sealed record GmailSettingsStatus(
    bool Configured,
    string? SenderEmail,
    string? SenderName,
    DateTime? UpdatedAtUtc);

public sealed class GmailSettingsUnavailableException()
    : Exception("The Gmail settings could not be encrypted or decrypted.") { }
