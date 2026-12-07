CREATE OR ALTER PROCEDURE dbo.usp_Auth_CRUD
    @Action           NVARCHAR(30),
    @UserId           INT              = NULL,
    @Username         NVARCHAR(50)     = NULL,
    @Email            NVARCHAR(150)    = NULL,
    @UsernameOrEmail  NVARCHAR(150)    = NULL,
    @PasswordHash     NVARCHAR(255)    = NULL,
    @PasswordSalt     NVARCHAR(128)    = NULL,
    @FullName         NVARCHAR(150)    = NULL,
    @Role             NVARCHAR(20)     = N'Viewer',
    @LinkedMemberId   INT              = NULL,
    @RefreshTokenHash NVARCHAR(255)    = NULL,
    @DeviceInfo       NVARCHAR(250)    = NULL,
    @IpAddress        NVARCHAR(45)     = NULL,
    @SessionDays      INT              = 7
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @ActionUpper NVARCHAR(30) = UPPER(LTRIM(RTRIM(@Action)));

    BEGIN TRY

        IF @ActionUpper = N'REGISTER'
        BEGIN
            IF EXISTS (SELECT 1 FROM dbo.Users WHERE Username = @Username OR Email = @Email)
                THROW 51001, N'Username or email already exists.', 1;

            INSERT INTO dbo.Users (Username, Email, PasswordHash, PasswordSalt, FullName, Role, LinkedMemberId)
            VALUES (@Username, @Email, @PasswordHash, @PasswordSalt, @FullName, ISNULL(@Role, N'Viewer'), @LinkedMemberId);

            DECLARE @NewUserId INT = SCOPE_IDENTITY();

            SELECT
                CAST(1 AS BIT)   AS success,
                N'User registered' AS message,
                @NewUserId       AS userId,
                @Username        AS username,
                @Role            AS role
            FOR JSON PATH, WITHOUT_ARRAY_WRAPPER;
            RETURN;
        END;

        IF @ActionUpper = N'GET_FOR_LOGIN'
        BEGIN
            SELECT
                u.UserId,
                u.Username,
                u.Email,
                u.PasswordHash,
                u.PasswordSalt,
                u.FullName,
                u.Role,
                u.LinkedMemberId,
                u.IsActive,
                u.FailedLoginAttempts,
                u.LockoutEndUtc,
                CASE
                    WHEN u.LockoutEndUtc IS NOT NULL AND u.LockoutEndUtc > SYSUTCDATETIME() THEN CAST(1 AS BIT)
                    ELSE CAST(0 AS BIT)
                END AS IsLockedOut
            FROM dbo.Users u
            WHERE u.Username = @UsernameOrEmail OR u.Email = @UsernameOrEmail
            FOR JSON PATH, WITHOUT_ARRAY_WRAPPER;
            RETURN;
        END;

        IF @ActionUpper = N'LOGIN_SUCCESS'
        BEGIN
            BEGIN TRANSACTION;

            UPDATE dbo.Users
            SET
                FailedLoginAttempts = 0,
                LockoutEndUtc       = NULL,
                LastLoginUtc        = SYSUTCDATETIME(),
                UpdatedAtUtc        = SYSUTCDATETIME()
            WHERE UserId = @UserId;

            DECLARE @SessionId UNIQUEIDENTIFIER = NULL;

            IF @RefreshTokenHash IS NOT NULL
            BEGIN
                SET @SessionId = NEWID();
                INSERT INTO dbo.UserSessions (SessionId, UserId, RefreshTokenHash, DeviceInfo, IpAddress, ExpiresAtUtc)
                VALUES (@SessionId, @UserId, @RefreshTokenHash, @DeviceInfo, @IpAddress, DATEADD(DAY, @SessionDays, SYSUTCDATETIME()));
            END;

            COMMIT TRANSACTION;

            SELECT
                CAST(1 AS BIT)    AS success,
                N'Login recorded' AS message,
                @SessionId        AS sessionId
            FOR JSON PATH, WITHOUT_ARRAY_WRAPPER;
            RETURN;
        END;

        IF @ActionUpper = N'LOGIN_FAILURE'
        BEGIN
            UPDATE dbo.Users
            SET
                FailedLoginAttempts = CASE WHEN FailedLoginAttempts < 255 THEN FailedLoginAttempts + 1 ELSE 255 END,
                LockoutEndUtc       = CASE
                                          WHEN FailedLoginAttempts + 1 >= 5 THEN DATEADD(MINUTE, 15, SYSUTCDATETIME())
                                          ELSE LockoutEndUtc
                                      END,
                UpdatedAtUtc        = SYSUTCDATETIME()
            WHERE UserId = @UserId;

            SELECT
                CAST(1 AS BIT) AS success,
                FailedLoginAttempts,
                LockoutEndUtc
            FROM dbo.Users
            WHERE UserId = @UserId
            FOR JSON PATH, WITHOUT_ARRAY_WRAPPER;
            RETURN;
        END;

        IF @ActionUpper = N'VALIDATE_SESSION'
        BEGIN
            SELECT
                s.SessionId,
                u.UserId,
                u.Username,
                u.Role,
                u.LinkedMemberId,
                s.ExpiresAtUtc
            FROM dbo.UserSessions s
            INNER JOIN dbo.Users u ON u.UserId = s.UserId
            WHERE s.RefreshTokenHash = @RefreshTokenHash
              AND s.RevokedAtUtc IS NULL
              AND s.ExpiresAtUtc > SYSUTCDATETIME()
              AND u.IsActive = 1
            FOR JSON PATH, WITHOUT_ARRAY_WRAPPER;
            RETURN;
        END;

        IF @ActionUpper = N'REVOKE_SESSION'
        BEGIN
            UPDATE dbo.UserSessions
            SET RevokedAtUtc = SYSUTCDATETIME()
            WHERE RefreshTokenHash = @RefreshTokenHash
              AND RevokedAtUtc IS NULL;

            SELECT CAST(1 AS BIT) AS success, N'Session revoked' AS message
            FOR JSON PATH, WITHOUT_ARRAY_WRAPPER;
            RETURN;
        END;

        IF @ActionUpper = N'UPDATE_ROLE'
        BEGIN
            UPDATE dbo.Users
            SET
                Role           = ISNULL(@Role, Role),
                LinkedMemberId = COALESCE(@LinkedMemberId, LinkedMemberId),
                UpdatedAtUtc   = SYSUTCDATETIME()
            WHERE UserId = @UserId;

            SELECT CAST(1 AS BIT) AS success, N'User updated' AS message
            FOR JSON PATH, WITHOUT_ARRAY_WRAPPER;
            RETURN;
        END;

        THROW 51099, N'Unsupported @Action supplied to usp_Auth_CRUD.', 1;

    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0
            ROLLBACK TRANSACTION;

        SELECT
            CAST(0 AS BIT)  AS success,
            ERROR_NUMBER()  AS errorCode,
            ERROR_MESSAGE() AS message
        FOR JSON PATH, WITHOUT_ARRAY_WRAPPER;
    END CATCH
END
GO

CREATE OR ALTER PROCEDURE dbo.usp_FamilyMember_CRUD
    @Action         NVARCHAR(30),
    @TreeId         INT           = NULL,
    @MemberId       INT           = NULL,
    @SearchQuery    NVARCHAR(150) = NULL,
    @JsonPayload    NVARCHAR(MAX) = NULL,
    @UserId         INT           = NULL,
    @HardDelete     BIT           = 0
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @ActionUpper NVARCHAR(30) = UPPER(LTRIM(RTRIM(@Action)));
    DECLARE @ResultJson  NVARCHAR(MAX);

    BEGIN TRY

        /* 1. READ ALL MEMBERS AS JSON */
        IF @ActionUpper = N'GET_ALL_JSON'
        BEGIN
            IF @TreeId IS NULL
                THROW 50001, N'@TreeId is required for GET_ALL_JSON.', 1;

            SET @ResultJson = ISNULL((
                SELECT
                    CAST(m.MemberId AS VARCHAR(20))                         AS id,
                    m.FullName                                              AS name,
                    m.Gender                                                AS gender,
                    m.LifeStatus                                            AS status,
                    ISNULL(CONVERT(VARCHAR(10), m.DateOfBirth, 23), '')     AS dob,
                    ISNULL(CONVERT(VARCHAR(10), mem.DateOfPassing, 23), '') AS dod,
                    ISNULL(mem.PassingPlace, '')                            AS passingPlace,
                    ISNULL(mem.RestingPlace, '')                            AS restingPlace,
                    ISNULL(mem.CauseOfDeath, '')                            AS causeOfDeath,
                    ISNULL(mem.Tribute, '')                                 AS tribute,
                    CAST(m.FatherId AS VARCHAR(20))                         AS fid,
                    CAST(m.MotherId AS VARCHAR(20))                         AS mid,
                    JSON_QUERY(ISNULL((
                        SELECT '[' + STRING_AGG('"' + CAST(sp.MemberId AS VARCHAR(20)) + '"', ',') + ']'
                        FROM (
                            SELECT p.Member2Id AS SpouseId FROM dbo.MemberPartnerships p WHERE p.Member1Id = m.MemberId
                            UNION ALL
                            SELECT p.Member1Id AS SpouseId FROM dbo.MemberPartnerships p WHERE p.Member2Id = m.MemberId
                        ) x
                        INNER JOIN dbo.FamilyMembers sp ON sp.MemberId = x.SpouseId AND sp.IsDeleted = 0
                    ), '[]'))                                               AS pids,
                    JSON_QUERY(ISNULL((
                        SELECT
                            CAST(sp.MemberId AS VARCHAR(20))                AS partnerId,
                            x.RelationshipType                              AS relationshipType,
                            CONVERT(VARCHAR(10), x.StartDate, 23)           AS startDate,
                            CONVERT(VARCHAR(10), x.EndDate, 23)             AS endDate,
                            x.IsCurrent                                     AS isCurrent
                        FROM (
                            SELECT p.Member2Id AS SpouseId, p.RelationshipType, p.StartDate, p.EndDate, p.IsCurrent
                            FROM dbo.MemberPartnerships p WHERE p.Member1Id = m.MemberId
                            UNION ALL
                            SELECT p.Member1Id AS SpouseId, p.RelationshipType, p.StartDate, p.EndDate, p.IsCurrent
                            FROM dbo.MemberPartnerships p WHERE p.Member2Id = m.MemberId
                        ) x
                        INNER JOIN dbo.FamilyMembers sp ON sp.MemberId = x.SpouseId AND sp.IsDeleted = 0
                        FOR JSON PATH
                    ), '[]'))                                               AS partnerships,
                    ISNULL(m.Occupation, '')                                AS occupation,
                    ISNULL(m.BloodGroup, '')                                AS bloodGroup,
                    ISNULL(m.Birthplace, '')                                AS birthplace,
                    ISNULL(m.City, '')                                      AS city,
                    ISNULL(m.Phone, '')                                     AS phone,
                    ISNULL(m.Email, '')                                     AS email,
                    ISNULL(m.PhotoUrl, '')                                  AS img,
                    ISNULL(m.Notes, '')                                     AS notes
                FROM dbo.FamilyMembers m
                LEFT JOIN dbo.MemberMemorials mem ON mem.MemberId = m.MemberId
                WHERE m.TreeId = @TreeId AND m.IsDeleted = 0
                ORDER BY m.MemberId
                FOR JSON PATH, INCLUDE_NULL_VALUES
            ), N'[]');

            SELECT
                CAST(1 AS BIT)          AS success,
                N'Loaded successfully'  AS message,
                JSON_QUERY(@ResultJson) AS data
            FOR JSON PATH, WITHOUT_ARRAY_WRAPPER;
            RETURN;
        END;

        /* 2. READ SINGLE MEMBER BY ID AS JSON */
        IF @ActionUpper = N'GET_BY_ID_JSON'
        BEGIN
            IF @MemberId IS NULL
                THROW 50002, N'@MemberId is required for GET_BY_ID_JSON.', 1;

            SET @ResultJson = (
                SELECT
                    CAST(m.MemberId AS VARCHAR(20))                         AS id,
                    m.TreeId                                                AS treeId,
                    m.FullName                                              AS name,
                    m.Gender                                                AS gender,
                    m.LifeStatus                                            AS status,
                    ISNULL(CONVERT(VARCHAR(10), m.DateOfBirth, 23), '')     AS dob,
                    ISNULL(CONVERT(VARCHAR(10), mem.DateOfPassing, 23), '') AS dod,
                    ISNULL(mem.PassingPlace, '')                            AS passingPlace,
                    ISNULL(mem.RestingPlace, '')                            AS restingPlace,
                    ISNULL(mem.CauseOfDeath, '')                            AS causeOfDeath,
                    ISNULL(mem.Tribute, '')                                 AS tribute,
                    CAST(m.FatherId AS VARCHAR(20))                         AS fid,
                    CAST(m.MotherId AS VARCHAR(20))                         AS mid,
                    JSON_QUERY(ISNULL((
                        SELECT '[' + STRING_AGG('"' + CAST(sp.MemberId AS VARCHAR(20)) + '"', ',') + ']'
                        FROM (
                            SELECT p.Member2Id AS SpouseId FROM dbo.MemberPartnerships p WHERE p.Member1Id = m.MemberId
                            UNION ALL
                            SELECT p.Member1Id AS SpouseId FROM dbo.MemberPartnerships p WHERE p.Member2Id = m.MemberId
                        ) x
                        INNER JOIN dbo.FamilyMembers sp ON sp.MemberId = x.SpouseId AND sp.IsDeleted = 0
                    ), '[]'))                                               AS pids,
                    JSON_QUERY(ISNULL((
                        SELECT
                            CAST(sp.MemberId AS VARCHAR(20))                AS partnerId,
                            x.RelationshipType                              AS relationshipType,
                            CONVERT(VARCHAR(10), x.StartDate, 23)           AS startDate,
                            CONVERT(VARCHAR(10), x.EndDate, 23)             AS endDate,
                            x.IsCurrent                                     AS isCurrent
                        FROM (
                            SELECT p.Member2Id AS SpouseId, p.RelationshipType, p.StartDate, p.EndDate, p.IsCurrent
                            FROM dbo.MemberPartnerships p WHERE p.Member1Id = m.MemberId
                            UNION ALL
                            SELECT p.Member1Id AS SpouseId, p.RelationshipType, p.StartDate, p.EndDate, p.IsCurrent
                            FROM dbo.MemberPartnerships p WHERE p.Member2Id = m.MemberId
                        ) x
                        INNER JOIN dbo.FamilyMembers sp ON sp.MemberId = x.SpouseId AND sp.IsDeleted = 0
                        FOR JSON PATH
                    ), '[]'))                                               AS partnerships,
                    ISNULL(m.Occupation, '')                                AS occupation,
                    ISNULL(m.BloodGroup, '')                                AS bloodGroup,
                    ISNULL(m.Birthplace, '')                                AS birthplace,
                    ISNULL(m.City, '')                                      AS city,
                    ISNULL(m.Phone, '')                                     AS phone,
                    ISNULL(m.Email, '')                                     AS email,
                    ISNULL(m.PhotoUrl, '')                                  AS img,
                    ISNULL(m.Notes, '')                                     AS notes
                FROM dbo.FamilyMembers m
                LEFT JOIN dbo.MemberMemorials mem ON mem.MemberId = m.MemberId
                WHERE m.MemberId = @MemberId AND m.IsDeleted = 0
                FOR JSON PATH, WITHOUT_ARRAY_WRAPPER, INCLUDE_NULL_VALUES
            );

            IF @ResultJson IS NULL
                THROW 50003, N'Member not found.', 1;

            SELECT
                CAST(1 AS BIT)          AS success,
                N'Member found'         AS message,
                JSON_QUERY(@ResultJson) AS data
            FOR JSON PATH, WITHOUT_ARRAY_WRAPPER;
            RETURN;
        END;

        /* 3. GET ALL DECEASED / GOLDEN MEMORIAL MEMBERS AS JSON */
        IF @ActionUpper = N'GET_MEMORIALS_JSON'
        BEGIN
            IF @TreeId IS NULL
                THROW 50004, N'@TreeId is required for GET_MEMORIALS_JSON.', 1;

            SET @ResultJson = ISNULL((
                SELECT
                    CAST(m.MemberId AS VARCHAR(20))                         AS id,
                    m.FullName                                              AS name,
                    m.Gender                                                AS gender,
                    ISNULL(CONVERT(VARCHAR(10), m.DateOfBirth, 23), '')     AS dob,
                    ISNULL(CONVERT(VARCHAR(10), mem.DateOfPassing, 23), '') AS dod,
                    ISNULL(mem.PassingPlace, '')                            AS passingPlace,
                    ISNULL(mem.RestingPlace, '')                            AS restingPlace,
                    ISNULL(mem.CauseOfDeath, '')                            AS causeOfDeath,
                    ISNULL(mem.Tribute, '')                                 AS tribute,
                    ISNULL(m.PhotoUrl, '')                                  AS img
                FROM dbo.FamilyMembers m
                LEFT JOIN dbo.MemberMemorials mem ON mem.MemberId = m.MemberId
                WHERE m.TreeId = @TreeId
                  AND m.IsDeleted = 0
                  AND (m.LifeStatus = N'Deceased' OR mem.DateOfPassing IS NOT NULL)
                ORDER BY mem.DateOfPassing DESC, m.FullName
                FOR JSON PATH
            ), N'[]');

            SELECT
                CAST(1 AS BIT)          AS success,
                N'Memorials loaded'     AS message,
                JSON_QUERY(@ResultJson) AS data
            FOR JSON PATH, WITHOUT_ARRAY_WRAPPER;
            RETURN;
        END;

        /* 4. SEARCH MEMBERS AS JSON */
        IF @ActionUpper = N'SEARCH_JSON'
        BEGIN
            IF @TreeId IS NULL
                THROW 50005, N'@TreeId is required for SEARCH_JSON.', 1;

            DECLARE @Pattern NVARCHAR(200) = N'%' + ISNULL(@SearchQuery, N'') + N'%';

            SET @ResultJson = ISNULL((
                SELECT TOP (25)
                    CAST(m.MemberId AS VARCHAR(20)) AS id,
                    m.FullName                      AS name,
                    m.Gender                        AS gender,
                    m.LifeStatus                    AS status,
                    ISNULL(m.City, '')              AS city,
                    ISNULL(m.Occupation, '')        AS occupation
                FROM dbo.FamilyMembers m
                WHERE m.TreeId = @TreeId
                  AND m.IsDeleted = 0
                  AND (
                      m.FullName LIKE @Pattern
                      OR m.City LIKE @Pattern
                      OR m.Birthplace LIKE @Pattern
                      OR m.LifeStatus LIKE @Pattern
                      OR CAST(m.MemberId AS NVARCHAR(20)) LIKE @Pattern
                  )
                ORDER BY m.FullName
                FOR JSON PATH
            ), N'[]');

            SELECT
                CAST(1 AS BIT)          AS success,
                N'Search complete'      AS message,
                JSON_QUERY(@ResultJson) AS data
            FOR JSON PATH, WITHOUT_ARRAY_WRAPPER;
            RETURN;
        END;

        /* 5. CREATE OR UPDATE SINGLE MEMBER FROM JSON PAYLOAD */
        IF @ActionUpper IN (N'CREATE_JSON', N'UPDATE_JSON')
        BEGIN
            IF @JsonPayload IS NULL OR ISJSON(@JsonPayload) <> 1
                THROW 50006, N'Valid @JsonPayload is required.', 1;

            DECLARE
                @FullName      NVARCHAR(150),
                @Gender        NVARCHAR(10),
                @LifeStatus    NVARCHAR(15),
                @DateOfBirth   DATE,
                @DateOfPassing DATE,
                @PassingPlace  NVARCHAR(150),
                @RestingPlace  NVARCHAR(150),
                @CauseOfDeath  NVARCHAR(200),
                @Tribute       NVARCHAR(MAX),
                @FatherId      INT,
                @MotherId      INT,
                @Occupation    NVARCHAR(120),
                @BloodGroup    NVARCHAR(10),
                @Birthplace    NVARCHAR(150),
                @City          NVARCHAR(150),
                @Phone         NVARCHAR(30),
                @Email         NVARCHAR(150),
                @PhotoUrl      NVARCHAR(500),
                @Notes         NVARCHAR(MAX),
                @TargetId      INT;

            SELECT
                @TargetId      = COALESCE(@MemberId, TRY_CAST(NULLIF(j.id, '') AS INT)),
                @FullName      = LTRIM(RTRIM(j.name)),
                @Gender        = LOWER(ISNULL(NULLIF(j.gender, ''), N'male')),
                @LifeStatus    = CASE
                                     WHEN j.status = N'Deceased' OR NULLIF(j.dod, '') IS NOT NULL THEN N'Deceased'
                                     ELSE N'Living'
                                 END,
                @DateOfBirth   = TRY_CAST(NULLIF(j.dob, '') AS DATE),
                @DateOfPassing = TRY_CAST(NULLIF(j.dod, '') AS DATE),
                @PassingPlace  = NULLIF(LTRIM(RTRIM(j.passingPlace)), ''),
                @RestingPlace  = NULLIF(LTRIM(RTRIM(j.restingPlace)), ''),
                @CauseOfDeath  = NULLIF(LTRIM(RTRIM(j.causeOfDeath)), ''),
                @Tribute       = NULLIF(LTRIM(RTRIM(j.tribute)), ''),
                @FatherId      = TRY_CAST(NULLIF(j.fid, '') AS INT),
                @MotherId      = TRY_CAST(NULLIF(j.mid, '') AS INT),
                @Occupation    = NULLIF(LTRIM(RTRIM(j.occupation)), ''),
                @BloodGroup    = NULLIF(LTRIM(RTRIM(j.bloodGroup)), ''),
                @Birthplace    = NULLIF(LTRIM(RTRIM(j.birthplace)), ''),
                @City          = NULLIF(LTRIM(RTRIM(j.city)), ''),
                @Phone         = NULLIF(LTRIM(RTRIM(j.phone)), ''),
                @Email         = NULLIF(LTRIM(RTRIM(j.email)), ''),
                @PhotoUrl      = NULLIF(LTRIM(RTRIM(j.img)), ''),
                @Notes         = NULLIF(LTRIM(RTRIM(j.notes)), '')
            FROM OPENJSON(@JsonPayload) WITH (
                id           NVARCHAR(20)  '$.id',
                name         NVARCHAR(150) '$.name',
                gender       NVARCHAR(10)  '$.gender',
                status       NVARCHAR(15)  '$.status',
                dob          NVARCHAR(20)  '$.dob',
                dod          NVARCHAR(20)  '$.dod',
                passingPlace NVARCHAR(150) '$.passingPlace',
                restingPlace NVARCHAR(150) '$.restingPlace',
                causeOfDeath NVARCHAR(200) '$.causeOfDeath',
                tribute      NVARCHAR(MAX) '$.tribute',
                fid          NVARCHAR(20)  '$.fid',
                mid          NVARCHAR(20)  '$.mid',
                occupation   NVARCHAR(120) '$.occupation',
                bloodGroup   NVARCHAR(10)  '$.bloodGroup',
                birthplace   NVARCHAR(150) '$.birthplace',
                city         NVARCHAR(150) '$.city',
                phone        NVARCHAR(30)  '$.phone',
                email        NVARCHAR(150) '$.email',
                img          NVARCHAR(500) '$.img',
                notes        NVARCHAR(MAX) '$.notes'
            ) AS j;

            IF @FullName IS NULL OR @FullName = N''
                THROW 50007, N'Full name is required.', 1;

            BEGIN TRANSACTION;

            IF @ActionUpper = N'CREATE_JSON'
            BEGIN
                IF @TreeId IS NULL
                    THROW 50008, N'@TreeId is required for CREATE_JSON.', 1;

                INSERT INTO dbo.FamilyMembers (
                    TreeId, FullName, Gender, LifeStatus, DateOfBirth,
                    FatherId, MotherId, Occupation, BloodGroup, Birthplace,
                    City, Phone, Email, PhotoUrl, Notes, CreatedByUserId
                )
                VALUES (
                    @TreeId, @FullName, @Gender, @LifeStatus, @DateOfBirth,
                    @FatherId, @MotherId, @Occupation, @BloodGroup, @Birthplace,
                    @City, @Phone, @Email, @PhotoUrl, @Notes, @UserId
                );

                SET @TargetId = SCOPE_IDENTITY();
            END
            ELSE
            BEGIN
                IF @TargetId IS NULL OR NOT EXISTS (SELECT 1 FROM dbo.FamilyMembers WHERE MemberId = @TargetId AND IsDeleted = 0)
                    THROW 50009, N'Valid existing MemberId is required for UPDATE_JSON.', 1;

                IF @FatherId = @TargetId OR @MotherId = @TargetId
                    THROW 50010, N'A member cannot be their own parent.', 1;

                UPDATE dbo.FamilyMembers
                SET
                    FullName     = @FullName,
                    Gender       = @Gender,
                    LifeStatus   = @LifeStatus,
                    DateOfBirth  = @DateOfBirth,
                    FatherId     = @FatherId,
                    MotherId     = @MotherId,
                    Occupation   = @Occupation,
                    BloodGroup   = @BloodGroup,
                    Birthplace   = @Birthplace,
                    City         = @City,
                    Phone        = @Phone,
                    Email        = @Email,
                    PhotoUrl     = @PhotoUrl,
                    Notes        = @Notes,
                    UpdatedAtUtc = SYSUTCDATETIME()
                WHERE MemberId = @TargetId;
            END;

            IF @LifeStatus = N'Deceased'
            BEGIN
                MERGE dbo.MemberMemorials AS tgt
                USING (SELECT @TargetId AS MemberId) AS src
                   ON tgt.MemberId = src.MemberId
                WHEN MATCHED THEN
                    UPDATE SET
                        DateOfPassing = @DateOfPassing,
                        PassingPlace  = @PassingPlace,
                        RestingPlace  = @RestingPlace,
                        CauseOfDeath  = @CauseOfDeath,
                        Tribute       = @Tribute,
                        UpdatedAtUtc  = SYSUTCDATETIME()
                WHEN NOT MATCHED THEN
                    INSERT (MemberId, DateOfPassing, PassingPlace, RestingPlace, CauseOfDeath, Tribute)
                    VALUES (@TargetId, @DateOfPassing, @PassingPlace, @RestingPlace, @CauseOfDeath, @Tribute);
            END
            ELSE
            BEGIN
                DELETE FROM dbo.MemberMemorials WHERE MemberId = @TargetId;
            END;

            IF JSON_QUERY(@JsonPayload, N'$.pids') IS NOT NULL OR JSON_QUERY(@JsonPayload, N'$.partnerships') IS NOT NULL
            BEGIN
                DECLARE @Spouses TABLE (
                    SpouseId         INT          PRIMARY KEY,
                    RelationshipType NVARCHAR(20) NOT NULL,
                    StartDate        DATE         NULL,
                    EndDate          DATE         NULL,
                    IsCurrent        BIT          NOT NULL
                );

                ;WITH RawSpouses AS (
                    SELECT
                        TRY_CAST(j.partnerId AS INT) AS SpouseId,
                        CASE
                            WHEN j.relationshipType IN (N'Married', N'Partner', N'Divorced', N'Widowed') THEN j.relationshipType
                            ELSE N'Married'
                        END AS RelationshipType,
                        TRY_CAST(NULLIF(j.startDate, '') AS DATE) AS StartDate,
                        TRY_CAST(NULLIF(j.endDate, '') AS DATE) AS EndDate,
                        CASE
                            WHEN j.isCurrent IS NOT NULL THEN j.isCurrent
                            WHEN j.relationshipType IN (N'Divorced', N'Widowed') THEN CAST(0 AS BIT)
                            ELSE CAST(1 AS BIT)
                        END AS IsCurrent,
                        1 AS Priority
                    FROM OPENJSON(ISNULL(JSON_QUERY(@JsonPayload, N'$.partnerships'), N'[]')) WITH (
                        partnerId        NVARCHAR(20) '$.partnerId',
                        relationshipType NVARCHAR(20) '$.relationshipType',
                        startDate        NVARCHAR(20) '$.startDate',
                        endDate          NVARCHAR(20) '$.endDate',
                        isCurrent        BIT          '$.isCurrent'
                    ) j
                    WHERE TRY_CAST(j.partnerId AS INT) IS NOT NULL

                    UNION ALL

                    SELECT
                        TRY_CAST(p.[value] AS INT) AS SpouseId,
                        N'Married'                 AS RelationshipType,
                        NULL                       AS StartDate,
                        NULL                       AS EndDate,
                        CAST(1 AS BIT)             AS IsCurrent,
                        2                          AS Priority
                    FROM OPENJSON(ISNULL(JSON_QUERY(@JsonPayload, N'$.pids'), N'[]')) p
                    WHERE TRY_CAST(p.[value] AS INT) IS NOT NULL
                ),
                DedupSpouses AS (
                    SELECT
                        r.SpouseId,
                        r.RelationshipType,
                        r.StartDate,
                        r.EndDate,
                        r.IsCurrent,
                        ROW_NUMBER() OVER (PARTITION BY r.SpouseId ORDER BY r.Priority ASC) AS rn
                    FROM RawSpouses r
                    INNER JOIN dbo.FamilyMembers fm ON fm.MemberId = r.SpouseId AND fm.IsDeleted = 0
                    WHERE r.SpouseId <> @TargetId
                )
                INSERT INTO @Spouses (SpouseId, RelationshipType, StartDate, EndDate, IsCurrent)
                SELECT SpouseId, RelationshipType, StartDate, EndDate, IsCurrent
                FROM DedupSpouses
                WHERE rn = 1;

                DELETE p
                FROM dbo.MemberPartnerships p
                WHERE (p.Member1Id = @TargetId AND p.Member2Id NOT IN (SELECT SpouseId FROM @Spouses))
                   OR (p.Member2Id = @TargetId AND p.Member1Id NOT IN (SELECT SpouseId FROM @Spouses));

                MERGE dbo.MemberPartnerships AS tgt
                USING (
                    SELECT
                        CASE WHEN @TargetId < s.SpouseId THEN @TargetId ELSE s.SpouseId END AS Member1Id,
                        CASE WHEN @TargetId < s.SpouseId THEN s.SpouseId ELSE @TargetId END AS Member2Id,
                        s.RelationshipType,
                        s.StartDate,
                        s.EndDate,
                        s.IsCurrent
                    FROM @Spouses s
                ) AS src
                   ON tgt.Member1Id = src.Member1Id AND tgt.Member2Id = src.Member2Id
                WHEN MATCHED THEN
                    UPDATE SET
                        RelationshipType = src.RelationshipType,
                        StartDate        = src.StartDate,
                        EndDate          = src.EndDate,
                        IsCurrent        = src.IsCurrent
                WHEN NOT MATCHED THEN
                    INSERT (Member1Id, Member2Id, RelationshipType, StartDate, EndDate, IsCurrent)
                    VALUES (src.Member1Id, src.Member2Id, src.RelationshipType, src.StartDate, src.EndDate, src.IsCurrent);
            END;

            COMMIT TRANSACTION;

            EXEC dbo.usp_FamilyMember_CRUD @Action = N'GET_BY_ID_JSON', @MemberId = @TargetId;
            RETURN;
        END;

        /* 6. DELETE MEMBER (Soft Delete by default, or Hard Delete) */
        IF @ActionUpper = N'DELETE'
        BEGIN
            IF @MemberId IS NULL
                THROW 50011, N'@MemberId is required for DELETE.', 1;

            BEGIN TRANSACTION;

            IF @HardDelete = 1
            BEGIN
                UPDATE dbo.FamilyMembers SET FatherId = NULL WHERE FatherId = @MemberId;
                UPDATE dbo.FamilyMembers SET MotherId = NULL WHERE MotherId = @MemberId;
                UPDATE dbo.FamilyTrees   SET DefaultRootMemberId = NULL WHERE DefaultRootMemberId = @MemberId;
                UPDATE dbo.Users         SET LinkedMemberId = NULL WHERE LinkedMemberId = @MemberId;
                DELETE FROM dbo.MemberPartnerships WHERE Member1Id = @MemberId OR Member2Id = @MemberId;
                DELETE FROM dbo.FamilyMembers WHERE MemberId = @MemberId;
            END
            ELSE
            BEGIN
                UPDATE dbo.FamilyMembers
                SET IsDeleted = 1, UpdatedAtUtc = SYSUTCDATETIME()
                WHERE MemberId = @MemberId;

                DELETE FROM dbo.MemberPartnerships WHERE Member1Id = @MemberId OR Member2Id = @MemberId;
            END;

            COMMIT TRANSACTION;

            SELECT
                CAST(1 AS BIT) AS success,
                CASE WHEN @HardDelete = 1 THEN N'Member permanently deleted' ELSE N'Member soft-deleted' END AS message,
                @MemberId AS memberId
            FOR JSON PATH, WITHOUT_ARRAY_WRAPPER;
            RETURN;
        END;

        /* 7. RESTORE SOFT-DELETED MEMBER */
        IF @ActionUpper = N'RESTORE'
        BEGIN
            IF @MemberId IS NULL
                THROW 50012, N'@MemberId is required for RESTORE.', 1;

            UPDATE dbo.FamilyMembers
            SET IsDeleted = 0, UpdatedAtUtc = SYSUTCDATETIME()
            WHERE MemberId = @MemberId;

            SELECT CAST(1 AS BIT) AS success, N'Member restored' AS message, @MemberId AS memberId
            FOR JSON PATH, WITHOUT_ARRAY_WRAPPER;
            RETURN;
        END;

        /* 8. BULK IMPORT FULL JSON ARRAY */
        IF @ActionUpper = N'IMPORT_JSON'
        BEGIN
            IF @TreeId IS NULL
                THROW 50013, N'@TreeId is required for IMPORT_JSON.', 1;
            IF @JsonPayload IS NULL OR ISJSON(@JsonPayload) <> 1
                THROW 50014, N'Valid JSON array is required for IMPORT_JSON.', 1;

            DECLARE @Staging TABLE (
                OldId         NVARCHAR(50)  NOT NULL,
                FullName      NVARCHAR(150) NOT NULL,
                Gender        NVARCHAR(10)  NOT NULL,
                LifeStatus    NVARCHAR(15)  NOT NULL,
                DateOfBirth   DATE          NULL,
                DateOfPassing DATE          NULL,
                PassingPlace  NVARCHAR(150) NULL,
                RestingPlace  NVARCHAR(150) NULL,
                CauseOfDeath  NVARCHAR(200) NULL,
                Tribute       NVARCHAR(MAX) NULL,
                OldFid        NVARCHAR(50)  NULL,
                OldMid        NVARCHAR(50)  NULL,
                PidsJson      NVARCHAR(MAX) NULL,
                Occupation    NVARCHAR(120) NULL,
                BloodGroup    NVARCHAR(10)  NULL,
                Birthplace    NVARCHAR(150) NULL,
                City          NVARCHAR(150) NULL,
                Phone         NVARCHAR(30)  NULL,
                Email         NVARCHAR(150) NULL,
                PhotoUrl      NVARCHAR(500) NULL,
                Notes         NVARCHAR(MAX) NULL
            );

            INSERT INTO @Staging
            SELECT
                ISNULL(NULLIF(j.id, ''), CAST(NEWID() AS NVARCHAR(50))),
                LTRIM(RTRIM(j.name)),
                LOWER(ISNULL(NULLIF(j.gender, ''), N'male')),
                CASE WHEN j.status = N'Deceased' OR NULLIF(j.dod, '') IS NOT NULL THEN N'Deceased' ELSE N'Living' END,
                TRY_CAST(NULLIF(j.dob, '') AS DATE),
                TRY_CAST(NULLIF(j.dod, '') AS DATE),
                NULLIF(j.passingPlace, ''),
                NULLIF(j.restingPlace, ''),
                NULLIF(j.causeOfDeath, ''),
                NULLIF(j.tribute, ''),
                NULLIF(j.fid, ''),
                NULLIF(j.mid, ''),
                j.pids,
                NULLIF(j.occupation, ''),
                NULLIF(j.bloodGroup, ''),
                NULLIF(j.birthplace, ''),
                NULLIF(j.city, ''),
                NULLIF(j.phone, ''),
                NULLIF(j.email, ''),
                NULLIF(j.img, ''),
                NULLIF(j.notes, '')
            FROM OPENJSON(@JsonPayload) WITH (
                id           NVARCHAR(50)  '$.id',
                name         NVARCHAR(150) '$.name',
                gender       NVARCHAR(10)  '$.gender',
                status       NVARCHAR(15)  '$.status',
                dob          NVARCHAR(20)  '$.dob',
                dod          NVARCHAR(20)  '$.dod',
                passingPlace NVARCHAR(150) '$.passingPlace',
                restingPlace NVARCHAR(150) '$.restingPlace',
                causeOfDeath NVARCHAR(200) '$.causeOfDeath',
                tribute      NVARCHAR(MAX) '$.tribute',
                fid          NVARCHAR(50)  '$.fid',
                mid          NVARCHAR(50)  '$.mid',
                pids         NVARCHAR(MAX) '$.pids' AS JSON,
                occupation   NVARCHAR(120) '$.occupation',
                bloodGroup   NVARCHAR(10)  '$.bloodGroup',
                birthplace   NVARCHAR(150) '$.birthplace',
                city         NVARCHAR(150) '$.city',
                phone        NVARCHAR(30)  '$.phone',
                email        NVARCHAR(150) '$.email',
                img          NVARCHAR(500) '$.img',
                notes        NVARCHAR(MAX) '$.notes'
            ) AS j
            WHERE NULLIF(LTRIM(RTRIM(j.name)), '') IS NOT NULL;

            DECLARE @IdMap TABLE (
                OldId       NVARCHAR(50) PRIMARY KEY,
                NewMemberId INT          NOT NULL
            );

            BEGIN TRANSACTION;

            MERGE INTO dbo.FamilyMembers AS tgt
            USING @Staging AS src
               ON 1 = 0
            WHEN NOT MATCHED THEN
                INSERT (
                    TreeId, FullName, Gender, LifeStatus, DateOfBirth,
                    Occupation, BloodGroup, Birthplace, City, Phone,
                    Email, PhotoUrl, Notes, CreatedByUserId
                )
                VALUES (
                    @TreeId, src.FullName, src.Gender, src.LifeStatus, src.DateOfBirth,
                    src.Occupation, src.BloodGroup, src.Birthplace, src.City, src.Phone,
                    src.Email, src.PhotoUrl, src.Notes, @UserId
                )
            OUTPUT src.OldId, INSERTED.MemberId INTO @IdMap (OldId, NewMemberId);

            UPDATE fm
            SET
                fm.FatherId = mapF.NewMemberId,
                fm.MotherId = mapM.NewMemberId
            FROM dbo.FamilyMembers fm
            INNER JOIN @IdMap mapSelf ON mapSelf.NewMemberId = fm.MemberId
            INNER JOIN @Staging s     ON s.OldId = mapSelf.OldId
            LEFT  JOIN @IdMap mapF    ON mapF.OldId = s.OldFid AND mapF.NewMemberId <> fm.MemberId
            LEFT  JOIN @IdMap mapM    ON mapM.OldId = s.OldMid AND mapM.NewMemberId <> fm.MemberId;

            INSERT INTO dbo.MemberMemorials (MemberId, DateOfPassing, PassingPlace, RestingPlace, CauseOfDeath, Tribute)
            SELECT
                m.NewMemberId, s.DateOfPassing, s.PassingPlace, s.RestingPlace, s.CauseOfDeath, s.Tribute
            FROM @Staging s
            INNER JOIN @IdMap m ON m.OldId = s.OldId
            WHERE s.LifeStatus = N'Deceased';

            INSERT INTO dbo.MemberPartnerships (Member1Id, Member2Id, RelationshipType, IsCurrent)
            SELECT DISTINCT
                CASE WHEN m1.NewMemberId < m2.NewMemberId THEN m1.NewMemberId ELSE m2.NewMemberId END,
                CASE WHEN m1.NewMemberId < m2.NewMemberId THEN m2.NewMemberId ELSE m1.NewMemberId END,
                N'Married',
                1
            FROM @Staging s
            INNER JOIN @IdMap m1 ON m1.OldId = s.OldId
            CROSS APPLY OPENJSON(ISNULL(s.PidsJson, N'[]')) p
            INNER JOIN @IdMap m2 ON m2.OldId = p.[value]
            WHERE m1.NewMemberId <> m2.NewMemberId;

            COMMIT TRANSACTION;

            SELECT
                CAST(1 AS BIT) AS success,
                N'Bulk JSON import completed' AS message,
                (SELECT COUNT(*) FROM @IdMap) AS importedCount
            FOR JSON PATH, WITHOUT_ARRAY_WRAPPER;
            RETURN;
        END;

        /* 9. LIST SOFT-DELETED MEMBERS AS JSON */
        IF @ActionUpper = N'LIST_DELETED_JSON'
        BEGIN
            IF @TreeId IS NULL
                THROW 50015, N'@TreeId is required for LIST_DELETED_JSON.', 1;

            SET @ResultJson = ISNULL((
                SELECT
                    CAST(m.MemberId AS VARCHAR(20))                         AS id,
                    m.FullName                                              AS name,
                    m.Gender                                                AS gender,
                    m.LifeStatus                                            AS status,
                    ISNULL(CONVERT(VARCHAR(10), m.DateOfBirth, 23), '')     AS dob,
                    ISNULL(CONVERT(VARCHAR(10), mem.DateOfPassing, 23), '') AS dod,
                    ISNULL(m.City, '')                                      AS city,
                    ISNULL(m.Occupation, '')                                AS occupation,
                    m.CreatedByUserId                                       AS createdByUserId,
                    CONVERT(VARCHAR(19), m.UpdatedAtUtc, 126) + 'Z'         AS deletedAtUtc
                FROM dbo.FamilyMembers m
                LEFT JOIN dbo.MemberMemorials mem ON mem.MemberId = m.MemberId
                WHERE m.TreeId = @TreeId
                  AND m.IsDeleted = 1
                  AND (@UserId IS NULL OR m.CreatedByUserId = @UserId OR EXISTS (
                      SELECT 1 FROM dbo.Users u WHERE u.UserId = @UserId AND u.LinkedMemberId = m.MemberId
                  ))
                ORDER BY m.UpdatedAtUtc DESC, m.MemberId DESC
                FOR JSON PATH, INCLUDE_NULL_VALUES
            ), N'[]');

            SELECT
                CAST(1 AS BIT)            AS success,
                N'Deleted members loaded' AS message,
                JSON_QUERY(@ResultJson)   AS data
            FOR JSON PATH, WITHOUT_ARRAY_WRAPPER;
            RETURN;
        END;

        THROW 50099, N'Unsupported @Action supplied to usp_FamilyMember_CRUD.', 1;

    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0
            ROLLBACK TRANSACTION;

        SELECT
            CAST(0 AS BIT)    AS success,
            ERROR_NUMBER()    AS errorCode,
            ERROR_MESSAGE()   AS message
        FOR JSON PATH, WITHOUT_ARRAY_WRAPPER;
    END CATCH
END
GO

CREATE OR ALTER PROCEDURE dbo.usp_TreeSpace_CRUD
    @Action         NVARCHAR(30),
    @SpaceId        UNIQUEIDENTIFIER = NULL,
    @TreeId         INT              = NULL,
    @MemberId       INT              = NULL,
    @UserId         INT              = NULL,
    @JsonPayload    NVARCHAR(MAX)    = NULL,
    @ForceDelete    BIT              = 0
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @ActionUpper NVARCHAR(30) = UPPER(LTRIM(RTRIM(@Action)));
    DECLARE @ResultJson  NVARCHAR(MAX);

    BEGIN TRY

        /* ================================================================
           1. GET ALL SPACES AS JSON
           ================================================================ */
        IF @ActionUpper = N'GET_SPACES_JSON'
        BEGIN
            SET @ResultJson = ISNULL((
                SELECT
                    s.Id                                                AS spaceId,
                    s.Name                                              AS spaceName,
                    s.CreatedByUserId                                   AS createdByUserId,
                    ISNULL(u.FullName, N'')                             AS ownerName,
                    CONVERT(VARCHAR(19), s.CreatedAtUtc, 126) + 'Z'     AS createdAtUtc,
                    CASE WHEN s.UpdatedAtUtc IS NOT NULL
                         THEN CONVERT(VARCHAR(19), s.UpdatedAtUtc, 126) + 'Z'
                         ELSE NULL END                                  AS updatedAtUtc,
                    ISNULL(tc.TreeCount, 0)                             AS treeCount
                FROM dbo.FamilySpaces s
                LEFT JOIN dbo.Users u ON TRY_CAST(s.CreatedByUserId AS INT) = u.UserId
                OUTER APPLY (
                    SELECT COUNT(*) AS TreeCount
                    FROM dbo.FamilyTrees t
                    WHERE t.SpaceId = s.Id
                ) tc
                WHERE (@UserId IS NULL OR s.CreatedByUserId = CAST(@UserId AS NVARCHAR(450)))
                ORDER BY s.Name
                FOR JSON PATH, INCLUDE_NULL_VALUES
            ), N'[]');

            SELECT
                CAST(1 AS BIT)          AS success,
                N'Spaces loaded'        AS message,
                JSON_QUERY(@ResultJson) AS data
            FOR JSON PATH, WITHOUT_ARRAY_WRAPPER;
            RETURN;
        END;

        /* ================================================================
           2. GET SINGLE SPACE BY ID (WITH NESTED TREES)
           ================================================================ */
        IF @ActionUpper = N'GET_SPACE_BY_ID_JSON'
        BEGIN
            IF @SpaceId IS NULL
                THROW 52001, N'@SpaceId is required for GET_SPACE_BY_ID_JSON.', 1;

            SET @ResultJson = (
                SELECT
                    s.Id                                                AS spaceId,
                    s.Name                                              AS spaceName,
                    s.CreatedByUserId                                   AS createdByUserId,
                    ISNULL(u.FullName, N'')                             AS ownerName,
                    CONVERT(VARCHAR(19), s.CreatedAtUtc, 126) + 'Z'     AS createdAtUtc,
                    CASE WHEN s.UpdatedAtUtc IS NOT NULL
                         THEN CONVERT(VARCHAR(19), s.UpdatedAtUtc, 126) + 'Z'
                         ELSE NULL END                                  AS updatedAtUtc,
                    JSON_QUERY(ISNULL((
                        SELECT
                            t.TreeId                                    AS treeId,
                            t.TreeName                                  AS treeName,
                            ISNULL(t.Description, N'')                  AS description,
                            CAST(t.DefaultRootMemberId AS VARCHAR(20))  AS defaultRootMemberId,
                            t.IsPublic                                  AS isPublic,
                            ISNULL(mc.MemberCount, 0)                   AS memberCount,
                            ISNULL(mc.MemorialCount, 0)                 AS memorialCount
                        FROM dbo.FamilyTrees t
                        OUTER APPLY (
                            SELECT
                                COUNT(*) AS MemberCount,
                                SUM(CASE WHEN m.LifeStatus = N'Deceased' THEN 1 ELSE 0 END) AS MemorialCount
                            FROM dbo.FamilyMembers m
                            WHERE m.TreeId = t.TreeId AND m.IsDeleted = 0
                        ) mc
                        WHERE t.SpaceId = s.Id
                        ORDER BY t.TreeName
                        FOR JSON PATH, INCLUDE_NULL_VALUES
                    ), N'[]'))                                          AS trees
                FROM dbo.FamilySpaces s
                LEFT JOIN dbo.Users u ON TRY_CAST(s.CreatedByUserId AS INT) = u.UserId
                WHERE s.Id = @SpaceId
                FOR JSON PATH, WITHOUT_ARRAY_WRAPPER, INCLUDE_NULL_VALUES
            );

            IF @ResultJson IS NULL
                THROW 52002, N'Space not found.', 1;

            SELECT
                CAST(1 AS BIT)          AS success,
                N'Space found'          AS message,
                JSON_QUERY(@ResultJson) AS data
            FOR JSON PATH, WITHOUT_ARRAY_WRAPPER;
            RETURN;
        END;

        /* ================================================================
           3. CREATE OR UPDATE SPACE FROM JSON
           ================================================================ */
        IF @ActionUpper IN (N'CREATE_SPACE_JSON', N'UPDATE_SPACE_JSON')
        BEGIN
            IF @JsonPayload IS NULL OR ISJSON(@JsonPayload) <> 1
                THROW 52003, N'Valid @JsonPayload is required.', 1;

            DECLARE
                @TargetSpaceId     UNIQUEIDENTIFIER,
                @SpaceName         NVARCHAR(150),
                @CreatedByUserId   NVARCHAR(450);

            SELECT
                @TargetSpaceId   = COALESCE(@SpaceId, TRY_CAST(COALESCE(j.spaceId, j.id) AS UNIQUEIDENTIFIER)),
                @SpaceName       = LTRIM(RTRIM(COALESCE(j.spaceName, j.name))),
                @CreatedByUserId = COALESCE(NULLIF(LTRIM(RTRIM(j.createdByUserId)), N''), CAST(@UserId AS NVARCHAR(450)))
            FROM OPENJSON(@JsonPayload) WITH (
                id              NVARCHAR(50)  '$.id',
                spaceId         NVARCHAR(50)  '$.spaceId',
                name            NVARCHAR(150) '$.name',
                spaceName       NVARCHAR(150) '$.spaceName',
                createdByUserId NVARCHAR(450) '$.createdByUserId'
            ) AS j;

            IF @SpaceName IS NULL OR @SpaceName = N''
                THROW 52004, N'spaceName (or name) is required.', 1;

            BEGIN TRANSACTION;

            IF @ActionUpper = N'CREATE_SPACE_JSON'
            BEGIN
                IF @CreatedByUserId IS NULL OR @CreatedByUserId = N''
                    THROW 52005, N'@UserId or createdByUserId is required for CREATE_SPACE_JSON.', 1;

                SET @TargetSpaceId = COALESCE(@TargetSpaceId, NEWID());

                INSERT INTO dbo.FamilySpaces (Id, Name, CreatedByUserId, CreatedAtUtc, UpdatedAtUtc)
                VALUES (@TargetSpaceId, @SpaceName, @CreatedByUserId, SYSUTCDATETIME(), NULL);
            END
            ELSE
            BEGIN
                IF @TargetSpaceId IS NULL OR NOT EXISTS (SELECT 1 FROM dbo.FamilySpaces WHERE Id = @TargetSpaceId)
                    THROW 52006, N'Valid existing SpaceId is required for UPDATE_SPACE_JSON.', 1;

                UPDATE dbo.FamilySpaces
                SET
                    Name         = @SpaceName,
                    UpdatedAtUtc = SYSUTCDATETIME()
                WHERE Id = @TargetSpaceId;
            END;

            COMMIT TRANSACTION;

            EXEC dbo.usp_TreeSpace_CRUD @Action = N'GET_SPACE_BY_ID_JSON', @SpaceId = @TargetSpaceId;
            RETURN;
        END;

        /* ================================================================
           4. DELETE SPACE
           ================================================================ */
        IF @ActionUpper = N'DELETE_SPACE'
        BEGIN
            IF @SpaceId IS NULL OR NOT EXISTS (SELECT 1 FROM dbo.FamilySpaces WHERE Id = @SpaceId)
                THROW 52007, N'Valid @SpaceId is required for DELETE_SPACE.', 1;

            IF @ForceDelete = 0 AND EXISTS (SELECT 1 FROM dbo.FamilyTrees WHERE SpaceId = @SpaceId)
                THROW 52008, N'Cannot delete space while trees are assigned to it. Reassign trees or pass @ForceDelete = 1.', 1;

            BEGIN TRANSACTION;

            UPDATE dbo.FamilyTrees SET SpaceId = NULL WHERE SpaceId = @SpaceId;
            DELETE FROM dbo.FamilySpaces WHERE Id = @SpaceId;

            COMMIT TRANSACTION;

            SELECT
                CAST(1 AS BIT)    AS success,
                N'Space deleted'  AS message,
                @SpaceId          AS spaceId
            FOR JSON PATH, WITHOUT_ARRAY_WRAPPER;
            RETURN;
        END;

        /* ================================================================
           5. GET ALL TREES AS JSON (Filterable by @SpaceId and/or @UserId)
           ================================================================ */
        IF @ActionUpper = N'GET_TREES_JSON'
        BEGIN
            SET @ResultJson = ISNULL((
                SELECT
                    t.TreeId                                            AS treeId,
                    t.SpaceId                                           AS spaceId,
                    ISNULL(s.Name, N'')                                 AS spaceName,
                    t.TreeName                                          AS treeName,
                    ISNULL(t.Description, N'')                          AS description,
                    CAST(t.DefaultRootMemberId AS VARCHAR(20))          AS defaultRootMemberId,
                    ISNULL(rm.FullName, N'')                            AS defaultRootName,
                    t.OwnerUserId                                       AS ownerUserId,
                    ISNULL(u.FullName, N'')                             AS ownerName,
                    t.IsPublic                                          AS isPublic,
                    CONVERT(VARCHAR(19), t.CreatedAtUtc, 126) + 'Z'     AS createdAtUtc,
                    ISNULL(mc.MemberCount, 0)                           AS memberCount,
                    ISNULL(mc.MemorialCount, 0)                         AS memorialCount
                FROM dbo.FamilyTrees t
                LEFT JOIN dbo.FamilySpaces s   ON s.Id = t.SpaceId
                LEFT JOIN dbo.Users u          ON u.UserId = t.OwnerUserId
                LEFT JOIN dbo.FamilyMembers rm ON rm.MemberId = t.DefaultRootMemberId AND rm.IsDeleted = 0
                OUTER APPLY (
                    SELECT
                        COUNT(*) AS MemberCount,
                        SUM(CASE WHEN m.LifeStatus = N'Deceased' THEN 1 ELSE 0 END) AS MemorialCount
                    FROM dbo.FamilyMembers m
                    WHERE m.TreeId = t.TreeId AND m.IsDeleted = 0
                ) mc
                WHERE (@SpaceId IS NULL OR t.SpaceId = @SpaceId)
                  AND (@UserId IS NULL OR t.OwnerUserId = @UserId OR t.IsPublic = 1)
                ORDER BY t.TreeId
                FOR JSON PATH, INCLUDE_NULL_VALUES
            ), N'[]');

            SELECT
                CAST(1 AS BIT)          AS success,
                N'Trees loaded'         AS message,
                JSON_QUERY(@ResultJson) AS data
            FOR JSON PATH, WITHOUT_ARRAY_WRAPPER;
            RETURN;
        END;

        /* ================================================================
           6. GET SINGLE TREE BY ID AS JSON
           ================================================================ */
        IF @ActionUpper = N'GET_TREE_BY_ID_JSON'
        BEGIN
            IF @TreeId IS NULL
                THROW 52009, N'@TreeId is required for GET_TREE_BY_ID_JSON.', 1;

            SET @ResultJson = (
                SELECT
                    t.TreeId                                            AS treeId,
                    t.SpaceId                                           AS spaceId,
                    ISNULL(s.Name, N'')                                 AS spaceName,
                    t.TreeName                                          AS treeName,
                    ISNULL(t.Description, N'')                          AS description,
                    CAST(t.DefaultRootMemberId AS VARCHAR(20))          AS defaultRootMemberId,
                    ISNULL(rm.FullName, N'')                            AS defaultRootName,
                    t.OwnerUserId                                       AS ownerUserId,
                    ISNULL(u.FullName, N'')                             AS ownerName,
                    t.IsPublic                                          AS isPublic,
                    CONVERT(VARCHAR(19), t.CreatedAtUtc, 126) + 'Z'     AS createdAtUtc,
                    ISNULL(mc.MemberCount, 0)                           AS memberCount,
                    ISNULL(mc.MemorialCount, 0)                         AS memorialCount
                FROM dbo.FamilyTrees t
                LEFT JOIN dbo.FamilySpaces s   ON s.Id = t.SpaceId
                LEFT JOIN dbo.Users u          ON u.UserId = t.OwnerUserId
                LEFT JOIN dbo.FamilyMembers rm ON rm.MemberId = t.DefaultRootMemberId AND rm.IsDeleted = 0
                OUTER APPLY (
                    SELECT
                        COUNT(*) AS MemberCount,
                        SUM(CASE WHEN m.LifeStatus = N'Deceased' THEN 1 ELSE 0 END) AS MemorialCount
                    FROM dbo.FamilyMembers m
                    WHERE m.TreeId = t.TreeId AND m.IsDeleted = 0
                ) mc
                WHERE t.TreeId = @TreeId
                FOR JSON PATH, WITHOUT_ARRAY_WRAPPER, INCLUDE_NULL_VALUES
            );

            IF @ResultJson IS NULL
                THROW 52010, N'Family tree not found.', 1;

            SELECT
                CAST(1 AS BIT)          AS success,
                N'Tree found'           AS message,
                JSON_QUERY(@ResultJson) AS data
            FOR JSON PATH, WITHOUT_ARRAY_WRAPPER;
            RETURN;
        END;

        /* ================================================================
           7. CREATE OR UPDATE FAMILY TREE FROM JSON
           ================================================================ */
        IF @ActionUpper IN (N'CREATE_TREE_JSON', N'UPDATE_TREE_JSON')
        BEGIN
            IF @JsonPayload IS NULL OR ISJSON(@JsonPayload) <> 1
                THROW 52011, N'Valid @JsonPayload is required.', 1;

            DECLARE
                @TargetTreeId   INT,
                @TreeSpaceId    UNIQUEIDENTIFIER,
                @TreeName       NVARCHAR(150),
                @TreeDesc       NVARCHAR(500),
                @DefaultRootId  INT,
                @IsPublic       BIT;

            SELECT
                @TargetTreeId  = COALESCE(@TreeId, j.treeId),
                @TreeSpaceId   = COALESCE(@SpaceId, TRY_CAST(NULLIF(j.spaceId, N'') AS UNIQUEIDENTIFIER)),
                @TreeName      = LTRIM(RTRIM(j.treeName)),
                @TreeDesc      = NULLIF(LTRIM(RTRIM(j.description)), N''),
                @DefaultRootId = TRY_CAST(NULLIF(j.defaultRootMemberId, N'') AS INT),
                @IsPublic      = ISNULL(j.isPublic, 0)
            FROM OPENJSON(@JsonPayload) WITH (
                treeId              INT           '$.treeId',
                spaceId             NVARCHAR(50)  '$.spaceId',
                treeName            NVARCHAR(150) '$.treeName',
                description         NVARCHAR(500) '$.description',
                defaultRootMemberId NVARCHAR(20)  '$.defaultRootMemberId',
                isPublic            BIT           '$.isPublic'
            ) AS j;

            IF @TreeName IS NULL OR @TreeName = N''
                THROW 52012, N'treeName is required.', 1;

            IF @TreeSpaceId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM dbo.FamilySpaces WHERE Id = @TreeSpaceId)
                THROW 52013, N'Specified SpaceId does not exist in FamilySpaces.', 1;

            BEGIN TRANSACTION;

            IF @ActionUpper = N'CREATE_TREE_JSON'
            BEGIN
                IF @UserId IS NULL
                    THROW 52014, N'@UserId (owner) is required for CREATE_TREE_JSON.', 1;

                INSERT INTO dbo.FamilyTrees (SpaceId, TreeName, Description, OwnerUserId, IsPublic)
                VALUES (@TreeSpaceId, @TreeName, @TreeDesc, @UserId, @IsPublic);

                SET @TargetTreeId = SCOPE_IDENTITY();
            END
            ELSE
            BEGIN
                IF @TargetTreeId IS NULL OR NOT EXISTS (SELECT 1 FROM dbo.FamilyTrees WHERE TreeId = @TargetTreeId)
                    THROW 52015, N'Valid existing TreeId is required for UPDATE_TREE_JSON.', 1;

                IF @DefaultRootId IS NOT NULL AND NOT EXISTS (
                    SELECT 1 FROM dbo.FamilyMembers
                    WHERE MemberId = @DefaultRootId AND TreeId = @TargetTreeId AND IsDeleted = 0
                )
                    THROW 52016, N'defaultRootMemberId must belong to this tree and be active.', 1;

                UPDATE dbo.FamilyTrees
                SET
                    SpaceId             = COALESCE(@TreeSpaceId, SpaceId),
                    TreeName            = @TreeName,
                    Description         = @TreeDesc,
                    DefaultRootMemberId = COALESCE(@DefaultRootId, DefaultRootMemberId),
                    IsPublic            = @IsPublic
                WHERE TreeId = @TargetTreeId;
            END;

            COMMIT TRANSACTION;

            EXEC dbo.usp_TreeSpace_CRUD @Action = N'GET_TREE_BY_ID_JSON', @TreeId = @TargetTreeId;
            RETURN;
        END;

        /* ================================================================
           8. SET DEFAULT ROOT MEMBER FOR A TREE
           ================================================================ */
        IF @ActionUpper = N'SET_DEFAULT_ROOT'
        BEGIN
            IF @TreeId IS NULL OR @MemberId IS NULL
                THROW 52017, N'@TreeId and @MemberId are required for SET_DEFAULT_ROOT.', 1;

            IF NOT EXISTS (
                SELECT 1 FROM dbo.FamilyMembers
                WHERE MemberId = @MemberId AND TreeId = @TreeId AND IsDeleted = 0
            )
                THROW 52018, N'Specified @MemberId does not belong to @TreeId or is deleted.', 1;

            UPDATE dbo.FamilyTrees
            SET DefaultRootMemberId = @MemberId
            WHERE TreeId = @TreeId;

            EXEC dbo.usp_TreeSpace_CRUD @Action = N'GET_TREE_BY_ID_JSON', @TreeId = @TreeId;
            RETURN;
        END;

        /* ================================================================
           9. DELETE FAMILY TREE
           ================================================================ */
        IF @ActionUpper = N'DELETE_TREE'
        BEGIN
            IF @TreeId IS NULL OR NOT EXISTS (SELECT 1 FROM dbo.FamilyTrees WHERE TreeId = @TreeId)
                THROW 52019, N'Valid @TreeId is required for DELETE_TREE.', 1;

            IF @ForceDelete = 0 AND EXISTS (SELECT 1 FROM dbo.FamilyMembers WHERE TreeId = @TreeId AND IsDeleted = 0)
                THROW 52020, N'Tree still contains active members. Remove members first or pass @ForceDelete = 1.', 1;

            BEGIN TRANSACTION;

            UPDATE dbo.FamilyTrees SET DefaultRootMemberId = NULL WHERE TreeId = @TreeId;

            UPDATE u
            SET u.LinkedMemberId = NULL
            FROM dbo.Users u
            INNER JOIN dbo.FamilyMembers m ON m.MemberId = u.LinkedMemberId
            WHERE m.TreeId = @TreeId;

            DELETE p
            FROM dbo.MemberPartnerships p
            INNER JOIN dbo.FamilyMembers m ON m.MemberId = p.Member1Id OR m.MemberId = p.Member2Id
            WHERE m.TreeId = @TreeId;

            UPDATE dbo.FamilyMembers
            SET FatherId = NULL, MotherId = NULL
            WHERE TreeId = @TreeId;

            DELETE FROM dbo.FamilyMembers WHERE TreeId = @TreeId;
            DELETE FROM dbo.FamilyTrees WHERE TreeId = @TreeId;

            COMMIT TRANSACTION;

            SELECT
                CAST(1 AS BIT)       AS success,
                N'Family tree deleted' AS message,
                @TreeId              AS treeId
            FOR JSON PATH, WITHOUT_ARRAY_WRAPPER;
            RETURN;
        END;

        THROW 52099, N'Unsupported @Action supplied to usp_TreeSpace_CRUD.', 1;

    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0
            ROLLBACK TRANSACTION;

        SELECT
            CAST(0 AS BIT)  AS success,
            ERROR_NUMBER()  AS errorCode,
            ERROR_MESSAGE() AS message
        FOR JSON PATH, WITHOUT_ARRAY_WRAPPER;
    END CATCH
END
GO

