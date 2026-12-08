using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Vanshavali.Api.Controllers;

[ApiController]
[Route("api/v1/mobile")]
[AllowAnonymous]
public sealed partial class MobileUpdatesController(IWebHostEnvironment environment) : ControllerBase
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        WriteIndented = false
    };

    [GeneratedRegex("^[A-Za-z0-9._-]{1,64}$")]
    private static partial Regex SafeSegmentRegex();

    private string MobileUpdatesRoot => Path.Combine(
        environment.WebRootPath ?? Path.Combine(environment.ContentRootPath, "wwwroot"),
        "mobile-updates");

    /// <summary>
    /// Expo Updates Protocol v1 manifest &amp; directive endpoint for Android and iOS OTA updates.
    /// Hosted at https://vanshavali.runasp.net/api/v1/mobile/updates.
    /// </summary>
    [HttpGet("updates")]
    public async Task<IActionResult> GetExpoUpdate(CancellationToken cancellationToken)
    {
        var protocolVersion = Request.Headers["expo-protocol-version"].FirstOrDefault();
        if (!string.IsNullOrWhiteSpace(protocolVersion) && protocolVersion != "1")
        {
            return BadRequest(new { error = $"Unsupported expo-protocol-version '{protocolVersion}'." });
        }

        var platform = (Request.Headers["expo-platform"].FirstOrDefault()
                        ?? Request.Query["platform"].FirstOrDefault()
                        ?? string.Empty).Trim().ToLowerInvariant();
        var runtimeVersion = (Request.Headers["expo-runtime-version"].FirstOrDefault()
                              ?? Request.Query["runtimeVersion"].FirstOrDefault()
                              ?? string.Empty).Trim();
        var currentUpdateId = (Request.Headers["expo-current-update-id"].FirstOrDefault() ?? string.Empty).Trim();

        Response.Headers["expo-protocol-version"] = "1";
        Response.Headers["expo-sfv-version"] = "0";
        Response.Headers["Cache-Control"] = "private, max-age=0";

        if ((platform != "android" && platform != "ios") ||
            string.IsNullOrEmpty(runtimeVersion) ||
            !SafeSegmentRegex().IsMatch(runtimeVersion))
        {
            return MultipartDirective(new { type = "noUpdateAvailable" });
        }

        var manifestPath = Path.Combine(MobileUpdatesRoot, "manifests", platform, $"{runtimeVersion}.json");
        if (!System.IO.File.Exists(manifestPath))
        {
            return MultipartDirective(new { type = "noUpdateAvailable" });
        }

        var rawManifest = await System.IO.File.ReadAllTextAsync(manifestPath, cancellationToken);
        using var doc = JsonDocument.Parse(rawManifest);
        var manifestId = doc.RootElement.TryGetProperty("id", out var idProp) ? idProp.GetString() : null;

        if (!string.IsNullOrWhiteSpace(currentUpdateId) &&
            !string.IsNullOrWhiteSpace(manifestId) &&
            string.Equals(currentUpdateId, manifestId, StringComparison.OrdinalIgnoreCase))
        {
            return MultipartDirective(new { type = "noUpdateAvailable" });
        }

        // Never offer an OTA bundle unless its appVersion is strictly newer than the client's installed version.
        var manifestAppVersion = ReadManifestAppVersion(doc.RootElement);
        var clientAppVersion = (Request.Headers["expo-app-version"].FirstOrDefault()
                                ?? Request.Query["currentVersion"].FirstOrDefault()
                                ?? string.Empty).Trim();
        var baselineVersion = !string.IsNullOrWhiteSpace(clientAppVersion) ? clientAppVersion : runtimeVersion;
        if (!string.IsNullOrWhiteSpace(manifestAppVersion) && CompareVersions(manifestAppVersion, baselineVersion) <= 0)
        {
            return MultipartDirective(new { type = "noUpdateAvailable" });
        }

        var rewrittenJson = RewriteRelativeUrls(doc.RootElement);
        return MultipartPart("manifest", rewrittenJson);
    }

    /// <summary>
    /// Cross-platform app version, native binary &amp; OTA release metadata endpoint.
    /// Polled automatically on launch and resume from https://vanshavali.runasp.net/api/v1/mobile/version.
    /// </summary>
    [HttpGet("version")]
    public async Task<IActionResult> GetVersionStatus(
        [FromQuery] string? platform,
        [FromQuery] string? currentVersion,
        [FromQuery] string? runtimeVersion,
        [FromQuery] string? currentUpdateId,
        [FromQuery] int? buildNumber,
        CancellationToken cancellationToken)
    {
        var normalizedPlatform = (platform ?? "android").Trim().ToLowerInvariant();
        if (normalizedPlatform != "android" && normalizedPlatform != "ios")
            normalizedPlatform = "android";

        var serverBaseUrl = $"{Request.Scheme}://{Request.Host}".TrimEnd('/');
        var releasePath = Path.Combine(MobileUpdatesRoot, "release.json");

        MobileReleaseConfig release;
        if (System.IO.File.Exists(releasePath))
        {
            var json = await System.IO.File.ReadAllTextAsync(releasePath, cancellationToken);
            release = JsonSerializer.Deserialize<MobileReleaseConfig>(json, JsonOptions) ?? MobileReleaseConfig.Default;
        }
        else
        {
            release = MobileReleaseConfig.Default;
        }

        var activeRuntime = !string.IsNullOrWhiteSpace(runtimeVersion) && SafeSegmentRegex().IsMatch(runtimeVersion.Trim())
            ? runtimeVersion.Trim()
            : release.RuntimeVersion;

        string? platformOtaId = normalizedPlatform == "ios" ? release.IosUpdateId : release.AndroidUpdateId;
        string? manifestAppVersion = null;
        var manifestFile = Path.Combine(MobileUpdatesRoot, "manifests", normalizedPlatform, $"{activeRuntime}.json");
        if (System.IO.File.Exists(manifestFile))
        {
            try
            {
                using var mDoc = JsonDocument.Parse(await System.IO.File.ReadAllTextAsync(manifestFile, cancellationToken));
                if (mDoc.RootElement.TryGetProperty("id", out var idEl) && !string.IsNullOrWhiteSpace(idEl.GetString()))
                    platformOtaId = idEl.GetString();
                manifestAppVersion = ReadManifestAppVersion(mDoc.RootElement);
            }
            catch
            {
                // Keep release.json fallback ID
            }
        }

        var effectiveOtaVersion = !string.IsNullOrWhiteSpace(manifestAppVersion) ? manifestAppVersion : release.LatestVersion;
        var isOtaStrictlyNewer = string.IsNullOrWhiteSpace(currentVersion) ||
                                 CompareVersions(effectiveOtaVersion, currentVersion) > 0;
        var otaUpdateAvailable = isOtaStrictlyNewer &&
                                 !string.IsNullOrWhiteSpace(platformOtaId) &&
                                 !string.IsNullOrWhiteSpace(currentUpdateId) &&
                                 !string.Equals(platformOtaId, currentUpdateId.Trim(), StringComparison.OrdinalIgnoreCase);

        var hasNewerSemanticVersion = CompareVersions(release.LatestVersion, currentVersion) > 0;
        var isBelowMinSupported = CompareVersions(release.MinSupportedVersion, currentVersion) > 0;
        var hasHigherBuildNumber = buildNumber.HasValue &&
                                   buildNumber.Value > 0 &&
                                   ((normalizedPlatform == "android" && release.AndroidVersionCode > buildNumber.Value) ||
                                    (normalizedPlatform == "ios" && release.IosBuildNumber > buildNumber.Value));

        var nativeUpdateAvailable = hasNewerSemanticVersion || hasHigherBuildNumber;
        var forceUpdate = release.ForceUpdate || isBelowMinSupported;

        return Ok(new
        {
            platform = normalizedPlatform,
            latestVersion = release.LatestVersion,
            minSupportedVersion = release.MinSupportedVersion,
            runtimeVersion = release.RuntimeVersion,
            androidVersionCode = release.AndroidVersionCode,
            iosBuildNumber = release.IosBuildNumber,
            otaUpdateId = platformOtaId,
            otaUpdateAvailable,
            nativeUpdateAvailable,
            updateAvailable = otaUpdateAvailable || nativeUpdateAvailable,
            forceUpdate,
            releaseNotes = release.ReleaseNotes,
            publishedAtUtc = release.PublishedAtUtc,
            otaManifestUrl = $"{serverBaseUrl}/api/v1/mobile/updates",
            androidDownloadUrl = ResolveUrl(serverBaseUrl, release.AndroidDownloadUrl),
            iosInstallUrl = ResolveUrl(serverBaseUrl, release.IosInstallUrl)
        });
    }

    [HttpGet("/mobile-updates/vanshavali-android.apk")]
    public IActionResult DownloadAndroidApkFallback()
    {
        var apkPath = Path.Combine(MobileUpdatesRoot, "vanshavali-android.apk");
        if (System.IO.File.Exists(apkPath))
        {
            return PhysicalFile(apkPath, "application/vnd.android.package-archive", "vanshavali-android.apk");
        }
        return Redirect("/mobile-updates/vanshavali-ios.html?platform=android");
    }

    private ContentResult MultipartDirective(object directive) =>
        MultipartPart("directive", JsonSerializer.Serialize(directive, JsonOptions));

    private ContentResult MultipartPart(string partName, string jsonBody)
    {
        var boundary = $"vanshavali-{Guid.NewGuid():N}";
        var sb = new StringBuilder();
        sb.Append("--").Append(boundary).Append("\r\n");
        sb.Append("Content-Disposition: form-data; name=\"").Append(partName).Append("\"\r\n");
        sb.Append("Content-Type: application/json; charset=utf-8\r\n\r\n");
        sb.Append(jsonBody).Append("\r\n");
        sb.Append("--").Append(boundary).Append("--\r\n");

        return Content(sb.ToString(), $"multipart/mixed; boundary={boundary}", Encoding.UTF8);
    }

    private string RewriteRelativeUrls(JsonElement root)
    {
        var serverBaseUrl = $"{Request.Scheme}://{Request.Host}".TrimEnd('/');
        var dict = JsonSerializer.Deserialize<Dictionary<string, object?>>(root.GetRawText(), JsonOptions) ?? [];

        string? RewriteAssetUrl(string? url) => ResolveUrl(serverBaseUrl, url);

        if (dict.TryGetValue("launchAsset", out var laObj) && laObj is JsonElement laEl && laEl.ValueKind == JsonValueKind.Object)
        {
            var laDict = JsonSerializer.Deserialize<Dictionary<string, object?>>(laEl.GetRawText(), JsonOptions) ?? [];
            if (laDict.TryGetValue("url", out var u) && u is JsonElement uEl && uEl.ValueKind == JsonValueKind.String)
                laDict["url"] = RewriteAssetUrl(uEl.GetString());
            dict["launchAsset"] = laDict;
        }

        if (dict.TryGetValue("assets", out var assetsObj) && assetsObj is JsonElement assetsEl && assetsEl.ValueKind == JsonValueKind.Array)
        {
            var nextAssets = new List<Dictionary<string, object?>>();
            foreach (var item in assetsEl.EnumerateArray())
            {
                if (item.ValueKind != JsonValueKind.Object) continue;
                var itemDict = JsonSerializer.Deserialize<Dictionary<string, object?>>(item.GetRawText(), JsonOptions) ?? [];
                if (itemDict.TryGetValue("url", out var u) && u is JsonElement uEl && uEl.ValueKind == JsonValueKind.String)
                    itemDict["url"] = RewriteAssetUrl(uEl.GetString());
                nextAssets.Add(itemDict);
            }
            dict["assets"] = nextAssets;
        }

        return JsonSerializer.Serialize(dict, JsonOptions);
    }

    private static string? ReadManifestAppVersion(JsonElement root)
    {
        if (root.TryGetProperty("metadata", out var meta) &&
            meta.ValueKind == JsonValueKind.Object &&
            meta.TryGetProperty("appVersion", out var appVer) &&
            appVer.ValueKind == JsonValueKind.String)
        {
            return appVer.GetString();
        }
        if (root.TryGetProperty("extra", out var extra) &&
            extra.ValueKind == JsonValueKind.Object &&
            extra.TryGetProperty("expoClient", out var client) &&
            client.ValueKind == JsonValueKind.Object &&
            client.TryGetProperty("version", out var clientVer) &&
            clientVer.ValueKind == JsonValueKind.String)
        {
            return clientVer.GetString();
        }
        return null;
    }

    private static string ResolveUrl(string serverBaseUrl, string? pathOrUrl)
    {
        if (string.IsNullOrWhiteSpace(pathOrUrl))
            return serverBaseUrl;
        if (pathOrUrl.StartsWith("http://", StringComparison.OrdinalIgnoreCase) ||
            pathOrUrl.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
            return pathOrUrl;
        return $"{serverBaseUrl}{(pathOrUrl.StartsWith('/') ? string.Empty : "/")}{pathOrUrl}";
    }

    private static int CompareVersions(string? left, string? right)
    {
        if (string.IsNullOrWhiteSpace(left) || string.IsNullOrWhiteSpace(right))
            return 0;

        static int[] ParseParts(string v) =>
            v.Split('-')[0].Split('.')
                .Select(s => int.TryParse(s, out var n) ? n : 0)
                .ToArray();

        var a = ParseParts(left);
        var b = ParseParts(right);
        var max = Math.Max(a.Length, b.Length);
        for (var i = 0; i < max; i++)
        {
            var av = i < a.Length ? a[i] : 0;
            var bv = i < b.Length ? b[i] : 0;
            if (av != bv) return av.CompareTo(bv);
        }
        return 0;
    }

    private sealed class MobileReleaseConfig
    {
        public static MobileReleaseConfig Default { get; } = new()
        {
            LatestVersion = "1.1.0",
            MinSupportedVersion = "1.0.0",
            RuntimeVersion = "1.1.0",
            AndroidVersionCode = 2,
            IosBuildNumber = 2,
            ForceUpdate = false,
            ReleaseNotes = "Initial full React Native mobile release with Family Tree Explorer, Milestones, Map, Profile, and Server OTA Auto-Update.",
            PublishedAtUtc = "2026-12-08T00:00:00Z",
            AndroidDownloadUrl = "/mobile-updates/vanshavali-android.apk",
            IosInstallUrl = "/mobile-updates/vanshavali-ios.html"
        };

        public string LatestVersion { get; set; } = "1.1.0";
        public string MinSupportedVersion { get; set; } = "1.0.0";
        public string RuntimeVersion { get; set; } = "1.1.0";
        public int AndroidVersionCode { get; set; } = 2;
        public int IosBuildNumber { get; set; } = 2;
        public string? AndroidUpdateId { get; set; }
        public string? IosUpdateId { get; set; }
        public bool ForceUpdate { get; set; }
        public string ReleaseNotes { get; set; } = string.Empty;
        public string PublishedAtUtc { get; set; } = string.Empty;
        public string? AndroidDownloadUrl { get; set; }
        public string? IosInstallUrl { get; set; }
    }
}
