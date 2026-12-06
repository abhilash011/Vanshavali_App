SET NOCOUNT ON;
SET XACT_ABORT ON;

IF OBJECT_ID(N'dbo.MemberInvitations', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.MemberInvitations
    (
        InvitationId     INT IDENTITY(1,1) NOT NULL,
        TreeId           INT               NOT NULL,
        MemberId         INT               NOT NULL,
        ReferNo          NVARCHAR(32)      NOT NULL,
        ProfileScope     NVARCHAR(20)      NOT NULL CONSTRAINT DF_MemberInvitations_Scope DEFAULT (N'Self'),
        Email            NVARCHAR(150)     NOT NULL,
        Status           NVARCHAR(20)      NOT NULL CONSTRAINT DF_MemberInvitations_Status DEFAULT (N'Pending'),
        InvitedByUserId  INT               NOT NULL,
        AcceptedByUserId INT               NULL,
        CreatedAtUtc     DATETIME2(7)      NOT NULL CONSTRAINT DF_MemberInvitations_Created DEFAULT (SYSUTCDATETIME()),
        ValidatedAtUtc   DATETIME2(7)      NULL,
        CONSTRAINT PK_MemberInvitations PRIMARY KEY (InvitationId),
        CONSTRAINT UQ_MemberInvitations_Member UNIQUE (MemberId),
        CONSTRAINT UQ_MemberInvitations_ReferNo UNIQUE (ReferNo),
        CONSTRAINT CK_MemberInvitations_Scope CHECK (ProfileScope IN (N'Self', N'Behalf')),
        CONSTRAINT CK_MemberInvitations_Status CHECK (Status IN (N'Pending', N'Validated')),
        CONSTRAINT FK_MemberInvitations_Tree FOREIGN KEY (TreeId) REFERENCES dbo.FamilyTrees (TreeId),
        CONSTRAINT FK_MemberInvitations_Member FOREIGN KEY (MemberId) REFERENCES dbo.FamilyMembers (MemberId),
        CONSTRAINT FK_MemberInvitations_InvitedBy FOREIGN KEY (InvitedByUserId) REFERENCES dbo.Users (UserId),
        CONSTRAINT FK_MemberInvitations_AcceptedBy FOREIGN KEY (AcceptedByUserId) REFERENCES dbo.Users (UserId)
    );
END;

IF OBJECT_ID(N'dbo.MemberLocations', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.MemberLocations
    (
        MemberId       INT           NOT NULL,
        CurrentLat     DECIMAL(9,6)  NULL,
        CurrentLng     DECIMAL(9,6)  NULL,
        CurrentLabel   NVARCHAR(200) NULL,
        ResidenceLat   DECIMAL(9,6)  NULL,
        ResidenceLng   DECIMAL(9,6)  NULL,
        ResidenceLabel NVARCHAR(200) NULL,
        UpdatedAtUtc   DATETIME2(7)  NOT NULL CONSTRAINT DF_MemberLocations_Updated DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT PK_MemberLocations PRIMARY KEY (MemberId),
        CONSTRAINT FK_MemberLocations_Member FOREIGN KEY (MemberId) REFERENCES dbo.FamilyMembers (MemberId)
    );
END;
GO
