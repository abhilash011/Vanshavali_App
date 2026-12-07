SET NOCOUNT ON;
SET XACT_ABORT ON;

IF OBJECT_ID(N'dbo.MemberAttachments', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.MemberAttachments
    (
        AttachmentId     INT IDENTITY(1,1) NOT NULL,
        TreeId           INT               NOT NULL,
        MemberId         INT               NOT NULL,
        UploadedByUserId INT               NULL,
        Title            NVARCHAR(120)     NOT NULL,
        Category         NVARCHAR(30)      NOT NULL CONSTRAINT DF_MemberAttachments_Category DEFAULT (N'Photo'),
        FileName         NVARCHAR(180)     NOT NULL,
        ContentType      NVARCHAR(80)      NOT NULL,
        FileBytes        VARBINARY(MAX)    NOT NULL,
        Notes            NVARCHAR(300)     NULL,
        CreatedAtUtc     DATETIME2(7)      NOT NULL CONSTRAINT DF_MemberAttachments_Created DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT PK_MemberAttachments PRIMARY KEY (AttachmentId),
        CONSTRAINT CK_MemberAttachments_Category CHECK (Category IN (N'Photo', N'Document', N'Certificate', N'Story')),
        CONSTRAINT FK_MemberAttachments_Tree FOREIGN KEY (TreeId) REFERENCES dbo.FamilyTrees (TreeId),
        CONSTRAINT FK_MemberAttachments_Member FOREIGN KEY (MemberId) REFERENCES dbo.FamilyMembers (MemberId),
        CONSTRAINT FK_MemberAttachments_User FOREIGN KEY (UploadedByUserId) REFERENCES dbo.Users (UserId)
    );

    CREATE INDEX IX_MemberAttachments_TreeMember
        ON dbo.MemberAttachments (TreeId, MemberId, CreatedAtUtc DESC);
END;
GO
