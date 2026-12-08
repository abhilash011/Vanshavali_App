# Site visitor statistics

The landing page can read `GET /api/v1/site-stats` and submit a randomly generated version-4 UUID to `POST /api/v1/site-stats` as `{"visitorId":"…"}`. Both routes return `totalVisitors` and `currentVersion`. Repeat posts with the same identifier keep the original count. Both routes are public, and the API rate-limits writes.

The browser keeps its random identifier in first-party browser storage. The server records a SHA-256 hash for deduplication, the number of distinct hashes, and the displayed version. It keeps no raw browser IDs, IP addresses, accounts, names, or page history in the JSON. The count represents browsers with persistent storage and can include additional visits when someone clears storage or changes browsers.

## Local configuration

The API creates `App_Data/site-stats.json` under its content root on the first successful visit. The initial version is `1.0.0`. Set `SiteStats__CurrentVersion` to override the value for a release, or update the saved `currentVersion` while the API is stopped. The API derives `totalVisitors` from the stored hashes. Local runtime files under `src/Vanshavali.Api/App_Data` are Git-ignored.

## Hosted storage

Set `SiteStats__FilePath` to a writable, persistent JSON file outside the public document root and outside any directory replaced at deploy time. Keep the adjacent lock file and temporary snapshot on the same filesystem as the JSON file. The API caches the current set of hashes for quick lookup and atomically replaces the snapshot when a new browser is counted. Concurrent writers on the same host share the file lock.

All requests for one visitor total must use the same persistent storage. Separate backend instances with independent disks produce independent visitor totals. Each new counted browser rewrites the JSON snapshot, so high-traffic or distributed installations need a shared data store appropriate to that workload.
