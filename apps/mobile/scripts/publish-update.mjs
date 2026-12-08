#!/usr/bin/env node
/**
 * Exports Android & iOS production bundles with `npx expo export` and publishes
 * Expo Updates Protocol v1 manifests + static assets directly into
 * `src/Vanshavali.Api/wwwroot/mobile-updates/` so https://vanshavali.runasp.net/
 * automatically serves the new version to Android and iOS clients.
 */
import { execSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const mobileRoot = path.resolve(__dirname, '..');
const apiUpdatesRoot = path.resolve(mobileRoot, '..', '..', 'src', 'Vanshavali.Api', 'wwwroot', 'mobile-updates');
const distDir = path.join(mobileRoot, 'dist-update');

const appJson = JSON.parse(fs.readFileSync(path.join(mobileRoot, 'app.json'), 'utf8'));
const expoConfig = appJson.expo || {};
const appVersion = String(expoConfig.version || '1.1.0');
const runtimeVersion =
  typeof expoConfig.runtimeVersion === 'string'
    ? expoConfig.runtimeVersion
    : appVersion;
const androidVersionCode = Number(expoConfig.android?.versionCode || 2);
const iosBuildNumber = Number(expoConfig.ios?.buildNumber || 2);

const releaseNotesArg = process.argv.slice(2).join(' ').trim();

function sha256Base64Url(filePath) {
  const buf = fs.readFileSync(filePath);
  return crypto
    .createHash('sha256')
    .update(buf)
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function md5Hex(filePath) {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash('md5').update(buf).digest('hex');
}

function deterministicUuid(seedText) {
  const bytes = crypto.createHash('sha256').update(seedText).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

function guessContentType(ext) {
  const clean = ext.startsWith('.') ? ext.toLowerCase() : `.${ext.toLowerCase()}`;
  switch (clean) {
    case '.js':
    case '.bundle':
      return 'application/javascript';
    case '.hbc':
      return 'application/octet-stream';
    case '.png':
      return 'image/png';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.webp':
      return 'image/webp';
    case '.gif':
      return 'image/gif';
    case '.ttf':
      return 'font/ttf';
    case '.otf':
      return 'font/otf';
    case '.woff2':
      return 'font/woff2';
    case '.json':
      return 'application/json';
    default:
      return 'application/octet-stream';
  }
}

console.log(`Exporting Expo JS bundles for Android & iOS (version ${appVersion}, runtime ${runtimeVersion})...`);
fs.rmSync(distDir, { recursive: true, force: true });
execSync('npx expo export --platform android --platform ios --output-dir dist-update', {
  cwd: mobileRoot,
  stdio: 'inherit',
  env: { ...process.env, EXPO_NO_TELEMETRY: '1' },
});

const metadataPath = path.join(distDir, 'metadata.json');
if (!fs.existsSync(metadataPath)) {
  throw new Error('Expo export did not produce dist-update/metadata.json');
}
const metadata = JSON.parse(fs.readFileSync(metadataPath, 'utf8'));
const fileMetadata = metadata.fileMetadata || {};

const targetBundlesRoot = path.join(apiUpdatesRoot, 'bundles', runtimeVersion);
fs.rmSync(targetBundlesRoot, { recursive: true, force: true });
fs.mkdirSync(targetBundlesRoot, { recursive: true });

// Copy all exported bundle + asset files preserving relative structure
fs.cpSync(distDir, targetBundlesRoot, { recursive: true });

const createdAt = new Date().toISOString();
const updateIds = {};

for (const platform of ['android', 'ios']) {
  const platMeta = fileMetadata[platform];
  if (!platMeta || !platMeta.bundle) {
    console.warn(`No bundle metadata found for ${platform}; skipping.`);
    continue;
  }

  const bundleRel = String(platMeta.bundle).replace(/\\/g, '/').replace(/^\/+/, '');
  const bundleAbs = path.join(distDir, bundleRel);
  const bundleHash = sha256Base64Url(bundleAbs);
  const bundleKey = md5Hex(bundleAbs);
  const bundleExt = path.extname(bundleRel) || '.bundle';

  const assets = (platMeta.assets || []).map((asset) => {
    const rel = String(asset.path).replace(/\\/g, '/').replace(/^\/+/, '');
    const abs = path.join(distDir, rel);
    const ext = asset.ext ? (asset.ext.startsWith('.') ? asset.ext : `.${asset.ext}`) : path.extname(rel) || '';
    return {
      hash: sha256Base64Url(abs),
      key: md5Hex(abs),
      contentType: guessContentType(ext),
      fileExtension: ext,
      url: `/mobile-updates/bundles/${runtimeVersion}/${rel}`,
    };
  });

  const updateId = deterministicUuid(`${platform}:${runtimeVersion}:${appVersion}:${bundleHash}:${assets.map((a) => a.hash).join(',')}`);
  updateIds[platform] = updateId;

  const manifest = {
    id: updateId,
    createdAt,
    runtimeVersion,
    launchAsset: {
      hash: bundleHash,
      key: bundleKey,
      contentType: guessContentType(bundleExt),
      fileExtension: bundleExt,
      url: `/mobile-updates/bundles/${runtimeVersion}/${bundleRel}`,
    },
    assets,
    metadata: {
      appVersion,
      platform,
    },
    extra: {
      expoClient: {
        name: expoConfig.name || 'Vanshavali',
        slug: expoConfig.slug || 'vanshavali',
        version: appVersion,
      },
    },
  };

  const manifestDir = path.join(apiUpdatesRoot, 'manifests', platform);
  fs.mkdirSync(manifestDir, { recursive: true });
  fs.writeFileSync(path.join(manifestDir, `${runtimeVersion}.json`), JSON.stringify(manifest, null, 2));
  console.log(`Published ${platform} OTA manifest -> updateId=${updateId}`);
}

const existingReleasePath = path.join(apiUpdatesRoot, 'release.json');
const existingRelease = fs.existsSync(existingReleasePath)
  ? JSON.parse(fs.readFileSync(existingReleasePath, 'utf8'))
  : {};

const nextRelease = {
  latestVersion: appVersion,
  minSupportedVersion: existingRelease.minSupportedVersion || '1.0.0',
  runtimeVersion,
  androidVersionCode,
  iosBuildNumber,
  androidUpdateId: updateIds.android || existingRelease.androidUpdateId || null,
  iosUpdateId: updateIds.ios || existingRelease.iosUpdateId || null,
  forceUpdate: Boolean(existingRelease.forceUpdate),
  releaseNotes:
    releaseNotesArg ||
    existingRelease.releaseNotes ||
    `Vanshavali v${appVersion} build published to vanshavali.runasp.net`,
  publishedAtUtc: createdAt,
  androidDownloadUrl: existingRelease.androidDownloadUrl || '/mobile-updates/vanshavali-android.apk',
  iosInstallUrl: existingRelease.iosInstallUrl || '/mobile-updates/vanshavali-ios.html',
};

fs.writeFileSync(existingReleasePath, JSON.stringify(nextRelease, null, 2));
console.log(`Updated ${existingReleasePath}`);
