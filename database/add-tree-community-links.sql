SET NOCOUNT ON;
SET XACT_ABORT ON;

IF OBJECT_ID(N'dbo.TreeCommunityLinks', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.TreeCommunityLinks
    (
        TreeId           INT            NOT NULL,
        WhatsAppGroupUrl NVARCHAR(400)  NULL,
        TelegramGroupUrl NVARCHAR(400)  NULL,
        UpdatedByUserId  INT            NULL,
        UpdatedAtUtc     DATETIME2(7)   NOT NULL CONSTRAINT DF_TreeCommunityLinks_Updated DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT PK_TreeCommunityLinks PRIMARY KEY (TreeId),
        CONSTRAINT FK_TreeCommunityLinks_Tree FOREIGN KEY (TreeId) REFERENCES dbo.FamilyTrees (TreeId) ON DELETE CASCADE,
        CONSTRAINT FK_TreeCommunityLinks_User FOREIGN KEY (UpdatedByUserId) REFERENCES dbo.Users (UserId) ON DELETE SET NULL
    );
END;
GO
