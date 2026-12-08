using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Xunit;

namespace Vanshavali.Tests;

public sealed class MobileUpdatesTests(WebApplicationFactory<Program> factory)
    : IClassFixture<WebApplicationFactory<Program>>
{
    private readonly HttpClient _client = factory.CreateClient(new WebApplicationFactoryClientOptions
    {
        AllowAutoRedirect = false,
        BaseAddress = new Uri("https://localhost")
    });

    [Fact]
    public async Task VersionEndpoint_ReportsAndroidAndIosMetadata_AndDetectsNewerBuild()
    {
        var olderRes = await _client.GetAsync("/api/v1/mobile/version?platform=android&currentVersion=1.0.0&buildNumber=1");
        Assert.Equal(HttpStatusCode.OK, olderRes.StatusCode);

        using var olderDoc = JsonDocument.Parse(await olderRes.Content.ReadAsStringAsync());
        Assert.Equal("android", olderDoc.RootElement.GetProperty("platform").GetString());
        Assert.True(olderDoc.RootElement.GetProperty("nativeUpdateAvailable").GetBoolean());
        Assert.True(olderDoc.RootElement.GetProperty("updateAvailable").GetBoolean());
        Assert.EndsWith("/api/v1/mobile/updates", olderDoc.RootElement.GetProperty("otaManifestUrl").GetString());

        var iosRes = await _client.GetAsync("/api/v1/mobile/version?platform=ios&currentVersion=1.1.0&buildNumber=2&currentUpdateId=embedded-different-id");
        Assert.Equal(HttpStatusCode.OK, iosRes.StatusCode);

        using var iosDoc = JsonDocument.Parse(await iosRes.Content.ReadAsStringAsync());
        Assert.Equal("ios", iosDoc.RootElement.GetProperty("platform").GetString());
        Assert.False(iosDoc.RootElement.GetProperty("nativeUpdateAvailable").GetBoolean());
        Assert.False(iosDoc.RootElement.GetProperty("otaUpdateAvailable").GetBoolean());
        Assert.False(iosDoc.RootElement.GetProperty("updateAvailable").GetBoolean());
        Assert.Contains("/mobile-updates/", iosDoc.RootElement.GetProperty("iosInstallUrl").GetString());

        var upToDateAndroidRes = await _client.GetAsync("/api/v1/mobile/version?platform=android&currentVersion=1.1.0&buildNumber=2&currentUpdateId=embedded-different-id");
        Assert.Equal(HttpStatusCode.OK, upToDateAndroidRes.StatusCode);

        using var upToDateAndroidDoc = JsonDocument.Parse(await upToDateAndroidRes.Content.ReadAsStringAsync());
        Assert.False(upToDateAndroidDoc.RootElement.GetProperty("nativeUpdateAvailable").GetBoolean());
        Assert.False(upToDateAndroidDoc.RootElement.GetProperty("otaUpdateAvailable").GetBoolean());
        Assert.False(upToDateAndroidDoc.RootElement.GetProperty("updateAvailable").GetBoolean());
    }

    [Fact]
    public async Task ExpoUpdatesEndpoint_ReturnsValidExpoProtocolV1MultipartResponse()
    {
        var req = new HttpRequestMessage(HttpMethod.Get, "/api/v1/mobile/updates");
        req.Headers.Add("expo-protocol-version", "1");
        req.Headers.Add("expo-platform", "android");
        req.Headers.Add("expo-runtime-version", "0.0.0-missing");

        var res = await _client.SendAsync(req);
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.Equal("1", res.Headers.GetValues("expo-protocol-version").FirstOrDefault());
        Assert.Equal("0", res.Headers.GetValues("expo-sfv-version").FirstOrDefault());
        Assert.Contains("multipart/mixed", res.Content.Headers.ContentType?.MediaType);

        var body = await res.Content.ReadAsStringAsync();
        Assert.Contains("noUpdateAvailable", body);
    }

    [Fact]
    public async Task ExpoUpdatesEndpoint_RejectsUnsupportedProtocolVersion()
    {
        var req = new HttpRequestMessage(HttpMethod.Get, "/api/v1/mobile/updates");
        req.Headers.Add("expo-protocol-version", "99");

        var res = await _client.SendAsync(req);
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Theory]
    [InlineData("android")]
    [InlineData("ios")]
    public async Task ExpoUpdatesEndpoint_ServesPublishedManifest_AndReturnsNoUpdateWhenUpToDate(string platform)
    {
        // Freshly installed v1.1.0 APK with a different embedded updateId must NOT receive an update for v1.1.0
        var sameVersionReq = new HttpRequestMessage(HttpMethod.Get, "/api/v1/mobile/updates");
        sameVersionReq.Headers.Add("expo-protocol-version", "1");
        sameVersionReq.Headers.Add("expo-platform", platform);
        sameVersionReq.Headers.Add("expo-runtime-version", "1.1.0");
        sameVersionReq.Headers.Add("expo-app-version", "1.1.0");
        sameVersionReq.Headers.Add("expo-current-update-id", "embedded-different-id");

        var sameVersionRes = await _client.SendAsync(sameVersionReq);
        Assert.Equal(HttpStatusCode.OK, sameVersionRes.StatusCode);
        Assert.Contains("noUpdateAvailable", await sameVersionRes.Content.ReadAsStringAsync());

        // Older installed app version (1.0.0) running compatible runtime 1.1.0 receives the 1.1.0 OTA manifest
        var req = new HttpRequestMessage(HttpMethod.Get, "/api/v1/mobile/updates");
        req.Headers.Add("expo-protocol-version", "1");
        req.Headers.Add("expo-platform", platform);
        req.Headers.Add("expo-runtime-version", "1.1.0");
        req.Headers.Add("expo-app-version", "1.0.0");

        var res = await _client.SendAsync(req);
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var body = await res.Content.ReadAsStringAsync();

        var jsonStart = body.IndexOf('{');
        var jsonEnd = body.LastIndexOf('}');
        Assert.True(jsonStart >= 0 && jsonEnd > jsonStart);
        using var doc = JsonDocument.Parse(body[jsonStart..(jsonEnd + 1)]);

        var updateId = doc.RootElement.GetProperty("id").GetString();
        Assert.False(string.IsNullOrWhiteSpace(updateId));

        var launchUrl = doc.RootElement.GetProperty("launchAsset").GetProperty("url").GetString();
        Assert.NotNull(launchUrl);
        Assert.StartsWith("https://localhost/mobile-updates/bundles/1.1.0/", launchUrl);

        // Verify the client can fetch the .hbc bundle directly from static files middleware
        var bundleRes = await _client.GetAsync(new Uri(launchUrl!).PathAndQuery);
        Assert.Equal(HttpStatusCode.OK, bundleRes.StatusCode);

        // Verify requesting again with expo-current-update-id returns noUpdateAvailable
        var upToDateReq = new HttpRequestMessage(HttpMethod.Get, "/api/v1/mobile/updates");
        upToDateReq.Headers.Add("expo-protocol-version", "1");
        upToDateReq.Headers.Add("expo-platform", platform);
        upToDateReq.Headers.Add("expo-runtime-version", "1.1.0");
        upToDateReq.Headers.Add("expo-app-version", "1.0.0");
        upToDateReq.Headers.Add("expo-current-update-id", updateId);

        var upToDateRes = await _client.SendAsync(upToDateReq);
        var upToDateBody = await upToDateRes.Content.ReadAsStringAsync();
        Assert.Contains("noUpdateAvailable", upToDateBody);
    }

    [Fact]
    public async Task AndroidApkRoute_ServesApkBinaryWhenPresentOrRedirectsWhenAbsent()
    {
        var res = await _client.GetAsync("/mobile-updates/vanshavali-android.apk", HttpCompletionOption.ResponseHeadersRead);
        if (res.StatusCode == HttpStatusCode.OK)
        {
            Assert.Equal("application/vnd.android.package-archive", res.Content.Headers.ContentType?.MediaType);
            Assert.True((res.Content.Headers.ContentLength ?? 0) > 1_000_000);
        }
        else
        {
            Assert.Equal(HttpStatusCode.Redirect, res.StatusCode);
            Assert.Contains("/mobile-updates/vanshavali-ios.html", res.Headers.Location?.ToString());
        }
    }
}
