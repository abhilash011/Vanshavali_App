SET NOCOUNT ON;

IF OBJECT_ID(N'dbo.GmailSettings', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.GmailSettings
    (
        Id tinyint NOT NULL,
        EncryptedPayload varbinary(4096) NOT NULL,
        UpdatedAtUtc datetime2(7) NOT NULL,
        CONSTRAINT PK_GmailSettings PRIMARY KEY (Id),
        CONSTRAINT CK_GmailSettings_SingleRow CHECK (Id = 1),
        CONSTRAINT CK_GmailSettings_PayloadLength CHECK (DATALENGTH(EncryptedPayload) > 29)
    );
END;
