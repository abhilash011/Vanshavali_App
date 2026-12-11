using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.SqlClient;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace Vanshavali.Tests;

public sealed class ApiIntegrationTests : IClassFixture<ApiTestFactory>, IAsyncLifetime
{
    private readonly ApiTestFactory _factory;
    private readonly HttpClient _client;
    private readonly List<int> _createdUserIds = [];
    private readonly List<int> _createdTreeIds = [];

    // Minimal valid 1x1 transparent PNG image for photo/attachment upload tests.
    private static readonly byte[] MinimalPngBytes = Convert.FromBase64String(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=");

    public ApiIntegrationTests(ApiTestFactory factory)
    {
        _factory = factory;
        _client = factory.CreateClient(new WebApplicationFactoryClientOptions
        {
            AllowAutoRedirect = false,
            BaseAddress = new Uri("https://localhost")
        });
    }

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync()
    {
        if (_createdTreeIds.Count == 0 && _createdUserIds.Count == 0)
            return;

        using var scope = _factory.Services.CreateScope();
        var config = scope.ServiceProvider.GetRequiredService<IConfiguration>();
        var connStr = config.GetConnectionString("VanshavaliDatabase");
        if (string.IsNullOrWhiteSpace(connStr))
            return;

        await using var cn = new SqlConnection(connStr);
        await cn.OpenAsync();

        foreach (var treeId in _createdTreeIds)
        {
            await ExecAsync(cn, """
                DELETE FROM dbo.TreeCommunityLinks WHERE TreeId = @Id;
                IF OBJECT_ID(N'dbo.MemberMatchInterests', N'U') IS NOT NULL
                    DELETE FROM dbo.MemberMatchInterests WHERE MemberId IN (SELECT MemberId FROM dbo.FamilyMembers WHERE TreeId = @Id);
                IF OBJECT_ID(N'dbo.MemberMatchProfiles', N'U') IS NOT NULL
                    DELETE FROM dbo.MemberMatchProfiles WHERE TreeId = @Id;
                DELETE FROM dbo.UserNotifications WHERE TreeId = @Id;
                DELETE FROM dbo.MemberApprovals WHERE TreeId = @Id;
                DELETE FROM dbo.MemberAttachments WHERE TreeId = @Id;
                DELETE FROM dbo.MemberLocationPlaces WHERE TreeId = @Id;
                DELETE FROM dbo.MemberPhotos WHERE TreeId = @Id;
                DELETE FROM dbo.MemberInvitations WHERE TreeId = @Id;
                DELETE FROM dbo.MemberLocations WHERE MemberId IN (SELECT MemberId FROM dbo.FamilyMembers WHERE TreeId = @Id);
                DELETE FROM dbo.MemberMemorials WHERE MemberId IN (SELECT MemberId FROM dbo.FamilyMembers WHERE TreeId = @Id);
                DELETE FROM dbo.MemberPartnerships
                WHERE Member1Id IN (SELECT MemberId FROM dbo.FamilyMembers WHERE TreeId = @Id)
                   OR Member2Id IN (SELECT MemberId FROM dbo.FamilyMembers WHERE TreeId = @Id);
                UPDATE dbo.Users SET LinkedMemberId = NULL WHERE LinkedMemberId IN (SELECT MemberId FROM dbo.FamilyMembers WHERE TreeId = @Id);
                UPDATE dbo.FamilyTrees SET DefaultRootMemberId = NULL WHERE TreeId = @Id;
                DELETE FROM dbo.FamilyMembers WHERE TreeId = @Id;
                DELETE FROM dbo.FamilyTrees WHERE TreeId = @Id;
                """, treeId);
        }

        foreach (var userId in _createdUserIds)
        {
            await ExecAsync(cn, """
                IF OBJECT_ID(N'dbo.MemberMatchInterests', N'U') IS NOT NULL
                    DELETE FROM dbo.MemberMatchInterests WHERE UserId = @Id;
                IF OBJECT_ID(N'dbo.MemberMatchProfiles', N'U') IS NOT NULL
                    UPDATE dbo.MemberMatchProfiles SET UpdatedByUserId = NULL WHERE UpdatedByUserId = @Id;
                DELETE FROM dbo.UserNotifications WHERE UserId = @Id;
                DELETE FROM dbo.MemberApprovals WHERE ApprovedByUserId = @Id;
                DELETE FROM dbo.UserProfiles WHERE UserId = @Id;
                DELETE FROM dbo.UserSessions WHERE UserId = @Id;
                DELETE FROM dbo.Users WHERE UserId = @Id;
                """, userId);
        }
    }

    private static async Task ExecAsync(SqlConnection cn, string sql, int id)
    {
        await using var cmd = new SqlCommand(sql, cn);
        cmd.Parameters.AddWithValue("@Id", id);
        await cmd.ExecuteNonQueryAsync();
    }

    [Fact]
    public async Task HealthAndPublicLogo_ReturnSuccessAndExpectedMetadata()
    {
        var healthRes = await _client.GetAsync("/api/v1/health");
        Assert.Equal(HttpStatusCode.OK, healthRes.StatusCode);

        var health = await healthRes.Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(health.GetProperty("connected").GetBoolean());
        Assert.True(health.GetProperty("tables").GetInt32() >= 17);
        Assert.True(health.GetProperty("procedures").GetInt32() >= 3);

        var logoRes = await _client.GetAsync("/landing-art/logo-still.png");
        Assert.Equal(HttpStatusCode.OK, logoRes.StatusCode);
        Assert.Equal("image/png", logoRes.Content.Headers.ContentType?.MediaType);

        var dashHtmlRes = await _client.GetAsync("/dashboard");
        Assert.Equal(HttpStatusCode.OK, dashHtmlRes.StatusCode);
        Assert.True(dashHtmlRes.Headers.CacheControl?.NoStore ?? false);
        Assert.True(dashHtmlRes.Headers.CacheControl?.NoCache ?? false);
    }

    [Theory]
    [InlineData("GET", "/api/v1/auth/session")]
    [InlineData("GET", "/api/v1/profile")]
    [InlineData("GET", "/api/v1/notifications")]
    [InlineData("GET", "/api/v1/family-trees")]
    [InlineData("GET", "/api/v1/family-trees/1/members/deleted")]
    [InlineData("GET", "/api/v1/admin/email-settings/gmail")]
    [InlineData("POST", "/api/v1/admin/members")]
    public async Task ProtectedEndpoints_RejectAnonymousRequestsWith401(string method, string path)
    {
        using var req = new HttpRequestMessage(new HttpMethod(method), path);
        if (method == "POST")
            req.Content = JsonContent.Create(new { });

        var res = await _client.SendAsync(req);
        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }

    [Fact]
    public async Task AuthValidation_RejectsWeakInputWrongLoginAndMissingCsrfHeader()
    {
        var badReg = await _client.PostAsJsonAsync("/api/v1/auth/register", new
        {
            username = "x",
            email = "invalid-email",
            fullName = "Bad User",
            password = "short"
        });
        Assert.Equal(HttpStatusCode.BadRequest, badReg.StatusCode);

        var badLogin = await _client.PostAsJsonAsync("/api/v1/auth/login", new
        {
            usernameOrEmail = "nonexistent_user_999999",
            password = "WrongPassword123!"
        });
        Assert.Equal(HttpStatusCode.Unauthorized, badLogin.StatusCode);

        var missingHeader = await _client.PostAsJsonAsync("/api/v1/auth/web/login", new
        {
            usernameOrEmail = "nonexistent_user_999999",
            password = "WrongPassword123!",
            rememberMe = false
        });
        Assert.Equal(HttpStatusCode.Forbidden, missingHeader.StatusCode);
    }

    [Fact]
    public async Task EndToEndWorkflow_TreePartnershipsAttachmentsTrashApprovalsNotificationsAndSelfService()
    {
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var ownerUser = $"testowner_{suffix}";
        var ownerEmail = $"testowner_{suffix}@example.com";
        var ownerPass = "VanshavaliTest!2026A";

        // 1. Register & Sign in Owner
        var regOwner = await _client.PostAsJsonAsync("/api/v1/auth/register", new
        {
            username = ownerUser,
            email = ownerEmail,
            fullName = "Test Owner",
            password = ownerPass
        });
        Assert.Equal(HttpStatusCode.Created, regOwner.StatusCode);
        var regOwnerJson = await regOwner.Content.ReadFromJsonAsync<JsonElement>();
        var ownerId = regOwnerJson.GetProperty("userId").GetInt32();
        _createdUserIds.Add(ownerId);

        var ownerToken = await LoginAndGetBearerAsync(ownerUser, ownerPass);

        // 2. Create Family Tree
        using var createTreeReq = AuthedJson(HttpMethod.Post, "/api/v1/family-trees", ownerToken, new
        {
            treeName = $"Integration Test Tree {suffix}",
            description = "Automated verification tree",
            isPublic = false
        });
        var createTreeRes = await _client.SendAsync(createTreeReq);
        Assert.Equal(HttpStatusCode.Created, createTreeRes.StatusCode);
        var treeJson = await createTreeRes.Content.ReadFromJsonAsync<JsonElement>();
        var treeId = treeJson.GetProperty("data").GetProperty("treeId").GetInt32();
        _createdTreeIds.Add(treeId);

        // 3. Add Father, Mother (with Partnership metadata), and Deceased Child
        var fatherId = await CreateMemberAsync(ownerToken, treeId, new
        {
            name = "Test Father",
            gender = "male",
            status = "Living",
            dob = "1968-04-10",
            city = "Pune"
        });
        var motherId = await CreateMemberAsync(ownerToken, treeId, new
        {
            name = "Test Mother",
            gender = "female",
            status = "Living",
            dob = "1972-08-20",
            pids = new[] { fatherId },
            partnerships = new[]
            {
                new
                {
                    partnerId = fatherId,
                    relationshipType = "Divorced",
                    startDate = "1995-05-12",
                    endDate = "2012-01-15",
                    isCurrent = false
                }
            }
        });
        var childId = await CreateMemberAsync(ownerToken, treeId, new
        {
            name = "Test Child Memorial",
            gender = "male",
            status = "Deceased",
            dob = "1998-02-01",
            dod = "2020-06-15",
            fid = fatherId,
            mid = motherId,
            tribute = "Always remembered"
        });

        // Verify GET /members returns partnerships metadata and GET /memorials returns child
        var membersRes = await _client.SendAsync(Authed(HttpMethod.Get, $"/api/v1/family-trees/{treeId}/members", ownerToken));
        Assert.Equal(HttpStatusCode.OK, membersRes.StatusCode);
        var membersBody = await membersRes.Content.ReadFromJsonAsync<JsonElement>();
        var fatherNode = membersBody.GetProperty("data").EnumerateArray().First(x => x.GetProperty("id").GetString() == fatherId);
        var partnership = fatherNode.GetProperty("partnerships").EnumerateArray().Single();
        Assert.Equal("Divorced", partnership.GetProperty("relationshipType").GetString());
        Assert.Equal("1995-05-12", partnership.GetProperty("startDate").GetString());
        Assert.Equal("2012-01-15", partnership.GetProperty("endDate").GetString());
        Assert.False(partnership.GetProperty("isCurrent").GetBoolean());

        var memRes = await _client.SendAsync(Authed(HttpMethod.Get, $"/api/v1/family-trees/{treeId}/members/memorials", ownerToken));
        Assert.Equal(HttpStatusCode.OK, memRes.StatusCode);
        var memBody = await memRes.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Single(memBody.GetProperty("data").EnumerateArray());

        // 4. Reject bad DOB & bad attachment magic bytes
        var badMemberRes = await _client.SendAsync(AuthedJson(HttpMethod.Post, $"/api/v1/family-trees/{treeId}/members", ownerToken, new
        {
            name = "Invalid Date Person",
            gender = "male",
            status = "Living",
            dob = "1990/01/01"
        }));
        Assert.Equal(HttpStatusCode.BadRequest, badMemberRes.StatusCode);

        using var badFileContent = new MultipartFormDataContent();
        badFileContent.Add(new ByteArrayContent(Encoding.UTF8.GetBytes("not-a-valid-image-or-pdf")), "file", "bad.txt");
        using var badAttachReq = new HttpRequestMessage(HttpMethod.Post, $"/api/v1/family-trees/{treeId}/members/{fatherId}/attachments")
        {
            Content = badFileContent
        };
        badAttachReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", ownerToken);
        var badAttachRes = await _client.SendAsync(badAttachReq);
        Assert.Equal(HttpStatusCode.UnsupportedMediaType, badAttachRes.StatusCode);

        // 5. Upload, List, Download & Delete valid PNG Attachment
        using var goodFileContent = new MultipartFormDataContent();
        goodFileContent.Add(new ByteArrayContent(MinimalPngBytes), "file", "portrait.png");
        goodFileContent.Add(new StringContent("Family Portrait"), "title");
        goodFileContent.Add(new StringContent("Photo"), "category");
        using var uploadReq = new HttpRequestMessage(HttpMethod.Post, $"/api/v1/family-trees/{treeId}/members/{fatherId}/attachments")
        {
            Content = goodFileContent
        };
        uploadReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", ownerToken);
        var uploadRes = await _client.SendAsync(uploadReq);
        Assert.Equal(HttpStatusCode.Created, uploadRes.StatusCode);
        var attachmentJson = await uploadRes.Content.ReadFromJsonAsync<JsonElement>();
        var attachmentId = attachmentJson.GetProperty("attachmentId").GetInt32();

        var listAttachRes = await _client.SendAsync(Authed(HttpMethod.Get, $"/api/v1/family-trees/{treeId}/members/{fatherId}/attachments", ownerToken));
        Assert.Equal(HttpStatusCode.OK, listAttachRes.StatusCode);
        Assert.Single((await listAttachRes.Content.ReadFromJsonAsync<JsonElement>()).EnumerateArray());

        var dlAttachRes = await _client.SendAsync(Authed(HttpMethod.Get, $"/api/v1/family-trees/{treeId}/members/{fatherId}/attachments/{attachmentId}", ownerToken));
        Assert.Equal(HttpStatusCode.OK, dlAttachRes.StatusCode);
        Assert.Equal("image/png", dlAttachRes.Content.Headers.ContentType?.MediaType);

        var delAttachRes = await _client.SendAsync(Authed(HttpMethod.Delete, $"/api/v1/family-trees/{treeId}/members/{fatherId}/attachments/{attachmentId}", ownerToken));
        Assert.Equal(HttpStatusCode.NoContent, delAttachRes.StatusCode);

        // 6. Soft Delete -> List Deleted -> Restore Member
        var softDelRes = await _client.SendAsync(Authed(HttpMethod.Delete, $"/api/v1/family-trees/{treeId}/members/{childId}", ownerToken));
        Assert.Equal(HttpStatusCode.OK, softDelRes.StatusCode);

        var trashRes = await _client.SendAsync(Authed(HttpMethod.Get, $"/api/v1/family-trees/{treeId}/members/deleted", ownerToken));
        Assert.Equal(HttpStatusCode.OK, trashRes.StatusCode);
        var trashData = (await trashRes.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("data").EnumerateArray().ToArray();
        Assert.Single(trashData);
        Assert.Equal(childId, trashData[0].GetProperty("id").GetString());

        var restoreRes = await _client.SendAsync(Authed(HttpMethod.Post, $"/api/v1/family-trees/{treeId}/members/{childId}/restore", ownerToken));
        Assert.Equal(HttpStatusCode.OK, restoreRes.StatusCode);

        var trashAfter = await _client.SendAsync(Authed(HttpMethod.Get, $"/api/v1/family-trees/{treeId}/members/deleted", ownerToken));
        Assert.Empty((await trashAfter.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("data").EnumerateArray());

        // 7. Invite + Post-Signup ReferNo Claim + Approval + RBAC + Notifications
        var inviteRes = await _client.SendAsync(AuthedJson(HttpMethod.Post, $"/api/v1/family-trees/{treeId}/members/{motherId}/invite", ownerToken, new
        {
            profileScope = "Behalf",
            email = $"rel2_{suffix}@example.com"
        }));
        Assert.Equal(HttpStatusCode.OK, inviteRes.StatusCode);
        var referNo = (await inviteRes.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("referNo").GetString()!;

        var viewerUser = $"testviewer_{suffix}";
        var viewerPass = "VanshavaliTest!2026B";
        var regViewer = await _client.PostAsJsonAsync("/api/v1/auth/register", new
        {
            username = viewerUser,
            email = $"rel2_{suffix}@example.com",
            fullName = "Test Relative",
            password = viewerPass
        });
        Assert.Equal(HttpStatusCode.Created, regViewer.StatusCode);
        var viewerId = (await regViewer.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("userId").GetInt32();
        _createdUserIds.Add(viewerId);

        var viewerToken = await LoginAndGetBearerAsync(viewerUser, viewerPass);

        // Claim Invite from Profile
        var claimRes = await _client.SendAsync(AuthedJson(HttpMethod.Post, "/api/v1/profile/claim-invite", viewerToken, new { referNo }));
        Assert.Equal(HttpStatusCode.OK, claimRes.StatusCode);
        var claimedProfile = await claimRes.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(int.Parse(motherId), claimedProfile.GetProperty("linkedMemberId").GetInt32());

        // RBAC: Viewer cannot edit Owner's Father (403), CAN edit own Mother (200), CAN approve Father (200), CANNOT self-approve (400)
        var forbiddenEdit = await _client.SendAsync(AuthedJson(HttpMethod.Put, $"/api/v1/family-trees/{treeId}/members/{fatherId}", viewerToken, new
        {
            name = "Hacked Father",
            gender = "male",
            status = "Living"
        }));
        Assert.Equal(HttpStatusCode.Forbidden, forbiddenEdit.StatusCode);

        var ownEdit = await _client.SendAsync(AuthedJson(HttpMethod.Put, $"/api/v1/family-trees/{treeId}/members/{motherId}", viewerToken, new
        {
            name = "Test Mother Updated",
            gender = "female",
            status = "Living",
            city = "Mumbai"
        }));
        Assert.Equal(HttpStatusCode.OK, ownEdit.StatusCode);

        var approveFather = await _client.SendAsync(AuthedJson(HttpMethod.Post, $"/api/v1/family-trees/{treeId}/members/{fatherId}/approve", viewerToken, new
        {
            validationNote = "Verified by relative"
        }));
        Assert.Equal(HttpStatusCode.OK, approveFather.StatusCode);

        var selfApprove = await _client.SendAsync(AuthedJson(HttpMethod.Post, $"/api/v1/family-trees/{treeId}/members/{motherId}/approve", viewerToken, new
        {
            validationNote = "Self"
        }));
        Assert.Equal(HttpStatusCode.BadRequest, selfApprove.StatusCode);

        // Owner receives notifications for Claimed Invite & Approval -> Read All
        var notifRes = await _client.SendAsync(Authed(HttpMethod.Get, "/api/v1/notifications", ownerToken));
        Assert.Equal(HttpStatusCode.OK, notifRes.StatusCode);
        var notifBody = await notifRes.Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(notifBody.GetProperty("unreadCount").GetInt32() >= 2);

        var markAllRes = await _client.SendAsync(Authed(HttpMethod.Post, "/api/v1/notifications/read-all", ownerToken));
        Assert.Equal(HttpStatusCode.NoContent, markAllRes.StatusCode);

        // 8. Self-service Account Deactivation revokes session
        var badDeactivate = await _client.SendAsync(AuthedJson(HttpMethod.Delete, "/api/v1/profile", viewerToken, new
        {
            currentPassword = "WrongPassword123!"
        }));
        Assert.Equal(HttpStatusCode.BadRequest, badDeactivate.StatusCode);

        var goodDeactivate = await _client.SendAsync(AuthedJson(HttpMethod.Delete, "/api/v1/profile", viewerToken, new
        {
            currentPassword = viewerPass
        }));
        Assert.Equal(HttpStatusCode.OK, goodDeactivate.StatusCode);

        var revokedSession = await _client.SendAsync(Authed(HttpMethod.Get, "/api/v1/auth/session", viewerToken));
        Assert.Equal(HttpStatusCode.Unauthorized, revokedSession.StatusCode);
    }

    [Fact]
    public async Task CommunityGroupLinks_AdminOnlyCanSaveAndValidateWhatsAppAndTelegramLinks()
    {
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var adminUser = $"tadmin_{suffix}";
        var memberUser = $"tuser_{suffix}";
        var pass = "TreeLinksTest#2026!";

        var regAdmin = await _client.PostAsJsonAsync("/api/v1/auth/register", new
        {
            username = adminUser,
            email = $"{adminUser}@example.test",
            fullName = "Links Admin",
            password = pass
        });
        Assert.Equal(HttpStatusCode.Created, regAdmin.StatusCode);
        var adminId = (await regAdmin.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("userId").GetInt32();
        _createdUserIds.Add(adminId);

        var regMember = await _client.PostAsJsonAsync("/api/v1/auth/register", new
        {
            username = memberUser,
            email = $"{memberUser}@example.test",
            fullName = "Links Member",
            password = pass
        });
        Assert.Equal(HttpStatusCode.Created, regMember.StatusCode);
        var memberId = (await regMember.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("userId").GetInt32();
        _createdUserIds.Add(memberId);

        using (var scope = _factory.Services.CreateScope())
        {
            var connStr = scope.ServiceProvider.GetRequiredService<IConfiguration>().GetConnectionString("VanshavaliDatabase")!;
            await using var cn = new SqlConnection(connStr);
            await cn.OpenAsync();
            await using var cmd = new SqlCommand("UPDATE dbo.Users SET Role = N'Admin' WHERE UserId = @Id;", cn);
            cmd.Parameters.AddWithValue("@Id", adminId);
            await cmd.ExecuteNonQueryAsync();
        }

        var adminToken = await LoginAndGetBearerAsync(adminUser, pass);
        var memberToken = await LoginAndGetBearerAsync(memberUser, pass);

        var createRes = await _client.SendAsync(AuthedJson(HttpMethod.Post, "/api/v1/family-trees", adminToken, new
        {
            treeName = $"Group Link Tree {suffix}",
            description = "Community test",
            isPublic = false
        }));
        Assert.Equal(HttpStatusCode.Created, createRes.StatusCode);
        var treeId = (await createRes.Content.ReadFromJsonAsync<JsonElement>())
            .GetProperty("data").GetProperty("treeId").GetInt32();
        _createdTreeIds.Add(treeId);

        // Non-admin receives 403 Forbidden
        var forbiddenRes = await _client.SendAsync(AuthedJson(
            HttpMethod.Put,
            $"/api/v1/family-trees/{treeId}/community-links",
            memberToken,
            new { whatsappGroupUrl = "https://chat.whatsapp.com/TestInvite123", telegramGroupUrl = "https://t.me/testfamily" }));
        Assert.Equal(HttpStatusCode.Forbidden, forbiddenRes.StatusCode);

        // Invalid domain receives 400 BadRequest
        var badRes = await _client.SendAsync(AuthedJson(
            HttpMethod.Put,
            $"/api/v1/family-trees/{treeId}/community-links",
            adminToken,
            new { whatsappGroupUrl = "https://not-whatsapp.example/join", telegramGroupUrl = "" }));
        Assert.Equal(HttpStatusCode.BadRequest, badRes.StatusCode);

        // Admin saves valid WhatsApp & Telegram invite links
        var okRes = await _client.SendAsync(AuthedJson(
            HttpMethod.Put,
            $"/api/v1/family-trees/{treeId}/community-links",
            adminToken,
            new { whatsappGroupUrl = "https://chat.whatsapp.com/FamilyInvite99", telegramGroupUrl = "https://t.me/+VanshavaliGroup" }));
        Assert.Equal(HttpStatusCode.OK, okRes.StatusCode);

        var listRes = await _client.SendAsync(Authed(HttpMethod.Get, "/api/v1/family-trees", adminToken));
        Assert.Equal(HttpStatusCode.OK, listRes.StatusCode);
        var trees = await listRes.Content.ReadFromJsonAsync<JsonElement>();
        var match = trees.EnumerateArray().First(x => x.GetProperty("treeId").GetInt32() == treeId);
        Assert.Equal("https://chat.whatsapp.com/FamilyInvite99", match.GetProperty("whatsappGroupUrl").GetString());
        Assert.Equal("https://t.me/+VanshavaliGroup", match.GetProperty("telegramGroupUrl").GetString());
    }

    [Fact]
    public async Task MatchMaker_FiltersUnmarriedDivorcedWidowed_ManagesIntentSaveAndInterest()
    {
        var unauthRes = await _client.GetAsync("/api/v1/match-maker");
        Assert.Equal(HttpStatusCode.Unauthorized, unauthRes.StatusCode);

        var suffix = Guid.NewGuid().ToString("N")[..8];
        var username = $"mmuser_{suffix}";
        var pass = "StrongPass123!";
        var regRes = await _client.PostAsJsonAsync("/api/v1/auth/register", new
        {
            username,
            email = $"{username}@example.com",
            password = pass,
            fullName = "MatchMaker Organizer"
        });
        Assert.Equal(HttpStatusCode.Created, regRes.StatusCode);
        var userId = (await regRes.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("userId").GetInt32();
        _createdUserIds.Add(userId);

        var token = await LoginAndGetBearerAsync(username, pass);
        var treeRes = await _client.SendAsync(AuthedJson(HttpMethod.Post, "/api/v1/family-trees", token, new
        {
            treeName = $"MatchMaker Lineage {suffix}",
            description = "Eligibility check",
            isPublic = false
        }));
        Assert.Equal(HttpStatusCode.Created, treeRes.StatusCode);
        var treeId = (await treeRes.Content.ReadFromJsonAsync<JsonElement>())
            .GetProperty("data").GetProperty("treeId").GetInt32();
        _createdTreeIds.Add(treeId);

        var unmarriedId = await CreateMemberAsync(token, treeId, new
        {
            name = "Meera Kulkarni",
            gender = "female",
            status = "Living",
            dob = "1996-05-10",
            city = "Pune",
            occupation = "Architect"
        });
        var divorcedExId = await CreateMemberAsync(token, treeId, new
        {
            name = "Vikram Nair",
            gender = "male",
            status = "Living",
            dob = "1991-07-02"
        });
        var divorcedId = await CreateMemberAsync(token, treeId, new
        {
            name = "Kavya Menon",
            gender = "female",
            status = "Living",
            dob = "1992-03-14",
            pids = new[] { divorcedExId },
            partnerships = new[]
            {
                new { partnerId = divorcedExId, relationshipType = "Divorced", isCurrent = false }
            }
        });
        var deceasedSpouseId = await CreateMemberAsync(token, treeId, new
        {
            name = "Late Mohan Verma",
            gender = "male",
            status = "Deceased",
            dob = "1986-01-12",
            dod = "2023-08-19"
        });
        var widowedId = await CreateMemberAsync(token, treeId, new
        {
            name = "Sunita Verma",
            gender = "female",
            status = "Living",
            dob = "1989-11-02",
            pids = new[] { deceasedSpouseId },
            partnerships = new[]
            {
                new { partnerId = deceasedSpouseId, relationshipType = "Married", isCurrent = true }
            }
        });
        var marriedSpouseId = await CreateMemberAsync(token, treeId, new
        {
            name = "Rohan Shah",
            gender = "male",
            status = "Living",
            dob = "1990-01-20"
        });
        var marriedId = await CreateMemberAsync(token, treeId, new
        {
            name = "Neha Shah",
            gender = "female",
            status = "Living",
            dob = "1991-09-08",
            pids = new[] { marriedSpouseId },
            partnerships = new[]
            {
                new { partnerId = marriedSpouseId, relationshipType = "Married", isCurrent = true }
            }
        });
        var minorId = await CreateMemberAsync(token, treeId, new
        {
            name = "Aarav Young",
            gender = "male",
            status = "Living",
            dob = "2018-04-01"
        });

        var feedRes = await _client.SendAsync(Authed(HttpMethod.Get, "/api/v1/match-maker", token));
        Assert.Equal(HttpStatusCode.OK, feedRes.StatusCode);
        var feed = await feedRes.Content.ReadFromJsonAsync<JsonElement>();
        var items = feed.GetProperty("items").EnumerateArray().ToList();

        Assert.Contains(items, x => x.GetProperty("memberId").GetInt32().ToString() == unmarriedId && x.GetProperty("maritalStatus").GetString() == "Unmarried");
        Assert.Contains(items, x => x.GetProperty("memberId").GetInt32().ToString() == divorcedId && x.GetProperty("maritalStatus").GetString() == "Divorced");
        Assert.Contains(items, x => x.GetProperty("memberId").GetInt32().ToString() == widowedId && x.GetProperty("maritalStatus").GetString() == "Widowed");
        Assert.DoesNotContain(items, x => x.GetProperty("memberId").GetInt32().ToString() == deceasedSpouseId);
        Assert.DoesNotContain(items, x => x.GetProperty("memberId").GetInt32().ToString() == marriedId);
        Assert.DoesNotContain(items, x => x.GetProperty("memberId").GetInt32().ToString() == marriedSpouseId);
        Assert.DoesNotContain(items, x => x.GetProperty("memberId").GetInt32().ToString() == minorId);

        // Update marriage intent & details for unmarried member
        var updateRes = await _client.SendAsync(AuthedJson(HttpMethod.Put, $"/api/v1/match-maker/members/{unmarriedId}", token, new
        {
            intentToMarry = true,
            education = "M.Arch",
            languages = "Marathi, English",
            lookingFor = "A kind, family-oriented life partner",
            aboutMe = "Loves heritage travel and classical music."
        }));
        Assert.Equal(HttpStatusCode.OK, updateRes.StatusCode);

        // Save and express interest
        var saveRes = await _client.SendAsync(AuthedJson(HttpMethod.Post, $"/api/v1/match-maker/members/{unmarriedId}/save", token, new { saved = true }));
        Assert.Equal(HttpStatusCode.OK, saveRes.StatusCode);

        var interestRes = await _client.SendAsync(AuthedJson(HttpMethod.Post, $"/api/v1/match-maker/members/{divorcedId}/interest", token, new { interested = true }));
        Assert.Equal(HttpStatusCode.OK, interestRes.StatusCode);

        // Hide widowed member (intentToMarry = false) and verify it moves to hiddenItems
        var hideRes = await _client.SendAsync(AuthedJson(HttpMethod.Put, $"/api/v1/match-maker/members/{widowedId}", token, new
        {
            intentToMarry = false
        }));
        Assert.Equal(HttpStatusCode.OK, hideRes.StatusCode);

        var feedAfterRes = await _client.SendAsync(Authed(HttpMethod.Get, "/api/v1/match-maker", token));
        Assert.Equal(HttpStatusCode.OK, feedAfterRes.StatusCode);
        var feedAfter = await feedAfterRes.Content.ReadFromJsonAsync<JsonElement>();
        var itemsAfter = feedAfter.GetProperty("items").EnumerateArray().ToList();
        var hiddenAfter = feedAfter.GetProperty("hiddenItems").EnumerateArray().ToList();

        var updatedMeera = itemsAfter.Single(x => x.GetProperty("memberId").GetInt32().ToString() == unmarriedId);
        Assert.True(updatedMeera.GetProperty("intentToMarry").GetBoolean());
        Assert.True(updatedMeera.GetProperty("isSaved").GetBoolean());
        Assert.Equal("M.Arch", updatedMeera.GetProperty("education").GetString());

        var interestedKavya = itemsAfter.Single(x => x.GetProperty("memberId").GetInt32().ToString() == divorcedId);
        Assert.True(interestedKavya.GetProperty("isInterested").GetBoolean());

        Assert.DoesNotContain(itemsAfter, x => x.GetProperty("memberId").GetInt32().ToString() == widowedId);
        Assert.Contains(hiddenAfter, x => x.GetProperty("memberId").GetInt32().ToString() == widowedId);
    }

    private async Task<string> LoginAndGetBearerAsync(string username, string password)
    {
        var loginRes = await _client.PostAsJsonAsync("/api/v1/auth/login", new
        {
            usernameOrEmail = username,
            password
        });
        Assert.Equal(HttpStatusCode.OK, loginRes.StatusCode);
        var body = await loginRes.Content.ReadFromJsonAsync<JsonElement>();
        return body.GetProperty("accessToken").GetString()!;
    }

    private async Task<string> CreateMemberAsync(string token, int treeId, object payload)
    {
        var res = await _client.SendAsync(AuthedJson(HttpMethod.Post, $"/api/v1/family-trees/{treeId}/members", token, payload));
        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        var body = await res.Content.ReadFromJsonAsync<JsonElement>();
        return body.GetProperty("data").GetProperty("id").GetString()!;
    }

    private static HttpRequestMessage Authed(HttpMethod method, string path, string token)
    {
        var req = new HttpRequestMessage(method, path);
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return req;
    }

    private static HttpRequestMessage AuthedJson(HttpMethod method, string path, string token, object payload)
    {
        var req = Authed(method, path, token);
        req.Content = JsonContent.Create(payload);
        return req;
    }
}

public sealed class ApiTestFactory : WebApplicationFactory<Program>
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");
    }
}
