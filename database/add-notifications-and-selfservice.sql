SET NOCOUNT ON;
SET XACT_ABORT ON;

IF OBJECT_ID(N'dbo.UserNotifications', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.UserNotifications
    (
        NotificationId INT IDENTITY(1,1) NOT NULL,
        UserId         INT               NOT NULL,
        TreeId         INT               NULL,
        MemberId       INT               NULL,
        Kind           NVARCHAR(40)      NOT NULL CONSTRAINT DF_UserNotifications_Kind DEFAULT (N'General'),
        Title          NVARCHAR(140)     NOT NULL,
        Message        NVARCHAR(400)     NOT NULL,
        IsRead         BIT               NOT NULL CONSTRAINT DF_UserNotifications_IsRead DEFAULT ((0)),
        CreatedAtUtc   DATETIME2(7)      NOT NULL CONSTRAINT DF_UserNotifications_Created DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT PK_UserNotifications PRIMARY KEY (NotificationId),
        CONSTRAINT FK_UserNotifications_User FOREIGN KEY (UserId) REFERENCES dbo.Users (UserId),
        CONSTRAINT FK_UserNotifications_Tree FOREIGN KEY (TreeId) REFERENCES dbo.FamilyTrees (TreeId),
        CONSTRAINT FK_UserNotifications_Member FOREIGN KEY (MemberId) REFERENCES dbo.FamilyMembers (MemberId)
    );

    CREATE INDEX IX_UserNotifications_User_Unread
        ON dbo.UserNotifications (UserId, IsRead, CreatedAtUtc DESC);
END;
GO
