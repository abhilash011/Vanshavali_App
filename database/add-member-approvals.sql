SET NOCOUNT ON;
SET XACT_ABORT ON;

IF OBJECT_ID(N'dbo.MemberApprovals', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.MemberApprovals
    (
        ApprovalId       INT IDENTITY(1,1) NOT NULL,
        TreeId           INT               NOT NULL,
        MemberId         INT               NOT NULL,
        ApprovedByUserId INT               NOT NULL,
        ValidationNote   NVARCHAR(250)     NULL,
        ApprovedAtUtc    DATETIME2(7)      NOT NULL CONSTRAINT DF_MemberApprovals_At DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT PK_MemberApprovals PRIMARY KEY (ApprovalId),
        CONSTRAINT UQ_MemberApprovals_MemberUser UNIQUE (MemberId, ApprovedByUserId),
        CONSTRAINT FK_MemberApprovals_Tree FOREIGN KEY (TreeId) REFERENCES dbo.FamilyTrees (TreeId),
        CONSTRAINT FK_MemberApprovals_Member FOREIGN KEY (MemberId) REFERENCES dbo.FamilyMembers (MemberId),
        CONSTRAINT FK_MemberApprovals_User FOREIGN KEY (ApprovedByUserId) REFERENCES dbo.Users (UserId)
    );

    CREATE INDEX IX_MemberApprovals_TreeMember
        ON dbo.MemberApprovals (TreeId, MemberId);
END;
GO
