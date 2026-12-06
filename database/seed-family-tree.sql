SET NOCOUNT ON;
SET XACT_ABORT ON;

/*
    Idempotent seed data for the Mahamuni / Dixit / Deshmukh / Vedhpathak
    family tree (19 members, 8 partnerships, 3 golden memorials).
    Requires at least one user row in dbo.Users (register via POST /api/v1/auth/register).
*/

BEGIN TRANSACTION;

DECLARE @OwnerUserId INT;
SELECT TOP (1) @OwnerUserId = UserId
FROM dbo.Users
WHERE IsActive = 1
ORDER BY UserId;

IF @OwnerUserId IS NULL
BEGIN
    ROLLBACK TRANSACTION;
    THROW 50000, N'No active user found in dbo.Users. Register an account first before running seed-family-tree.sql.', 1;
END;

DECLARE @SpaceId UNIQUEIDENTIFIER;
SELECT TOP (1) @SpaceId = Id
FROM dbo.FamilySpaces
WHERE Name = N'Mahamuni Heritage Space';

IF @SpaceId IS NULL
BEGIN
    SET @SpaceId = '517EF0A0-9E2A-4163-956C-DFDAE458CA0E';
    INSERT INTO dbo.FamilySpaces (Id, Name, CreatedByUserId, CreatedAtUtc, UpdatedAtUtc)
    VALUES (@SpaceId, N'Mahamuni Heritage Space', CAST(@OwnerUserId AS NVARCHAR(128)), SYSUTCDATETIME(), NULL);
END;

DECLARE @TreeId INT;
SELECT TOP (1) @TreeId = TreeId
FROM dbo.FamilyTrees
WHERE TreeName = N'Mahamuni Family Tree';

IF @TreeId IS NULL
BEGIN
    IF NOT EXISTS (SELECT 1 FROM dbo.FamilyTrees WHERE TreeId = 1)
    BEGIN
        SET IDENTITY_INSERT dbo.FamilyTrees ON;
        INSERT INTO dbo.FamilyTrees (TreeId, TreeName, Description, DefaultRootMemberId, OwnerUserId, IsPublic, CreatedAtUtc, SpaceId)
        VALUES (
            1,
            N'Mahamuni Family Tree',
            N'Four-generation family heritage tree including Mahamuni, Dixit, Deshmukh, and Vedhpathak lineages.',
            NULL,
            @OwnerUserId,
            0,
            SYSUTCDATETIME(),
            @SpaceId
        );
        SET IDENTITY_INSERT dbo.FamilyTrees OFF;
        SET @TreeId = 1;
    END
    ELSE
    BEGIN
        INSERT INTO dbo.FamilyTrees (TreeName, Description, DefaultRootMemberId, OwnerUserId, IsPublic, CreatedAtUtc, SpaceId)
        VALUES (
            N'Mahamuni Family Tree',
            N'Four-generation family heritage tree including Mahamuni, Dixit, Deshmukh, and Vedhpathak lineages.',
            NULL,
            @OwnerUserId,
            0,
            SYSUTCDATETIME(),
            @SpaceId
        );
        SET @TreeId = SCOPE_IDENTITY();
    END;
END;

DECLARE @SeedMembers TABLE (
    MemberId     INT           NOT NULL PRIMARY KEY,
    FullName     NVARCHAR(150) NOT NULL,
    Gender       NVARCHAR(10)  NOT NULL,
    LifeStatus   NVARCHAR(15)  NOT NULL,
    DateOfBirth  DATE          NULL,
    FatherId     INT           NULL,
    MotherId     INT           NULL,
    Occupation   NVARCHAR(120) NULL,
    BloodGroup   NVARCHAR(10)  NULL,
    Birthplace   NVARCHAR(150) NULL,
    City         NVARCHAR(150) NULL,
    Notes        NVARCHAR(MAX) NULL
);

INSERT INTO @SeedMembers (MemberId, FullName, Gender, LifeStatus, DateOfBirth, FatherId, MotherId, Occupation, BloodGroup, Birthplace, City, Notes)
VALUES
    (4016, N'Vishwanath Babaji Mahamuni', N'male',   N'Deceased', '1938-05-10', NULL, NULL, N'Agriculture / Elder',    N'O+',  N'Mandhavgan, Ahilyanagar', N'Ahilyanagar, Maharashtra', N'Sample memorial details — click Edit to update exact dates and notes.'),
    (4015, N'Sonubai Vishwanath Mahamuni', N'female', N'Deceased', '1942-08-15', NULL, NULL, N'Homemaker',              N'A+',  N'Ahilyanagar',             N'Ahilyanagar, Maharashtra', N'Sample memorial details — click Edit to update exact dates and notes.'),
    (4004, N'Abhimanyu Mahadeo Mahamuni',  N'male',   N'Living',   '1968-03-14', 4016, 4015, N'Business / Agriculture', N'B+',  N'Mandhavgan, Ahilyanagar', N'Pune, Maharashtra',        N'Father.'),
    (4006, N'Anjali Pandit Mahamuni',      N'female', N'Living',   '1972-11-22', 4024, 4025, N'Homemaker',              N'O+',  N'Maharashtra',             N'Pune, Maharashtra',        N'Mother. Click the tree icon on her card to view Maternal Grandparents.'),
    (4019, N'Sanjay Vishwanath Mahamuni',  N'male',   N'Living',   '1971-07-04', 4016, 4015, N'Business',               N'O+',  N'Mandhavgan, Ahilyanagar', N'Ahilyanagar, Maharashtra', N'Sample Paternal Uncle (edit or remove as needed).'),
    (4020, N'Sunita Sanjay Mahamuni',      N'female', N'Living',   '1975-02-19', NULL, NULL, N'Teacher',                N'AB+', N'Pune',                    N'Ahilyanagar, Maharashtra', N'Sample Paternal Aunt (edit or remove as needed).'),
    (4005, N'Abhilash Abhimanyu Mahamuni', N'male',   N'Living',   '1997-02-11', 4004, 4006, N'Senior Technical Lead',  N'B+',  N'Mandhavgan, Ahilyanagar', N'Pune, Maharashtra',        N'Full-Stack Developer & Technical Lead.'),
    (4007, N'Gauri Dixit Mahamuni',        N'female', N'Living',   '1998-06-18', 4022, 4023, N'Professional',           N'O+',  N'Pune, Maharashtra',       N'Pune, Maharashtra',        N'Wife. Click the tree icon on her card to view the Dixit parental tree.'),
    (4008, N'Anuja Mahamuni Vedhpathak',   N'female', N'Living',   '1994-10-05', 4004, 4006, N'Professional',           N'A+',  N'Mandhavgan, Ahilyanagar', N'Pune, Maharashtra',        N'Sister.'),
    (4018, N'Rajesh Vedhpathak',           N'male',   N'Living',   '1992-01-25', 4026, 4027, N'Engineer',               N'O+',  N'Pune, Maharashtra',       N'Pune, Maharashtra',        N'Sample Brother-in-law. Click the tree icon to view the Vedhpathak parental tree.'),
    (4021, N'Rohan Sanjay Mahamuni',       N'male',   N'Living',   '1999-12-03', 4019, 4020, N'Engineer',               N'O+',  N'Ahilyanagar',             N'Pune, Maharashtra',        N'Sample First Cousin (edit or remove as needed).'),
    (4017, N'Arya Vedhpathak',             N'female', N'Living',   '2022-04-12', 4018, 4008, N'Child',                  N'A+',  N'Pune, Maharashtra',       N'Pune, Maharashtra',        N'Niece (properly linked to Anuja & Rajesh).'),
    (4022, N'Pradeep Dixit',               N'male',   N'Living',   '1967-09-12', NULL, NULL, N'Retired Officer',        N'A+',  N'Maharashtra',             N'Pune, Maharashtra',        N'Sample Father-in-law (Dixit family tree).'),
    (4023, N'Meena Dixit',                 N'female', N'Living',   '1971-04-28', NULL, NULL, N'Homemaker',              N'B+',  N'Maharashtra',             N'Pune, Maharashtra',        N'Sample Mother-in-law (Dixit family tree).'),
    (4028, N'Aarav Dixit',                 N'male',   N'Living',   '2001-09-10', 4022, 4023, N'Designer',               N'A+',  N'Pune, Maharashtra',       N'Pune, Maharashtra',        N'Sample Brother-in-law (Gauri''s brother).'),
    (4024, N'Pandit Deshmukh',             N'male',   N'Deceased', '1945-01-20', NULL, NULL, N'Retired',                N'O+',  N'Maharashtra',             N'Pune, Maharashtra',        N'Sample Maternal Grandfather — click Edit to update details.'),
    (4025, N'Kusum Pandit',                N'female', N'Living',   '1949-06-11', NULL, NULL, N'Homemaker',              N'B+',  N'Maharashtra',             N'Pune, Maharashtra',        N'Sample Maternal Grandmother (edit name/details as needed).'),
    (4026, N'Mohan Vedhpathak',            N'male',   N'Living',   '1963-08-05', NULL, NULL, N'Retired',                N'O+',  N'Pune, Maharashtra',       N'Pune, Maharashtra',        N'Sample Co-parent-in-law (Rajesh''s father).'),
    (4027, N'Savita Vedhpathak',           N'female', N'Living',   '1967-12-14', NULL, NULL, N'Homemaker',              N'A+',  N'Pune, Maharashtra',       N'Pune, Maharashtra',        N'Sample Co-parent-in-law (Rajesh''s mother).');

IF EXISTS (SELECT 1 FROM @SeedMembers s WHERE NOT EXISTS (SELECT 1 FROM dbo.FamilyMembers m WHERE m.MemberId = s.MemberId))
BEGIN
    SET IDENTITY_INSERT dbo.FamilyMembers ON;

    INSERT INTO dbo.FamilyMembers (
        MemberId, TreeId, FullName, Gender, LifeStatus, DateOfBirth,
        FatherId, MotherId, Occupation, BloodGroup, Birthplace, City,
        Phone, Email, PhotoUrl, Notes, IsDeleted, CreatedByUserId
    )
    SELECT
        s.MemberId, @TreeId, s.FullName, s.Gender, s.LifeStatus, s.DateOfBirth,
        NULL, NULL, s.Occupation, s.BloodGroup, s.Birthplace, s.City,
        NULL, NULL, NULL, s.Notes, 0, @OwnerUserId
    FROM @SeedMembers s
    WHERE NOT EXISTS (SELECT 1 FROM dbo.FamilyMembers m WHERE m.MemberId = s.MemberId);

    SET IDENTITY_INSERT dbo.FamilyMembers OFF;

    UPDATE m
    SET
        m.FatherId = s.FatherId,
        m.MotherId = s.MotherId
    FROM dbo.FamilyMembers m
    INNER JOIN @SeedMembers s ON s.MemberId = m.MemberId
    WHERE m.TreeId = @TreeId
      AND (m.FatherId IS NULL AND s.FatherId IS NOT NULL OR m.MotherId IS NULL AND s.MotherId IS NOT NULL);
END;

DECLARE @SeedMemorials TABLE (
    MemberId      INT           NOT NULL PRIMARY KEY,
    DateOfPassing DATE          NULL,
    PassingPlace  NVARCHAR(150) NULL,
    RestingPlace  NVARCHAR(150) NULL,
    CauseOfDeath  NVARCHAR(200) NULL,
    Tribute       NVARCHAR(MAX) NULL
);

INSERT INTO @SeedMemorials (MemberId, DateOfPassing, PassingPlace, RestingPlace, CauseOfDeath, Tribute)
VALUES
    (4016, '2016-11-18', N'Mandhavgan, Ahilyanagar', N'Mandhavgan, Ahilyanagar', N'Natural causes', N'Remembered with deep respect for his wisdom, values, and devotion to the family.'),
    (4015, '2020-03-09', N'Mandhavgan, Ahilyanagar', N'Mandhavgan, Ahilyanagar', N'Natural causes', N'Her warmth, kindness, and blessings continue to guide every generation of the family.'),
    (4024, '2019-07-14', N'Pune, Maharashtra',       N'Pune, Maharashtra',       N'Natural causes', N'Forever remembered for his integrity, gentle spirit, and lifelong love for his family.');

INSERT INTO dbo.MemberMemorials (MemberId, DateOfPassing, PassingPlace, RestingPlace, CauseOfDeath, Tribute)
SELECT s.MemberId, s.DateOfPassing, s.PassingPlace, s.RestingPlace, s.CauseOfDeath, s.Tribute
FROM @SeedMemorials s
WHERE EXISTS (SELECT 1 FROM dbo.FamilyMembers m WHERE m.MemberId = s.MemberId)
  AND NOT EXISTS (SELECT 1 FROM dbo.MemberMemorials mem WHERE mem.MemberId = s.MemberId);

DECLARE @SeedPartnerships TABLE (
    Member1Id INT NOT NULL,
    Member2Id INT NOT NULL
);

INSERT INTO @SeedPartnerships (Member1Id, Member2Id)
VALUES
    (4015, 4016),
    (4004, 4006),
    (4019, 4020),
    (4005, 4007),
    (4008, 4018),
    (4022, 4023),
    (4024, 4025),
    (4026, 4027);

INSERT INTO dbo.MemberPartnerships (Member1Id, Member2Id, RelationshipType, IsCurrent)
SELECT p.Member1Id, p.Member2Id, N'Married', 1
FROM @SeedPartnerships p
WHERE EXISTS (SELECT 1 FROM dbo.FamilyMembers m1 WHERE m1.MemberId = p.Member1Id)
  AND EXISTS (SELECT 1 FROM dbo.FamilyMembers m2 WHERE m2.MemberId = p.Member2Id)
  AND NOT EXISTS (
      SELECT 1
      FROM dbo.MemberPartnerships existing
      WHERE (existing.Member1Id = p.Member1Id AND existing.Member2Id = p.Member2Id)
         OR (existing.Member1Id = p.Member2Id AND existing.Member2Id = p.Member1Id)
  );

UPDATE dbo.FamilyTrees
SET DefaultRootMemberId = 4016
WHERE TreeId = @TreeId
  AND DefaultRootMemberId IS NULL
  AND EXISTS (SELECT 1 FROM dbo.FamilyMembers WHERE MemberId = 4016 AND TreeId = @TreeId AND IsDeleted = 0);

COMMIT TRANSACTION;
GO
