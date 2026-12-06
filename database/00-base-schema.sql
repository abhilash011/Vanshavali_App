SET NOCOUNT ON;
SET XACT_ABORT ON;

IF OBJECT_ID(N'dbo.__EFMigrationsHistory', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.__EFMigrationsHistory
    (
        MigrationId    NVARCHAR(150) NOT NULL,
        ProductVersion NVARCHAR(32)  NOT NULL,
        CONSTRAINT PK___EFMigrationsHistory PRIMARY KEY (MigrationId)
    );
END;

IF OBJECT_ID(N'dbo.Users', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.Users
    (
        UserId              INT           IDENTITY(1,1) NOT NULL,
        Username            NVARCHAR(50)  NOT NULL,
        Email               NVARCHAR(150) NOT NULL,
        PasswordHash        NVARCHAR(255) NOT NULL,
        PasswordSalt        NVARCHAR(128) NULL,
        FullName            NVARCHAR(150) NOT NULL,
        Role                NVARCHAR(20)  NOT NULL CONSTRAINT DF_Users_Role DEFAULT (N'Viewer'),
        LinkedMemberId      INT           NULL,
        IsActive            BIT           NOT NULL CONSTRAINT DF_Users_IsActive DEFAULT ((1)),
        IsEmailVerified     BIT           NOT NULL CONSTRAINT DF_Users_IsEmailVerified DEFAULT ((0)),
        FailedLoginAttempts TINYINT       NOT NULL CONSTRAINT DF_Users_FailedAttempts DEFAULT ((0)),
        LockoutEndUtc       DATETIME2(0)  NULL,
        LastLoginUtc        DATETIME2(0)  NULL,
        CreatedAtUtc        DATETIME2(0)  NOT NULL CONSTRAINT DF_Users_Created DEFAULT (SYSUTCDATETIME()),
        UpdatedAtUtc        DATETIME2(0)  NOT NULL CONSTRAINT DF_Users_Updated DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT PK_Users PRIMARY KEY (UserId),
        CONSTRAINT UQ_Users_Username UNIQUE (Username),
        CONSTRAINT UQ_Users_Email UNIQUE (Email),
        CONSTRAINT CK_Users_Role CHECK (Role IN (N'Admin', N'Editor', N'Viewer'))
    );
END;

IF OBJECT_ID(N'dbo.UserSessions', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.UserSessions
    (
        SessionId        UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_UserSessions_SessionId DEFAULT (NEWSEQUENTIALID()),
        UserId           INT              NOT NULL,
        RefreshTokenHash NVARCHAR(255)    NOT NULL,
        DeviceInfo       NVARCHAR(250)    NULL,
        IpAddress        NVARCHAR(45)     NULL,
        ExpiresAtUtc     DATETIME2(0)     NOT NULL,
        RevokedAtUtc     DATETIME2(0)     NULL,
        CreatedAtUtc     DATETIME2(0)     NOT NULL CONSTRAINT DF_UserSessions_Created DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT PK_UserSessions PRIMARY KEY (SessionId),
        CONSTRAINT FK_UserSessions_User FOREIGN KEY (UserId) REFERENCES dbo.Users (UserId)
    );

    CREATE INDEX IX_UserSessions_UserId_Expires
        ON dbo.UserSessions (UserId, ExpiresAtUtc);
END;

IF OBJECT_ID(N'dbo.FamilySpaces', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.FamilySpaces
    (
        Id              UNIQUEIDENTIFIER NOT NULL,
        Name            NVARCHAR(160)    NOT NULL,
        CreatedByUserId NVARCHAR(128)    NOT NULL,
        CreatedAtUtc    DATETIME2(7)     NOT NULL,
        UpdatedAtUtc    DATETIME2(7)     NULL,
        CONSTRAINT PK_FamilySpaces PRIMARY KEY (Id)
    );

    CREATE INDEX IX_FamilySpaces_CreatedByUserId_Name
        ON dbo.FamilySpaces (CreatedByUserId, Name);
END;

IF OBJECT_ID(N'dbo.FamilyTrees', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.FamilyTrees
    (
        TreeId              INT              IDENTITY(1,1) NOT NULL,
        TreeName            NVARCHAR(150)    NOT NULL,
        Description         NVARCHAR(500)    NULL,
        DefaultRootMemberId INT              NULL,
        OwnerUserId         INT              NOT NULL,
        IsPublic            BIT              NOT NULL CONSTRAINT DF_FamilyTrees_IsPublic DEFAULT ((0)),
        CreatedAtUtc        DATETIME2(0)     NOT NULL CONSTRAINT DF_FamilyTrees_Created DEFAULT (SYSUTCDATETIME()),
        SpaceId             UNIQUEIDENTIFIER NULL,
        CONSTRAINT PK_FamilyTrees PRIMARY KEY (TreeId),
        CONSTRAINT FK_FamilyTrees_Owner FOREIGN KEY (OwnerUserId) REFERENCES dbo.Users (UserId),
        CONSTRAINT FK_FamilyTrees_Space FOREIGN KEY (SpaceId) REFERENCES dbo.FamilySpaces (Id)
    );
END;

IF OBJECT_ID(N'dbo.FamilyMembers', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.FamilyMembers
    (
        MemberId        INT           IDENTITY(1,1) NOT NULL,
        TreeId          INT           NOT NULL,
        FullName        NVARCHAR(150) NOT NULL,
        Gender          NVARCHAR(10)  NOT NULL,
        LifeStatus      NVARCHAR(15)  NOT NULL CONSTRAINT DF_FamilyMembers_Status DEFAULT (N'Living'),
        DateOfBirth     DATE          NULL,
        FatherId        INT           NULL,
        MotherId        INT           NULL,
        Occupation      NVARCHAR(120) NULL,
        BloodGroup      NVARCHAR(10)  NULL,
        Birthplace      NVARCHAR(150) NULL,
        City            NVARCHAR(150) NULL,
        Phone           NVARCHAR(30)  NULL,
        Email           NVARCHAR(150) NULL,
        PhotoUrl        NVARCHAR(500) NULL,
        Notes           NVARCHAR(MAX) NULL,
        IsDeleted       BIT           NOT NULL CONSTRAINT DF_FamilyMembers_IsDeleted DEFAULT ((0)),
        CreatedByUserId INT           NULL,
        CreatedAtUtc    DATETIME2(0)  NOT NULL CONSTRAINT DF_FamilyMembers_Created DEFAULT (SYSUTCDATETIME()),
        UpdatedAtUtc    DATETIME2(0)  NOT NULL CONSTRAINT DF_FamilyMembers_Updated DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT PK_FamilyMembers PRIMARY KEY (MemberId),
        CONSTRAINT FK_FamilyMembers_Tree FOREIGN KEY (TreeId) REFERENCES dbo.FamilyTrees (TreeId),
        CONSTRAINT FK_FamilyMembers_Father FOREIGN KEY (FatherId) REFERENCES dbo.FamilyMembers (MemberId),
        CONSTRAINT FK_FamilyMembers_Mother FOREIGN KEY (MotherId) REFERENCES dbo.FamilyMembers (MemberId),
        CONSTRAINT FK_FamilyMembers_CreatedBy FOREIGN KEY (CreatedByUserId) REFERENCES dbo.Users (UserId),
        CONSTRAINT CK_FamilyMembers_Gender CHECK (Gender IN (N'male', N'female', N'other')),
        CONSTRAINT CK_FamilyMembers_Status CHECK (LifeStatus IN (N'Living', N'Deceased')),
        CONSTRAINT CK_FamilyMembers_NotOwnParent CHECK (FatherId <> MemberId AND MotherId <> MemberId)
    );

    CREATE INDEX IX_FamilyMembers_FatherId ON dbo.FamilyMembers (FatherId);
    CREATE INDEX IX_FamilyMembers_MotherId ON dbo.FamilyMembers (MotherId);
    CREATE INDEX IX_FamilyMembers_Tree_Active
        ON dbo.FamilyMembers (TreeId, IsDeleted)
        INCLUDE (FullName, Gender, LifeStatus, FatherId, MotherId);
END;

IF OBJECT_ID(N'dbo.MemberMemorials', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.MemberMemorials
    (
        MemberId      INT           NOT NULL,
        DateOfPassing DATE          NULL,
        PassingPlace  NVARCHAR(150) NULL,
        RestingPlace  NVARCHAR(150) NULL,
        CauseOfDeath  NVARCHAR(200) NULL,
        Tribute       NVARCHAR(MAX) NULL,
        UpdatedAtUtc  DATETIME2(0)  NOT NULL CONSTRAINT DF_MemberMemorials_Updated DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT PK_MemberMemorials PRIMARY KEY (MemberId),
        CONSTRAINT FK_MemberMemorials_Member FOREIGN KEY (MemberId) REFERENCES dbo.FamilyMembers (MemberId)
    );
END;

IF OBJECT_ID(N'dbo.MemberPartnerships', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.MemberPartnerships
    (
        PartnershipId    INT          IDENTITY(1,1) NOT NULL,
        Member1Id        INT          NOT NULL,
        Member2Id        INT          NOT NULL,
        RelationshipType NVARCHAR(20) NOT NULL CONSTRAINT DF_MemberPartnerships_Type DEFAULT (N'Married'),
        StartDate        DATE         NULL,
        EndDate          DATE         NULL,
        IsCurrent        BIT          NOT NULL CONSTRAINT DF_MemberPartnerships_IsCurrent DEFAULT ((1)),
        CreatedAtUtc     DATETIME2(0) NOT NULL CONSTRAINT DF_MemberPartnerships_Created DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT PK_MemberPartnerships PRIMARY KEY (PartnershipId),
        CONSTRAINT UQ_Partnerships_Pair UNIQUE (Member1Id, Member2Id),
        CONSTRAINT CK_Partnerships_Order CHECK (Member1Id < Member2Id),
        CONSTRAINT CK_Partnerships_Type CHECK (RelationshipType IN (N'Married', N'Partner', N'Divorced', N'Widowed')),
        CONSTRAINT FK_Partnerships_Member1 FOREIGN KEY (Member1Id) REFERENCES dbo.FamilyMembers (MemberId),
        CONSTRAINT FK_Partnerships_Member2 FOREIGN KEY (Member2Id) REFERENCES dbo.FamilyMembers (MemberId)
    );

    CREATE INDEX IX_MemberPartnerships_Member2 ON dbo.MemberPartnerships (Member2Id);
END;

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_Users_LinkedMember')
BEGIN
    ALTER TABLE dbo.Users
        ADD CONSTRAINT FK_Users_LinkedMember FOREIGN KEY (LinkedMemberId) REFERENCES dbo.FamilyMembers (MemberId);
END;

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_FamilyTrees_DefaultRoot')
BEGIN
    ALTER TABLE dbo.FamilyTrees
        ADD CONSTRAINT FK_FamilyTrees_DefaultRoot FOREIGN KEY (DefaultRootMemberId) REFERENCES dbo.FamilyMembers (MemberId);
END;

IF NOT EXISTS (SELECT 1 FROM dbo.__EFMigrationsHistory WHERE MigrationId = N'20261205113628_InitialFamilySpaces')
BEGIN
    INSERT INTO dbo.__EFMigrationsHistory (MigrationId, ProductVersion)
    VALUES (N'20261205113628_InitialFamilySpaces', N'10.0.0');
END;
GO
