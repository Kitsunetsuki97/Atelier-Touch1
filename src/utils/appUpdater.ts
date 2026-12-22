import { isCapacitorNative } from './nativeAndroid';

export interface CurrentBuildInfo {
  repo: string;
  commitSha: string;
  shortSha: string;
  buildNumber: number;
  versionName: string;
  builtAt: string;
  isConfiguredBuild: boolean;
}

export interface AppUpdateInfo {
  repo: string;
  commitSha: string;
  shortSha: string;
  buildNumber: number;
  versionName: string;
  builtAt: string;
  releaseNotes: string;
  apkUrl: string;
  releaseUrl: string;
  assetSizeBytes: number | null;
  updateKey: string;
}

export type UpdateCheckStatus =
  | 'idle'
  | 'checking'
  | 'update-available'
  | 'up-to-date'
  | 'unconfigured'
  | 'skipped'
  | 'error';

export interface UpdateCheckResult {
  status: UpdateCheckStatus;
  update: AppUpdateInfo | null;
  current: CurrentBuildInfo;
  message: string;
  checkedAt: number | null;
}

const STORAGE_REPO_KEY = 'atelier_github_repo_v1';
const STORAGE_DISMISSED_KEY = 'atelier_dismissed_update_key_v1';
const STORAGE_LAST_CHECK_KEY = 'atelier_update_last_check_v1';
const AUTO_CHECK_COOLDOWN_MS = 5 * 60 * 1000;

interface GitHubReleaseAsset {
  name?: string;
  browser_download_url?: string;
  size?: number;
  updated_at?: string;
}

interface GitHubReleasePayload {
  tag_name?: string;
  name?: string;
  body?: string;
  published_at?: string;
  html_url?: string;
  assets?: GitHubReleaseAsset[];
}

function readStorage(key: string): string {
  try {
    return window.localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

function writeStorage(key: string, value: string): void {
  try {
    if (value) {
      window.localStorage.setItem(key, value);
    } else {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage quota or privacy errors
  }
}

export function isNativeCapacitorApp(): boolean {
  return isCapacitorNative();
}

export function normalizeGithubRepo(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  // Accept full GitHub URLs like https://github.com/owner/repo(.git)
  const urlMatch = trimmed.match(/github\.com\/([^/\s]+)\/([^/\s#?]+)/i);
  if (urlMatch) {
    const owner = urlMatch[1];
    const repo = urlMatch[2].replace(/\.git$/i, '');
    return `${owner}/${repo}`;
  }

  // Accept plain owner/repo
  const slugMatch = trimmed.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (slugMatch) {
    return `${slugMatch[1]}/${slugMatch[2].replace(/\.git$/i, '')}`;
  }

  return '';
}

export function getBakedGithubRepo(): string {
  const env = import.meta.env as Record<string, string | undefined>;
  return normalizeGithubRepo(env.VITE_GITHUB_REPO ?? '');
}

export function getConfiguredGithubRepo(): string {
  const baked = getBakedGithubRepo();
  if (baked) return baked;
  return normalizeGithubRepo(readStorage(STORAGE_REPO_KEY));
}

export function saveConfiguredGithubRepo(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    writeStorage(STORAGE_REPO_KEY, '');
    return '';
  }
  const normalized = normalizeGithubRepo(trimmed);
  if (!normalized) {
    return '';
  }
  writeStorage(STORAGE_REPO_KEY, normalized);
  // Reset cooldown so the next check runs right away
  writeStorage(STORAGE_LAST_CHECK_KEY, '');
  return normalized;
}

export function getCurrentBuildInfo(): CurrentBuildInfo {
  const env = import.meta.env as Record<string, string | undefined>;
  const commitSha = (env.VITE_APP_COMMIT_SHA ?? '').trim();
  const buildRaw = Number(env.VITE_APP_BUILD_NUMBER ?? '');
  const buildNumber = Number.isFinite(buildRaw) && buildRaw > 0 ? Math.floor(buildRaw) : 0;
  const versionName = (env.VITE_APP_VERSION_NAME ?? '').trim() || (buildNumber > 0 ? `1.0.${buildNumber}` : 'Local');
  const builtAt = (env.VITE_APP_BUILT_AT ?? '').trim();
  const repo = getConfiguredGithubRepo();

  return {
    repo,
    commitSha,
    shortSha: commitSha ? commitSha.slice(0, 7) : '',
    buildNumber,
    versionName,
    builtAt,
    isConfiguredBuild: Boolean(commitSha || buildNumber > 0),
  };
}

export function getDismissedUpdateKey(): string {
  return readStorage(STORAGE_DISMISSED_KEY);
}

export function dismissUpdateKey(updateKey: string): void {
  writeStorage(STORAGE_DISMISSED_KEY, updateKey);
}

export function formatBuildSize(bytes: number | null): string {
  if (!bytes || bytes <= 0) return '';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

function parseReleaseMetadata(data: GitHubReleasePayload, repo: string): AppUpdateInfo | null {
  if (!data || typeof data !== 'object') return null;

  const body = typeof data.body === 'string' ? data.body : '';
  const assets = Array.isArray(data.assets) ? data.assets : [];

  // Extract structured fields emitted by .github/workflows/android-build.yml
  const commitMatch =
    body.match(/\*\*Commit:\*\*\s*`([0-9a-f]{7,40})`/i) ??
    body.match(/commit\s+`([0-9a-f]{7,40})`/i);
  const buildMatch = body.match(/\*\*Build:\*\*\s*`?#?(\d+)`?/i);
  const versionMatch =
    body.match(/\*\*Version:\*\*\s*`([^`]+)`/i) ??
    (typeof data.name === 'string' ? data.name.match(/v(\d+\.\d+\.\d+)/i) : null);
  const builtMatch = body.match(/\*\*Built:\*\*\s*`([^`]+)`/i);

  const commitSha = commitMatch ? commitMatch[1].trim() : '';
  const shortSha = commitSha ? commitSha.slice(0, 7) : '';
  const buildNumber = buildMatch ? Number(buildMatch[1]) : 0;
  const versionName =
    (versionMatch ? versionMatch[1].trim() : '') ||
    (buildNumber > 0 ? `1.0.${buildNumber}` : data.tag_name || 'latest');
  const builtAt =
    (builtMatch ? builtMatch[1].trim() : '') ||
    (typeof data.published_at === 'string' ? data.published_at : '');

  const apkAssets = assets.filter(
    (asset) => typeof asset.name === 'string' && asset.name.toLowerCase().endsWith('.apk')
  );
  const expectedApkName = `atelier-touch-version-${versionName}.apk`.toLowerCase();
  const apkAsset =
    apkAssets.find((asset) => (asset.name ?? '').toLowerCase() === expectedApkName) ??
    [...apkAssets].sort(
      (a, b) => Date.parse(b.updated_at ?? '') - Date.parse(a.updated_at ?? '')
    )[0];

  // Extract human-friendly release notes (first meaningful line before metadata bullets)
  const noteLines = body
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(
      (line) =>
        line.length > 0 &&
        !line.startsWith('- **') &&
        !line.toLowerCase().startsWith('download `app-debug.apk`') &&
        !line.toLowerCase().startsWith('download `atelier-touch') &&
        !line.toLowerCase().startsWith('automatic build from commit')
    );

  const releaseNotes = noteLines[0] || 'A newer build is ready to install.';
  const releaseUrl =
    typeof data.html_url === 'string' && data.html_url
      ? data.html_url
      : `https://github.com/${repo}/releases/tag/latest`;
  const apkUrl =
    apkAsset?.browser_download_url ||
    `https://github.com/${repo}/releases/download/latest/atelier-touch-version-${versionName}.apk`;

  const updateKey = commitSha || `${versionName}-${buildNumber || builtAt || 'latest'}`;

  return {
    repo,
    commitSha,
    shortSha,
    buildNumber,
    versionName,
    builtAt,
    releaseNotes,
    apkUrl,
    releaseUrl,
    assetSizeBytes: typeof apkAsset?.size === 'number' ? apkAsset.size : null,
    updateKey,
  };
}

function parseVersionJsonPayload(data: unknown, repo: string): AppUpdateInfo | null {
  if (!data || typeof data !== 'object') return null;
  const rec = data as Record<string, unknown>;
  const versionName = typeof rec.versionName === 'string' ? rec.versionName.trim() : '';
  const buildRaw = Number(rec.buildNumber);
  const buildNumber = Number.isFinite(buildRaw) && buildRaw > 0 ? Math.floor(buildRaw) : 0;
  const commitSha = typeof rec.commitSha === 'string' ? rec.commitSha.trim() : '';
  if (!versionName && !buildNumber && !commitSha) return null;

  const shortSha =
    typeof rec.shortSha === 'string' && rec.shortSha.trim()
      ? rec.shortSha.trim().slice(0, 7)
      : commitSha
      ? commitSha.slice(0, 7)
      : '';
  const resolvedVersion = versionName || (buildNumber > 0 ? `1.0.${buildNumber}` : 'latest');
  const builtAt = typeof rec.builtAt === 'string' ? rec.builtAt.trim() : '';
  const releaseNotes =
    typeof rec.releaseNotes === 'string' && rec.releaseNotes.trim()
      ? rec.releaseNotes.trim()
      : 'A newer build is ready to install.';
  const defaultApkUrl = `https://github.com/${repo}/releases/download/latest/atelier-touch-version-${resolvedVersion}.apk`;
  const apkUrl =
    typeof rec.apkUrl === 'string' && rec.apkUrl.startsWith('https://github.com/')
      ? rec.apkUrl
      : defaultApkUrl;
  const releaseUrl =
    typeof rec.releaseUrl === 'string' && rec.releaseUrl.startsWith('https://github.com/')
      ? rec.releaseUrl
      : `https://github.com/${repo}/releases/tag/latest`;
  const assetSizeBytes =
    typeof rec.assetSizeBytes === 'number' && rec.assetSizeBytes > 0 ? rec.assetSizeBytes : null;
  const updateKey = commitSha || `${resolvedVersion}-${buildNumber || builtAt || 'latest'}`;

  return {
    repo,
    commitSha,
    shortSha,
    buildNumber,
    versionName: resolvedVersion,
    builtAt,
    releaseNotes,
    apkUrl,
    releaseUrl,
    assetSizeBytes,
    updateKey,
  };
}

async function fetchVersionJsonFromUrl(url: string, repo: string): Promise<AppUpdateInfo | null> {
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const json = (await res.json()) as unknown;
    return parseVersionJsonPayload(json, repo);
  } catch {
    return null;
  }
}

function isBuildNewer(latest: AppUpdateInfo, current: CurrentBuildInfo): boolean {
  if (
    latest.commitSha &&
    current.commitSha &&
    latest.commitSha.toLowerCase() === current.commitSha.toLowerCase()
  ) {
    return false;
  }

  if (current.buildNumber > 0 && latest.buildNumber > 0) {
    if (latest.buildNumber !== current.buildNumber) {
      return latest.buildNumber > current.buildNumber;
    }
    return Boolean(
      latest.commitSha &&
        current.commitSha &&
        latest.commitSha.toLowerCase() !== current.commitSha.toLowerCase()
    );
  }

  if (current.commitSha && latest.commitSha) {
    return latest.commitSha.toLowerCase() !== current.commitSha.toLowerCase();
  }

  if (current.builtAt && latest.builtAt) {
    const latestMs = Date.parse(latest.builtAt);
    const currentMs = Date.parse(current.builtAt);
    if (Number.isFinite(latestMs) && Number.isFinite(currentMs)) {
      return latestMs > currentMs + 5_000;
    }
  }

  return false;
}

export async function checkForAppUpdate(options?: {
  force?: boolean;
  repoOverride?: string;
}): Promise<UpdateCheckResult> {
  const force = Boolean(options?.force);
  const current = getCurrentBuildInfo();
  const repo = normalizeGithubRepo(options?.repoOverride ?? '') || current.repo;

  if (!repo) {
    return {
      status: 'unconfigured',
      update: null,
      current,
      message: 'Connect your GitHub repo to check for updates.',
      checkedAt: null,
    };
  }

  if (!force) {
    const lastCheck = Number(readStorage(STORAGE_LAST_CHECK_KEY) || '0');
    if (Number.isFinite(lastCheck) && Date.now() - lastCheck < AUTO_CHECK_COOLDOWN_MS) {
      return {
        status: 'skipped',
        update: null,
        current,
        message: 'Checked recently.',
        checkedAt: lastCheck,
      };
    }
  }

  try {
    const directVersionInfo = await fetchVersionJsonFromUrl(
      `https://github.com/${repo}/releases/download/latest/version.json`,
      repo
    );
    if (directVersionInfo) {
      const now = Date.now();
      writeStorage(STORAGE_LAST_CHECK_KEY, String(now));
      const newer = current.isConfiguredBuild
        ? isBuildNewer(directVersionInfo, current)
        : force;
      return {
        status: newer ? 'update-available' : 'up-to-date',
        update: newer ? directVersionInfo : null,
        current,
        message: newer
          ? current.isConfiguredBuild
            ? `New build v${directVersionInfo.versionName} is ready.`
            : `Latest GitHub build v${directVersionInfo.versionName} is ready.`
          : current.isConfiguredBuild
          ? `Up to date · v${current.versionName}${current.shortSha ? ` (${current.shortSha})` : ''}`
          : 'Running local build.',
        checkedAt: now,
      };
    }

    let response = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-store',
    });

    if (response.status === 404) {
      const listRes = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=1`, {
        headers: { Accept: 'application/vnd.github+json' },
        cache: 'no-store',
      });
      if (listRes.ok) {
        const list = (await listRes.json()) as GitHubReleasePayload[];
        if (Array.isArray(list) && list.length > 0) {
          const fallbackRelease = list[0];
          const versionAsset = (fallbackRelease.assets ?? []).find(
            (a) => (a.name ?? '').toLowerCase() === 'version.json' && a.browser_download_url
          );
          const parsedFallback =
            (versionAsset?.browser_download_url
              ? await fetchVersionJsonFromUrl(versionAsset.browser_download_url, repo)
              : null) ?? parseReleaseMetadata(fallbackRelease, repo);
          const now = Date.now();
          writeStorage(STORAGE_LAST_CHECK_KEY, String(now));
          if (!parsedFallback) {
            return {
              status: 'up-to-date',
              update: null,
              current,
              message: 'No release build found yet.',
              checkedAt: now,
            };
          }
          const newer = current.isConfiguredBuild
            ? isBuildNewer(parsedFallback, current)
            : force;
          return {
            status: newer ? 'update-available' : 'up-to-date',
            update: newer ? parsedFallback : null,
            current,
            message: newer
              ? `New build v${parsedFallback.versionName} is ready.`
              : `You're on the latest build (${current.versionName}).`,
            checkedAt: now,
          };
        }
      }
      return {
        status: 'error',
        update: null,
        current,
        message: 'No public GitHub release found yet for this repo.',
        checkedAt: Date.now(),
      };
    }

    if (response.status === 403) {
      return {
        status: 'error',
        update: null,
        current,
        message: 'GitHub rate limit reached. Try again shortly.',
        checkedAt: Date.now(),
      };
    }

    if (!response.ok) {
      return {
        status: 'error',
        update: null,
        current,
        message: `Update check failed (HTTP ${response.status}).`,
        checkedAt: Date.now(),
      };
    }

    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) {
      return {
        status: 'error',
        update: null,
        current,
        message: 'Received unexpected response from GitHub.',
        checkedAt: Date.now(),
      };
    }

    const releaseJson = (await response.json()) as GitHubReleasePayload;
    const versionAsset = (releaseJson.assets ?? []).find(
      (a) => (a.name ?? '').toLowerCase() === 'version.json' && a.browser_download_url
    );
    const latest =
      (versionAsset?.browser_download_url
        ? await fetchVersionJsonFromUrl(versionAsset.browser_download_url, repo)
        : null) ?? parseReleaseMetadata(releaseJson, repo);
    const now = Date.now();
    writeStorage(STORAGE_LAST_CHECK_KEY, String(now));

    if (!latest) {
      return {
        status: 'up-to-date',
        update: null,
        current,
        message: 'No release build published yet.',
        checkedAt: now,
      };
    }

    // For GitHub-built APKs/web bundles, compare exact build/commit metadata.
    // For unversioned local builds, only surface the APK when the user clicks Check Now.
    const hasNewerBuild = current.isConfiguredBuild
      ? isBuildNewer(latest, current)
      : force;

    if (hasNewerBuild) {
      return {
        status: 'update-available',
        update: latest,
        current,
        message: current.isConfiguredBuild
          ? `New build v${latest.versionName} is ready.`
          : `Latest GitHub build v${latest.versionName} is ready.`,
        checkedAt: now,
      };
    }

    return {
      status: 'up-to-date',
      update: null,
      current,
      message: current.isConfiguredBuild
        ? `Up to date · v${current.versionName}${current.shortSha ? ` (${current.shortSha})` : ''}`
        : 'Running local build.',
      checkedAt: now,
    };
  } catch {
    return {
      status: 'error',
      update: null,
      current,
      message: 'Could not reach GitHub right now. Check your connection.',
      checkedAt: Date.now(),
    };
  }
}
