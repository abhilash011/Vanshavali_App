using System.Data;
using System.Globalization;
using Microsoft.Data.SqlClient;
using static Vanshavali.Infrastructure.Persistence.StoredProcedureDatabase;

namespace Vanshavali.Infrastructure.Persistence;

public sealed class UserProfileStore(StoredProcedureDatabase database)
{
    public const int FullNameLength = 150;
    public const int EmailLength = 150;
    public const int NicknameLength = 100;
    public const int CityLength = 150;
    public const int BioLength = 1000;
    public const int PhoneLength = 30;
    public const int OccupationLength = 120;
    public const int BirthplaceLength = 150;
    public const int BloodGroupLength = 10;
    public const int MaxPhotoBytes = 2 * 1024 * 1024;

    private const string ReadProfileSql = """
        SELECT u.UserId, u.Username, u.Email, u.FullName, u.Role,
               p.Nickname, COALESCE(p.City, m.City), p.Bio,
               CAST(CASE
                   WHEN p.PhotoBytes IS NOT NULL THEN 1
                   WHEN m.MemberId IS NOT NULL AND EXISTS (SELECT 1 FROM dbo.MemberPhotos mp WHERE mp.MemberId = m.MemberId) THEN 1
                   ELSE 0
               END AS bit),
               m.MemberId, m.TreeId, t.TreeName, inv.ReferNo,
               m.Gender, CONVERT(VARCHAR(10), m.DateOfBirth, 23),
               m.BloodGroup, m.Occupation, m.Birthplace, m.Phone, m.Notes
        FROM dbo.Users AS u
        LEFT JOIN dbo.UserProfiles AS p ON p.UserId = u.UserId
        LEFT JOIN dbo.MemberInvitations AS inv ON inv.AcceptedByUserId = u.UserId
        LEFT JOIN dbo.FamilyMembers AS m ON m.MemberId = COALESCE(u.LinkedMemberId, inv.MemberId) AND m.IsDeleted = 0
        LEFT JOIN dbo.FamilyTrees AS t ON t.TreeId = m.TreeId
        WHERE u.UserId = @UserId;
        """;

    public async Task<UserProfile?> ReadAsync(int userId, CancellationToken cancellationToken)
    {
        await using var connection = await database.OpenAsync(cancellationToken);
        return await ReadAsync(connection, null, userId, cancellationToken);
    }

    public async Task<ProfileSaveResult> SaveAsync(
        int userId,
        UpdateProfileInput input,
        CancellationToken cancellationToken)
    {
        await using var connection = await database.OpenAsync(cancellationToken);
        await using var transaction = (SqlTransaction)await connection.BeginTransactionAsync(IsolationLevel.ReadCommitted, cancellationToken);

        var normalizedEmail = NullIfBlank(input.Email);
        if (normalizedEmail is not null)
        {
            await using var emailCheck = Query(connection, transaction,
                "SELECT 1 FROM dbo.Users WHERE LOWER(Email) = LOWER(@Email) AND UserId <> @UserId;",
                Text("@Email", EmailLength, normalizedEmail), Number("@UserId", userId));
            if (await emailCheck.ExecuteScalarAsync(cancellationToken) is not null)
                return new(null, 409, "That email address is already used by another account.");
        }

        await using (var updateUser = Query(connection, transaction, """
            UPDATE dbo.Users
            SET FullName = @FullName,
                Email = COALESCE(@Email, Email),
                UpdatedAtUtc = SYSUTCDATETIME()
            WHERE UserId = @UserId;

            IF @@ROWCOUNT > 0
            BEGIN
                UPDATE dbo.UserProfiles
                SET Nickname = @Nickname, City = @City, Bio = @Bio
                WHERE UserId = @UserId;

                IF @@ROWCOUNT = 0
                    INSERT dbo.UserProfiles (UserId, Nickname, City, Bio)
                    VALUES (@UserId, @Nickname, @City, @Bio);
            END;
            """,
            Number("@UserId", userId),
            Text("@FullName", FullNameLength, input.FullName.Trim()),
            Text("@Email", EmailLength, normalizedEmail),
            Text("@Nickname", NicknameLength, NullIfBlank(input.Nickname)),
            Text("@City", CityLength, NullIfBlank(input.City)),
            Text("@Bio", BioLength, NullIfBlank(input.Bio))))
        {
            await updateUser.ExecuteNonQueryAsync(cancellationToken);
        }

        int? linkedMemberId = null;
        int? linkedTreeId = null;
        await using (var linkCmd = Query(connection, transaction, """
            SELECT m.MemberId, m.TreeId
            FROM dbo.Users u
            LEFT JOIN dbo.MemberInvitations inv ON inv.AcceptedByUserId = u.UserId
            INNER JOIN dbo.FamilyMembers m ON m.MemberId = COALESCE(u.LinkedMemberId, inv.MemberId) AND m.IsDeleted = 0
            WHERE u.UserId = @UserId;
            """, Number("@UserId", userId)))
        await using (var linkReader = await linkCmd.ExecuteReaderAsync(CommandBehavior.SingleRow, cancellationToken))
        {
            if (await linkReader.ReadAsync(cancellationToken))
            {
                linkedMemberId = linkReader.GetInt32(0);
                linkedTreeId = linkReader.GetInt32(1);
            }
        }

        if (linkedMemberId is int memberId && linkedTreeId is int treeId)
        {
            DateTime? parsedDob = DateTime.TryParseExact(input.Dob?.Trim(), "yyyy-MM-dd",
                CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d : null;
            var normalizedGender = input.Gender?.Trim().ToLowerInvariant() is "male" or "female" or "other"
                ? input.Gender.Trim().ToLowerInvariant()
                : null;

            await using var memberCmd = Query(connection, transaction, """
                UPDATE dbo.FamilyMembers
                SET FullName     = @FullName,
                    Email        = COALESCE(@Email, Email),
                    Phone        = @Phone,
                    Gender       = COALESCE(@Gender, Gender),
                    DateOfBirth  = @Dob,
                    BloodGroup   = @BloodGroup,
                    Occupation   = @Occupation,
                    Birthplace   = @Birthplace,
                    City         = @City,
                    Notes        = @Notes,
                    UpdatedAtUtc = SYSUTCDATETIME()
                WHERE MemberId = @MemberId AND TreeId = @TreeId AND IsDeleted = 0;

                IF @Email IS NOT NULL
                BEGIN
                    UPDATE dbo.MemberInvitations
                    SET Email = @Email
                    WHERE MemberId = @MemberId;
                END;
                """,
                Number("@MemberId", memberId),
                Number("@TreeId", treeId),
                Text("@FullName", FullNameLength, input.FullName.Trim()),
                Text("@Email", EmailLength, normalizedEmail),
                Text("@Phone", PhoneLength, NullIfBlank(input.Phone)),
                Text("@Gender", 10, normalizedGender),
                new SqlParameter("@Dob", SqlDbType.Date) { Value = parsedDob is { } dobVal ? dobVal : DBNull.Value },
                Text("@BloodGroup", BloodGroupLength, NullIfBlank(input.BloodGroup)),
                Text("@Occupation", OccupationLength, NullIfBlank(input.Occupation)),
                Text("@Birthplace", BirthplaceLength, NullIfBlank(input.Birthplace)),
                Text("@City", CityLength, NullIfBlank(input.City)),
                Text("@Notes", -1, NullIfBlank(input.Notes)));
            await memberCmd.ExecuteNonQueryAsync(cancellationToken);

            if (input.Places is not null)
            {
                await using (var delPlaces = Query(connection, transaction,
                    "DELETE FROM dbo.MemberLocationPlaces WHERE TreeId = @TreeId AND MemberId = @MemberId;",
                    Number("@TreeId", treeId), Number("@MemberId", memberId)))
                {
                    await delPlaces.ExecuteNonQueryAsync(cancellationToken);
                }

                const string insPlaceSql = """
                    INSERT INTO dbo.MemberLocationPlaces (TreeId, MemberId, PlaceLabel, Latitude, Longitude, Notes)
                    VALUES (@TreeId, @MemberId, @PlaceLabel, @Latitude, @Longitude, @Notes);
                    """;
                foreach (var place in input.Places)
                {
                    await using var ins = Query(connection, transaction, insPlaceSql,
                        Number("@TreeId", treeId),
                        Number("@MemberId", memberId),
                        Text("@PlaceLabel", 80, place.PlaceLabel.Trim()),
                        Coord("@Latitude", place.Latitude),
                        Coord("@Longitude", place.Longitude),
                        Text("@Notes", 200, NullIfBlank(place.Notes)));
                    await ins.ExecuteNonQueryAsync(cancellationToken);
                }
            }
        }

        var profile = await ReadAsync(connection, transaction, userId, cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return new(profile);
    }

    public async Task<UserAuthCredentials?> ReadAuthCredentialsAsync(int userId, CancellationToken cancellationToken)
    {
        await using var connection = await database.OpenAsync(cancellationToken);
        await using var command = Query(connection, null, """
            SELECT Username, PasswordHash, IsActive,
                   CAST(CASE WHEN LockoutEndUtc IS NOT NULL AND LockoutEndUtc > SYSUTCDATETIME() THEN 1 ELSE 0 END AS bit)
            FROM dbo.Users
            WHERE UserId = @UserId;
            """, Number("@UserId", userId));
        await using var reader = await command.ExecuteReaderAsync(CommandBehavior.SingleRow, cancellationToken);
        if (!await reader.ReadAsync(cancellationToken))
            return null;

        return new(
            reader.GetString(0),
            reader.IsDBNull(1) ? string.Empty : reader.GetString(1),
            reader.GetBoolean(2),
            reader.GetBoolean(3));
    }

    public async Task<bool> UpdatePasswordHashAsync(
        int userId, string expectedPasswordHash, string passwordHash, CancellationToken cancellationToken)
    {
        await using var connection = await database.OpenAsync(cancellationToken);
        await using var command = Query(connection, null, """
            UPDATE dbo.Users
            SET PasswordHash = @PasswordHash, UpdatedAtUtc = SYSUTCDATETIME()
            WHERE UserId = @UserId AND IsActive = 1
              AND (LockoutEndUtc IS NULL OR LockoutEndUtc <= SYSUTCDATETIME())
              AND CONVERT(varbinary(510), PasswordHash) = CONVERT(varbinary(510), @ExpectedPasswordHash);
            """,
            Number("@UserId", userId),
            Text("@ExpectedPasswordHash", 255, expectedPasswordHash),
            Text("@PasswordHash", 255, passwordHash));
        return await command.ExecuteNonQueryAsync(cancellationToken) > 0;
    }

    public async Task<UserProfilePhoto?> ReadPhotoAsync(int userId, CancellationToken cancellationToken)
    {
        await using var connection = await database.OpenAsync(cancellationToken);
        await using var command = Query(connection, null, """
            SELECT p.PhotoBytes, p.PhotoContentType
            FROM dbo.UserProfiles p
            WHERE p.UserId = @UserId AND p.PhotoBytes IS NOT NULL;
            """, Number("@UserId", userId));
        await using (var reader = await command.ExecuteReaderAsync(CommandBehavior.SingleRow, cancellationToken))
        {
            if (await reader.ReadAsync(cancellationToken))
                return new UserProfilePhoto(reader.GetFieldValue<byte[]>(0), reader.GetString(1));
        }

        await using var memberPhotoCmd = Query(connection, null, """
            SELECT mp.PhotoBytes, mp.ContentType
            FROM dbo.Users u
            LEFT JOIN dbo.MemberInvitations inv ON inv.AcceptedByUserId = u.UserId
            INNER JOIN dbo.FamilyMembers m ON m.MemberId = COALESCE(u.LinkedMemberId, inv.MemberId) AND m.IsDeleted = 0
            INNER JOIN dbo.MemberPhotos mp ON mp.MemberId = m.MemberId AND mp.TreeId = m.TreeId
            WHERE u.UserId = @UserId;
            """, Number("@UserId", userId));
        await using var memberReader = await memberPhotoCmd.ExecuteReaderAsync(CommandBehavior.SingleRow, cancellationToken);
        return await memberReader.ReadAsync(cancellationToken)
            ? new UserProfilePhoto(memberReader.GetFieldValue<byte[]>(0), memberReader.GetString(1))
            : null;
    }

    public async Task<bool> SavePhotoAsync(
        int userId, byte[] bytes, string contentType, CancellationToken cancellationToken)
    {
        await using var connection = await database.OpenAsync(cancellationToken);
        await using var transaction = (SqlTransaction)await connection.BeginTransactionAsync(IsolationLevel.ReadCommitted, cancellationToken);

        await using var command = Query(connection, transaction, """
            IF NOT EXISTS (SELECT 1 FROM dbo.Users WITH (UPDLOCK, HOLDLOCK) WHERE UserId = @UserId)
                RETURN;

            UPDATE dbo.UserProfiles
            SET PhotoBytes = @PhotoBytes, PhotoContentType = @PhotoContentType
            WHERE UserId = @UserId;

            IF @@ROWCOUNT = 0
                INSERT dbo.UserProfiles (UserId, PhotoBytes, PhotoContentType)
                VALUES (@UserId, @PhotoBytes, @PhotoContentType);

            SELECT u.LinkedMemberId, m.TreeId
            FROM dbo.Users u
            LEFT JOIN dbo.MemberInvitations inv ON inv.AcceptedByUserId = u.UserId
            LEFT JOIN dbo.FamilyMembers m ON m.MemberId = COALESCE(u.LinkedMemberId, inv.MemberId) AND m.IsDeleted = 0
            WHERE u.UserId = @UserId;
            """, Number("@UserId", userId),
            new SqlParameter("@PhotoBytes", SqlDbType.VarBinary, -1) { Value = bytes },
            new SqlParameter("@PhotoContentType", SqlDbType.VarChar, 60) { Value = contentType });

        int? linkedMemberId = null;
        int? linkedTreeId = null;
        var userExists = false;
        await using (var reader = await command.ExecuteReaderAsync(cancellationToken))
        {
            if (await reader.ReadAsync(cancellationToken))
            {
                userExists = true;
                linkedMemberId = reader.IsDBNull(0) ? null : reader.GetInt32(0);
                linkedTreeId = reader.IsDBNull(1) ? null : reader.GetInt32(1);
            }
        }

        if (!userExists)
            return false;

        if (linkedMemberId is int memberId && linkedTreeId is int treeId)
        {
            var version = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            var photoUrl = string.Create(CultureInfo.InvariantCulture,
                $"/api/v1/family-trees/{treeId}/members/{memberId}/photo?v={version}");
            await using var syncMember = Query(connection, transaction, """
                MERGE dbo.MemberPhotos AS tgt
                USING (SELECT @MemberId AS MemberId) AS src
                   ON tgt.MemberId = src.MemberId
                WHEN MATCHED THEN
                    UPDATE SET TreeId = @TreeId, ContentType = @ContentType, PhotoBytes = @PhotoBytes, UpdatedAtUtc = SYSUTCDATETIME()
                WHEN NOT MATCHED THEN
                    INSERT (MemberId, TreeId, ContentType, PhotoBytes)
                    VALUES (@MemberId, @TreeId, @ContentType, @PhotoBytes);

                UPDATE dbo.FamilyMembers
                SET PhotoUrl = @PhotoUrl, UpdatedAtUtc = SYSUTCDATETIME()
                WHERE MemberId = @MemberId AND TreeId = @TreeId AND IsDeleted = 0;
                """,
                Number("@MemberId", memberId),
                Number("@TreeId", treeId),
                Text("@ContentType", 60, contentType),
                new SqlParameter("@PhotoBytes", SqlDbType.VarBinary, -1) { Value = bytes },
                Text("@PhotoUrl", 500, photoUrl));
            await syncMember.ExecuteNonQueryAsync(cancellationToken);
        }

        await transaction.CommitAsync(cancellationToken);
        return true;
    }

    public async Task DeletePhotoAsync(int userId, CancellationToken cancellationToken)
    {
        await using var connection = await database.OpenAsync(cancellationToken);
        await using var command = Query(connection, null, """
            UPDATE dbo.UserProfiles
            SET PhotoBytes = NULL, PhotoContentType = NULL
            WHERE UserId = @UserId AND PhotoBytes IS NOT NULL;

            DELETE mp
            FROM dbo.MemberPhotos mp
            INNER JOIN dbo.Users u ON u.UserId = @UserId
            LEFT JOIN dbo.MemberInvitations inv ON inv.AcceptedByUserId = u.UserId
            WHERE mp.MemberId = COALESCE(u.LinkedMemberId, inv.MemberId);

            UPDATE m
            SET PhotoUrl = NULL, UpdatedAtUtc = SYSUTCDATETIME()
            FROM dbo.FamilyMembers m
            INNER JOIN dbo.Users u ON u.UserId = @UserId
            LEFT JOIN dbo.MemberInvitations inv ON inv.AcceptedByUserId = u.UserId
            WHERE m.MemberId = COALESCE(u.LinkedMemberId, inv.MemberId) AND m.IsDeleted = 0;
            """, Number("@UserId", userId));
        await command.ExecuteNonQueryAsync(cancellationToken);
    }

    public async Task<ProfileSaveResult> ClaimInviteAsync(int userId, string referNo, CancellationToken cancellationToken)
    {
        var cleanRefer = referNo.Trim().ToUpperInvariant();
        if (string.IsNullOrWhiteSpace(cleanRefer))
            return new(null, 400, "Enter a valid Reference No.");

        await using var connection = await database.OpenAsync(cancellationToken);
        await using var transaction = (SqlTransaction)await connection.BeginTransactionAsync(IsolationLevel.ReadCommitted, cancellationToken);

        string? userEmail = null;
        int? currentLinked = null;
        await using (var uCmd = Query(connection, transaction,
            "SELECT Email, LinkedMemberId FROM dbo.Users WITH (UPDLOCK) WHERE UserId = @UserId AND IsActive = 1;",
            Number("@UserId", userId)))
        await using (var r = await uCmd.ExecuteReaderAsync(CommandBehavior.SingleRow, cancellationToken))
        {
            if (!await r.ReadAsync(cancellationToken))
                return new(null, 404, "Account not found.");
            userEmail = r.IsDBNull(0) ? null : r.GetString(0);
            currentLinked = r.IsDBNull(1) ? null : r.GetInt32(1);
        }

        if (currentLinked is not null)
            return new(null, 409, "Your account is already linked to a family tree member.");

        int memberId, treeId;
        string status;
        await using (var invCmd = Query(connection, transaction, """
            SELECT i.MemberId, i.TreeId, i.Status
            FROM dbo.MemberInvitations i WITH (UPDLOCK)
            INNER JOIN dbo.FamilyMembers m ON m.MemberId = i.MemberId AND m.TreeId = i.TreeId AND m.IsDeleted = 0
            WHERE UPPER(i.ReferNo) = @ReferNo;
            """, Text("@ReferNo", 32, cleanRefer)))
        await using (var r = await invCmd.ExecuteReaderAsync(CommandBehavior.SingleRow, cancellationToken))
        {
            if (!await r.ReadAsync(cancellationToken))
                return new(null, 404, $"No invitation found for ReferNo \"{cleanRefer}\".");
            memberId = r.GetInt32(0);
            treeId = r.GetInt32(1);
            status = r.GetString(2);
        }

        if (status == "Validated")
            return new(null, 409, $"ReferNo {cleanRefer} has already been validated by an account.");

        await using (var ownerCheck = Query(connection, transaction,
            "SELECT 1 FROM dbo.Users WHERE LinkedMemberId = @MemberId AND IsActive = 1;", Number("@MemberId", memberId)))
        {
            if (await ownerCheck.ExecuteScalarAsync(cancellationToken) is not null)
                return new(null, 409, "This family profile is already linked to another active user.");
        }

        await using (var updateCmd = Query(connection, transaction, """
            UPDATE dbo.MemberInvitations
            SET Status = N'Validated',
                AcceptedByUserId = @UserId,
                ValidatedAtUtc = SYSUTCDATETIME(),
                Email = COALESCE(NULLIF(Email, N''), @UserEmail, Email)
            WHERE MemberId = @MemberId;

            UPDATE dbo.Users
            SET LinkedMemberId = @MemberId,
                IsEmailVerified = 1,
                UpdatedAtUtc = SYSUTCDATETIME()
            WHERE UserId = @UserId;

            UPDATE dbo.FamilyMembers
            SET Email = COALESCE(NULLIF(Email, N''), @UserEmail),
                UpdatedAtUtc = SYSUTCDATETIME()
            WHERE MemberId = @MemberId AND TreeId = @TreeId AND IsDeleted = 0;
            """,
            Number("@UserId", userId),
            Number("@MemberId", memberId),
            Number("@TreeId", treeId),
            Text("@UserEmail", EmailLength, NullIfBlank(userEmail))))
        {
            await updateCmd.ExecuteNonQueryAsync(cancellationToken);
        }

        var profile = await ReadAsync(connection, transaction, userId, cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return new(profile);
    }

    public async Task<(bool Ok, int? Status, string? Message)> DeactivateAccountAsync(
        int userId, CancellationToken cancellationToken)
    {
        await using var connection = await database.OpenAsync(cancellationToken);
        await using var transaction = (SqlTransaction)await connection.BeginTransactionAsync(IsolationLevel.ReadCommitted, cancellationToken);

        string? role = null;
        await using (var uCmd = Query(connection, transaction,
            "SELECT Role FROM dbo.Users WITH (UPDLOCK) WHERE UserId = @UserId AND IsActive = 1;",
            Number("@UserId", userId)))
        {
            role = await uCmd.ExecuteScalarAsync(cancellationToken) as string;
        }
        if (role is null)
            return (false, 404, "Account not found.");

        if (role == "Admin")
        {
            await using var otherAdminsCmd = Query(connection, transaction,
                "SELECT COUNT(*) FROM dbo.Users WHERE Role = N'Admin' AND IsActive = 1 AND UserId <> @UserId;",
                Number("@UserId", userId));
            var otherAdmins = Convert.ToInt32(await otherAdminsCmd.ExecuteScalarAsync(cancellationToken));
            if (otherAdmins == 0)
                return (false, 409, "Assign another Admin before deactivating the only active Admin account.");
        }

        await using (var deactivateCmd = Query(connection, transaction, """
            UPDATE dbo.UserSessions
            SET RevokedAtUtc = SYSUTCDATETIME()
            WHERE UserId = @UserId AND RevokedAtUtc IS NULL;

            UPDATE dbo.Users
            SET IsActive = 0,
                LinkedMemberId = NULL,
                UpdatedAtUtc = SYSUTCDATETIME()
            WHERE UserId = @UserId;
            """, Number("@UserId", userId)))
        {
            await deactivateCmd.ExecuteNonQueryAsync(cancellationToken);
        }

        await transaction.CommitAsync(cancellationToken);
        return (true, null, null);
    }

    private static async Task<UserProfile?> ReadAsync(
        SqlConnection connection, SqlTransaction? transaction, int userId, CancellationToken cancellationToken)
    {
        int foundUserId;
        string username, email, fullName, role;
        string? nickname, city, bio, linkedTreeName, referNo, gender, dob, bloodGroup, occupation, birthplace, phone, notes;
        bool hasPhoto;
        int? linkedMemberId, linkedTreeId;

        await using (var command = Query(connection, transaction, ReadProfileSql, Number("@UserId", userId)))
        await using (var reader = await command.ExecuteReaderAsync(CommandBehavior.SingleRow, cancellationToken))
        {
            if (!await reader.ReadAsync(cancellationToken))
                return null;

            foundUserId = reader.GetInt32(0);
            username = reader.GetString(1);
            email = reader.GetString(2);
            fullName = reader.GetString(3);
            role = reader.GetString(4);
            nickname = ReadOptionalText(reader, 5);
            city = ReadOptionalText(reader, 6);
            bio = ReadOptionalText(reader, 7);
            hasPhoto = reader.GetBoolean(8);
            linkedMemberId = reader.IsDBNull(9) ? null : reader.GetInt32(9);
            linkedTreeId = reader.IsDBNull(10) ? null : reader.GetInt32(10);
            linkedTreeName = ReadOptionalText(reader, 11);
            referNo = ReadOptionalText(reader, 12);
            gender = ReadOptionalText(reader, 13);
            dob = ReadOptionalText(reader, 14);
            bloodGroup = ReadOptionalText(reader, 15);
            occupation = ReadOptionalText(reader, 16);
            birthplace = ReadOptionalText(reader, 17);
            phone = ReadOptionalText(reader, 18);
            notes = ReadOptionalText(reader, 19);
        }

        var places = new List<ProfilePlaceDto>();
        if (linkedMemberId is int memberId && linkedTreeId is int treeId)
        {
            await using var placesCmd = Query(connection, transaction, """
                SELECT PlaceId, PlaceLabel, Latitude, Longitude, Notes
                FROM dbo.MemberLocationPlaces
                WHERE MemberId = @MemberId AND TreeId = @TreeId
                ORDER BY PlaceId;
                """, Number("@MemberId", memberId), Number("@TreeId", treeId));
            await using var pReader = await placesCmd.ExecuteReaderAsync(cancellationToken);
            while (await pReader.ReadAsync(cancellationToken))
            {
                places.Add(new(
                    pReader.GetInt32(0),
                    pReader.GetString(1),
                    pReader.GetDecimal(2),
                    pReader.GetDecimal(3),
                    ReadOptionalText(pReader, 4)));
            }
        }

        return new UserProfile(
            foundUserId, username, email, fullName, role,
            nickname, city, bio, hasPhoto,
            linkedMemberId, linkedTreeId, linkedTreeName, referNo,
            gender, dob, bloodGroup, occupation, birthplace, phone, notes,
            places);
    }

    private static string? ReadOptionalText(SqlDataReader reader, int ordinal) =>
        reader.IsDBNull(ordinal) ? null : reader.GetString(ordinal);

    private static string? NullIfBlank(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private static SqlParameter Coord(string name, decimal value) =>
        new(name, SqlDbType.Decimal) { Precision = 9, Scale = 6, Value = value };
}

public sealed record ProfilePlaceDto(int PlaceId, string PlaceLabel, decimal Latitude, decimal Longitude, string? Notes);

public sealed record ProfilePlaceInput(string PlaceLabel, decimal Latitude, decimal Longitude, string? Notes);

public sealed record UpdateProfileInput(
    string FullName,
    string? Email,
    string? Nickname,
    string? City,
    string? Bio,
    string? Gender,
    string? Dob,
    string? BloodGroup,
    string? Occupation,
    string? Birthplace,
    string? Phone,
    string? Notes,
    IReadOnlyList<ProfilePlaceInput>? Places);

public sealed record ProfileSaveResult(UserProfile? Profile, int? Status = null, string? Message = null);

public sealed record UserAuthCredentials(string Username, string PasswordHash, bool IsActive, bool IsLockedOut);

public sealed record UserProfile(
    int UserId,
    string Username,
    string Email,
    string FullName,
    string Role,
    string? Nickname,
    string? City,
    string? Bio,
    bool HasPhoto,
    int? LinkedMemberId = null,
    int? LinkedTreeId = null,
    string? LinkedTreeName = null,
    string? ReferNo = null,
    string? Gender = null,
    string? Dob = null,
    string? BloodGroup = null,
    string? Occupation = null,
    string? Birthplace = null,
    string? Phone = null,
    string? Notes = null,
    IReadOnlyList<ProfilePlaceDto>? Places = null);

public sealed record UserProfilePhoto(byte[] Bytes, string ContentType);
