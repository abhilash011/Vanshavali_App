SET NOCOUNT ON;

IF OBJECT_ID(N'dbo.UserProfiles', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.UserProfiles
    (
        UserId int NOT NULL,
        Nickname nvarchar(100) NULL,
        City nvarchar(100) NULL,
        Bio nvarchar(1000) NULL,
        PhotoBytes varbinary(max) NULL,
        PhotoContentType varchar(10) NULL,
        CONSTRAINT PK_UserProfiles PRIMARY KEY (UserId),
        CONSTRAINT FK_UserProfiles_Users FOREIGN KEY (UserId)
            REFERENCES dbo.Users (UserId) ON DELETE CASCADE,
        CONSTRAINT CK_UserProfiles_Photo CHECK
        (
            (PhotoBytes IS NULL AND PhotoContentType IS NULL)
            OR
            (PhotoBytes IS NOT NULL AND PhotoContentType IS NOT NULL
                AND PhotoContentType IN ('image/jpeg', 'image/png', 'image/webp')
                AND DATALENGTH(PhotoBytes) BETWEEN 1 AND 2097152)
        )
    );
END;
