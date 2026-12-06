SET NOCOUNT ON;
SET XACT_ABORT ON;

IF OBJECT_ID(N'dbo.MemberLocationPlaces', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.MemberLocationPlaces
    (
        PlaceId      INT IDENTITY(1,1) NOT NULL,
        TreeId       INT               NOT NULL,
        MemberId     INT               NOT NULL,
        PlaceLabel   NVARCHAR(80)      NOT NULL,
        Latitude     DECIMAL(9,6)      NOT NULL,
        Longitude    DECIMAL(9,6)      NOT NULL,
        Notes        NVARCHAR(200)     NULL,
        UpdatedAtUtc DATETIME2(7)      NOT NULL CONSTRAINT DF_MemberLocationPlaces_Updated DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT PK_MemberLocationPlaces PRIMARY KEY (PlaceId),
        CONSTRAINT FK_MemberLocationPlaces_Tree FOREIGN KEY (TreeId) REFERENCES dbo.FamilyTrees (TreeId),
        CONSTRAINT FK_MemberLocationPlaces_Member FOREIGN KEY (MemberId) REFERENCES dbo.FamilyMembers (MemberId)
    );

    CREATE INDEX IX_MemberLocationPlaces_TreeMember
        ON dbo.MemberLocationPlaces (TreeId, MemberId);
END;

IF OBJECT_ID(N'dbo.MemberPhotos', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.MemberPhotos
    (
        MemberId     INT            NOT NULL,
        TreeId       INT            NOT NULL,
        ContentType  NVARCHAR(60)   NOT NULL,
        PhotoBytes   VARBINARY(MAX) NOT NULL,
        UpdatedAtUtc DATETIME2(7)   NOT NULL CONSTRAINT DF_MemberPhotos_Updated DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT PK_MemberPhotos PRIMARY KEY (MemberId),
        CONSTRAINT FK_MemberPhotos_Tree FOREIGN KEY (TreeId) REFERENCES dbo.FamilyTrees (TreeId),
        CONSTRAINT FK_MemberPhotos_Member FOREIGN KEY (MemberId) REFERENCES dbo.FamilyMembers (MemberId)
    );
END;
GO
