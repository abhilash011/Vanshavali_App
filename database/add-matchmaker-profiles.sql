SET NOCOUNT ON;
SET XACT_ABORT ON;

IF OBJECT_ID(N'dbo.MemberMatchProfiles', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.MemberMatchProfiles
    (
        MemberId        INT            NOT NULL,
        TreeId          INT            NOT NULL,
        IntentToMarry   BIT            NULL,
        Education       NVARCHAR(120)  NULL,
        Languages       NVARCHAR(150)  NULL,
        LookingFor      NVARCHAR(250)  NULL,
        AboutMe         NVARCHAR(1000) NULL,
        UpdatedByUserId INT            NULL,
        UpdatedAtUtc    DATETIME2(7)   NOT NULL CONSTRAINT DF_MemberMatchProfiles_Updated DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT PK_MemberMatchProfiles PRIMARY KEY (MemberId),
        CONSTRAINT FK_MemberMatchProfiles_Tree FOREIGN KEY (TreeId) REFERENCES dbo.FamilyTrees (TreeId),
        CONSTRAINT FK_MemberMatchProfiles_Member FOREIGN KEY (MemberId) REFERENCES dbo.FamilyMembers (MemberId),
        CONSTRAINT FK_MemberMatchProfiles_User FOREIGN KEY (UpdatedByUserId) REFERENCES dbo.Users (UserId)
    );

    CREATE INDEX IX_MemberMatchProfiles_Tree
        ON dbo.MemberMatchProfiles (TreeId, IntentToMarry);
END;

IF OBJECT_ID(N'dbo.MemberMatchInterests', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.MemberMatchInterests
    (
        UserId       INT          NOT NULL,
        MemberId     INT          NOT NULL,
        IsSaved      BIT          NOT NULL CONSTRAINT DF_MemberMatchInterests_Saved DEFAULT ((0)),
        IsInterested BIT          NOT NULL CONSTRAINT DF_MemberMatchInterests_Interested DEFAULT ((0)),
        UpdatedAtUtc DATETIME2(7) NOT NULL CONSTRAINT DF_MemberMatchInterests_Updated DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT PK_MemberMatchInterests PRIMARY KEY (UserId, MemberId),
        CONSTRAINT FK_MemberMatchInterests_User FOREIGN KEY (UserId) REFERENCES dbo.Users (UserId),
        CONSTRAINT FK_MemberMatchInterests_Member FOREIGN KEY (MemberId) REFERENCES dbo.FamilyMembers (MemberId)
    );

    CREATE INDEX IX_MemberMatchInterests_Member
        ON dbo.MemberMatchInterests (MemberId, IsInterested, IsSaved);
END;
GO
