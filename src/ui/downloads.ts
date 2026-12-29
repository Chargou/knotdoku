export type DownloadPlatform = 'windows' | 'linux' | 'android' | 'macos';
export type DownloadArchitecture = 'x64' | 'arm64';
export type ClientPlatform = DownloadPlatform | 'ios' | 'unknown';

export interface DownloadAsset {
  readonly platform: DownloadPlatform;
  readonly architecture: DownloadArchitecture;
  readonly format: string;
  readonly label: string;
  readonly name: string;
  readonly url: string;
}

export interface DownloadManifest {
  readonly version: string | null;
  readonly tag: string | null;
  readonly releaseUrl: string;
  readonly prerelease: boolean;
  readonly checksumsUrl?: string;
  readonly assets: readonly DownloadAsset[];
}

export interface DetectedPlatform {
  readonly platform: ClientPlatform;
  readonly architecture: DownloadArchitecture | null;
}

export const DEFAULT_RELEASES_URL = 'https://github.com/Chargou/knotdoku/releases';

export const FALLBACK_DOWNLOAD_MANIFEST: DownloadManifest = {
  version: null,
  tag: null,
  releaseUrl: DEFAULT_RELEASES_URL,
  prerelease: false,
  assets: [],
};

interface NavigatorLike {
  readonly userAgent?: string;
  readonly platform?: string;
  readonly maxTouchPoints?: number;
  readonly userAgentData?: { readonly platform?: string };
}

export function detectClientPlatform(nav: NavigatorLike = navigator): DetectedPlatform {
  const userAgent = nav.userAgent ?? '';
  const platformHint = (nav.userAgentData?.platform ?? nav.platform ?? '').toLowerCase();
  const touchPoints = nav.maxTouchPoints ?? 0;

  // iPadOS reports a desktop Macintosh UA; touch points distinguish it from a Mac.
  if (
    /iphone|ipad|ipod/i.test(userAgent) ||
    (/mac/i.test(platformHint) && /macintosh/i.test(userAgent) && touchPoints > 1)
  ) {
    return { platform: 'ios', architecture: 'arm64' };
  }
  if (/android/i.test(userAgent) || platformHint.includes('android')) {
    return { platform: 'android', architecture: 'arm64' };
  }
  if (/windows|win32|win64/i.test(platformHint) || /windows/i.test(userAgent)) {
    return {
      platform: 'windows',
      architecture: /arm64|aarch64/i.test(userAgent) ? 'arm64' : 'x64',
    };
  }
  if (/mac/i.test(platformHint) || /macintosh|mac os x/i.test(userAgent)) {
    return { platform: 'macos', architecture: null };
  }
  if (/linux|x11/i.test(platformHint) || /linux/i.test(userAgent)) {
    return { platform: 'linux', architecture: /aarch64|arm64/i.test(userAgent) ? 'arm64' : 'x64' };
  }
  return { platform: 'unknown', architecture: null };
}

export function classifyReleaseAsset(name: string, url: string): DownloadAsset | null {
  const lower = name.toLowerCase();
  if (lower.endsWith('.appimage')) {
    return {
      platform: 'linux',
      architecture: /arm64|aarch64/.test(lower) ? 'arm64' : 'x64',
      format: 'AppImage',
      label: `Linux AppImage (${/arm64|aarch64/.test(lower) ? 'arm64' : 'x86_64'})`,
      name,
      url,
    };
  }
  if (lower.endsWith('.deb')) {
    return {
      platform: 'linux',
      architecture: /arm64|aarch64/.test(lower) ? 'arm64' : 'x64',
      format: 'deb',
      label: 'Linux .deb package (amd64)',
      name,
      url,
    };
  }
  if (lower.endsWith('.rpm')) {
    return {
      platform: 'linux',
      architecture: /arm64|aarch64/.test(lower) ? 'arm64' : 'x64',
      format: 'rpm',
      label: 'Linux .rpm package (x86_64)',
      name,
      url,
    };
  }
  if (lower.endsWith('.exe')) {
    return {
      platform: 'windows',
      architecture: /arm64|aarch64/.test(lower) ? 'arm64' : 'x64',
      format: 'exe',
      label: 'Windows installer (.exe)',
      name,
      url,
    };
  }
  if (lower.endsWith('.msi')) {
    return {
      platform: 'windows',
      architecture: /arm64|aarch64/.test(lower) ? 'arm64' : 'x64',
      format: 'msi',
      label: 'Windows installer (.msi)',
      name,
      url,
    };
  }
  if (lower.endsWith('.apk')) {
    return {
      platform: 'android',
      architecture: /x86_64|x64/.test(lower) ? 'x64' : 'arm64',
      format: 'apk',
      label: 'Android APK (arm64)',
      name,
      url,
    };
  }
  if (lower.endsWith('.dmg')) {
    return {
      platform: 'macos',
      architecture: /x64|intel/.test(lower) ? 'x64' : 'arm64',
      format: 'dmg',
      label: `macOS disk image (${/x64|intel/.test(lower) ? 'Intel' : 'Apple silicon'})`,
      name,
      url,
    };
  }
  return null;
}

const FORMAT_PRIORITY: Readonly<Record<DownloadPlatform, readonly string[]>> = {
  linux: ['AppImage', 'deb', 'rpm'],
  windows: ['exe', 'msi'],
  android: ['apk'],
  macos: ['dmg'],
};

const PLATFORM_ORDER: readonly DownloadPlatform[] = ['windows', 'linux', 'android', 'macos'];

export function sortAssetsForDisplay(assets: readonly DownloadAsset[]): DownloadAsset[] {
  return [...assets].sort((left, right) => {
    const platformDelta =
      PLATFORM_ORDER.indexOf(left.platform) - PLATFORM_ORDER.indexOf(right.platform);
    if (platformDelta !== 0) return platformDelta;
    const leftPriority = FORMAT_PRIORITY[left.platform].indexOf(left.format);
    const rightPriority = FORMAT_PRIORITY[right.platform].indexOf(right.format);
    if (leftPriority !== rightPriority) {
      return (
        (leftPriority === -1 ? 99 : leftPriority) - (rightPriority === -1 ? 99 : rightPriority)
      );
    }
    return left.name.localeCompare(right.name);
  });
}

export function selectRecommendedAsset(
  manifest: DownloadManifest,
  detected: DetectedPlatform,
): DownloadAsset | undefined {
  if (detected.platform === 'ios' || detected.platform === 'unknown') {
    return undefined;
  }
  const platformAssets = manifest.assets.filter((asset) => asset.platform === detected.platform);
  if (platformAssets.length === 0) {
    return undefined;
  }
  const archMatches =
    detected.architecture === null
      ? platformAssets
      : platformAssets.filter((asset) => asset.architecture === detected.architecture);
  const candidates = archMatches.length > 0 ? archMatches : platformAssets;
  const priority = FORMAT_PRIORITY[detected.platform];
  return [...candidates].sort((left, right) => {
    const leftPriority = priority.indexOf(left.format);
    const rightPriority = priority.indexOf(right.format);
    return (leftPriority === -1 ? 99 : leftPriority) - (rightPriority === -1 ? 99 : rightPriority);
  })[0];
}

export function platformLabel(platform: ClientPlatform): string {
  switch (platform) {
    case 'windows':
      return 'Windows';
    case 'linux':
      return 'Linux';
    case 'android':
      return 'Android';
    case 'macos':
      return 'macOS';
    case 'ios':
      return 'iPhone/iPad';
    default:
      return 'other platforms';
  }
}

export function parseDownloadManifest(value: unknown): DownloadManifest | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  const releaseUrl =
    typeof record['releaseUrl'] === 'string' ? record['releaseUrl'] : DEFAULT_RELEASES_URL;
  const version = typeof record['version'] === 'string' ? record['version'] : null;
  const tag = typeof record['tag'] === 'string' ? record['tag'] : null;
  const prerelease = record['prerelease'] === true;
  const checksumsUrl =
    typeof record['checksumsUrl'] === 'string' ? record['checksumsUrl'] : undefined;
  const rawAssets = Array.isArray(record['assets']) ? record['assets'] : [];
  const assets: DownloadAsset[] = [];
  for (const raw of rawAssets) {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) continue;
    const asset = raw as Record<string, unknown>;
    if (
      typeof asset['platform'] !== 'string' ||
      typeof asset['architecture'] !== 'string' ||
      typeof asset['format'] !== 'string' ||
      typeof asset['label'] !== 'string' ||
      typeof asset['name'] !== 'string' ||
      typeof asset['url'] !== 'string'
    ) {
      continue;
    }
    if (
      asset['platform'] !== 'windows' &&
      asset['platform'] !== 'linux' &&
      asset['platform'] !== 'android' &&
      asset['platform'] !== 'macos'
    ) {
      continue;
    }
    if (asset['architecture'] !== 'x64' && asset['architecture'] !== 'arm64') {
      continue;
    }
    assets.push({
      platform: asset['platform'],
      architecture: asset['architecture'],
      format: asset['format'],
      label: asset['label'],
      name: asset['name'],
      url: asset['url'],
    });
  }
  return {
    version,
    tag,
    releaseUrl,
    prerelease,
    ...(checksumsUrl === undefined ? {} : { checksumsUrl }),
    assets,
  };
}

export async function loadDownloadManifest(): Promise<DownloadManifest> {
  try {
    const response = await fetch(new URL('downloads.json', document.baseURI), {
      cache: 'no-store',
    });
    if (!response.ok) {
      return FALLBACK_DOWNLOAD_MANIFEST;
    }
    const parsed: unknown = await response.json();
    return parseDownloadManifest(parsed) ?? FALLBACK_DOWNLOAD_MANIFEST;
  } catch {
    return FALLBACK_DOWNLOAD_MANIFEST;
  }
}
