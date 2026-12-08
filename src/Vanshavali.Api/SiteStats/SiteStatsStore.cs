using System.Security.Cryptography;
using System.Text.Json;

namespace Vanshavali.Api.SiteStats;

public sealed record SiteStatsResponse(int TotalVisitors, string CurrentVersion);

public sealed class SiteStatsStore(IWebHostEnvironment environment, IConfiguration configuration)
{
    private const string DefaultVersion = "1.0.0";
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    private readonly SemaphoreSlim gate = new(1, 1);
    private readonly string path = Path.GetFullPath(
        configuration["SiteStats:FilePath"] ?? Path.Combine("App_Data", "site-stats.json"),
        environment.ContentRootPath);
    private readonly string? configuredVersion = NormalizeVersion(configuration["SiteStats:CurrentVersion"]);
    private Snapshot? cached;
    private FileStamp? cachedStamp;

    public async Task<SiteStatsResponse> ReadAsync(CancellationToken cancellationToken)
    {
        await gate.WaitAsync(cancellationToken);
        try
        {
            var snapshot = await LoadAsync(cancellationToken);
            return new(snapshot.VisitorHashes.Count, CurrentVersion(snapshot));
        }
        finally
        {
            gate.Release();
        }
    }

    public async Task<SiteStatsResponse> RecordVisitAsync(Guid visitorId, CancellationToken cancellationToken)
    {
        var visitorHash = Convert.ToHexString(SHA256.HashData(visitorId.ToByteArray()));
        await gate.WaitAsync(cancellationToken);
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            // An adjacent lock coordinates writers during an overlapping process restart.
            await using var writeLock = await OpenWriteLockAsync(cancellationToken);
            var snapshot = await LoadAsync(cancellationToken);
            var version = CurrentVersion(snapshot);
            if (snapshot.VisitorHashes.Add(visitorHash))
            {
                try
                {
                    await SaveAsync(snapshot with { CurrentVersion = version }, cancellationToken);
                }
                catch
                {
                    snapshot.VisitorHashes.Remove(visitorHash);
                    throw;
                }
            }
            return new(snapshot.VisitorHashes.Count, version);
        }
        finally
        {
            gate.Release();
        }
    }

    private string CurrentVersion(Snapshot snapshot) => configuredVersion ?? snapshot.CurrentVersion;

    private async Task<Snapshot> LoadAsync(CancellationToken cancellationToken)
    {
        var stamp = GetFileStamp(path);
        if (cached is not null && cachedStamp == stamp)
            return cached;

        if (stamp is null)
        {
            if (cachedStamp is not null)
                throw new IOException("The existing site statistics file is missing.");
            return cached = new Snapshot(configuredVersion ?? DefaultVersion, []);
        }

        await using var stream = new FileStream(path, FileMode.Open, FileAccess.Read,
            FileShare.Read | FileShare.Delete, bufferSize: 4096, useAsync: true);
        var data = await JsonSerializer.DeserializeAsync<Snapshot>(stream, JsonOptions, cancellationToken);
        var version = NormalizeVersion(data?.CurrentVersion);
        if (version is null || data?.VisitorHashes is null ||
            data.VisitorHashes.Any(hash => hash is null || hash.Length != 64 || !hash.All(Uri.IsHexDigit)))
            throw new JsonException("The site statistics file is invalid.");

        cached = new Snapshot(version, new HashSet<string>(data.VisitorHashes, StringComparer.OrdinalIgnoreCase));
        cachedStamp = stamp;
        return cached;
    }

    private async Task SaveAsync(Snapshot snapshot, CancellationToken cancellationToken)
    {
        var temp = $"{path}.{Guid.NewGuid():N}.tmp";
        try
        {
            await using (var stream = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None,
                bufferSize: 4096, useAsync: true))
            {
                await JsonSerializer.SerializeAsync(stream, snapshot, JsonOptions, cancellationToken);
                await stream.FlushAsync(cancellationToken);
                stream.Flush(flushToDisk: true);
            }

            var stamp = GetFileStamp(temp) ?? throw new IOException("The new site statistics file is missing.");
            cancellationToken.ThrowIfCancellationRequested();
            File.Move(temp, path, overwrite: true);
            cached = snapshot;
            cachedStamp = stamp;
        }
        finally
        {
            if (File.Exists(temp))
                File.Delete(temp);
        }
    }

    private async Task<FileStream> OpenWriteLockAsync(CancellationToken cancellationToken)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeout.CancelAfter(TimeSpan.FromSeconds(2));
        try
        {
            while (true)
            {
                timeout.Token.ThrowIfCancellationRequested();
                try
                {
                    return new FileStream(path + ".lock", FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None);
                }
                catch (IOException)
                {
                    await Task.Delay(35, timeout.Token);
                }
            }
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            throw new IOException("Timed out waiting to update the site statistics file.");
        }
    }

    private static FileStamp? GetFileStamp(string file)
    {
        var info = new FileInfo(file);
        return info.Exists ? new(info.LastWriteTimeUtc, info.Length) : null;
    }

    private static string? NormalizeVersion(string? version)
    {
        var value = version?.Trim();
        if (string.IsNullOrEmpty(value))
            return null;
        if (value[0] is 'v' or 'V')
            value = value[1..];
        return string.IsNullOrWhiteSpace(value) ? null : value;
    }

    private sealed record Snapshot(string CurrentVersion, HashSet<string> VisitorHashes)
    {
        public int TotalVisitors => VisitorHashes.Count;
    }

    private readonly record struct FileStamp(DateTime LastWriteTimeUtc, long Length);
}
