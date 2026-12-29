// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  classifyReleaseAsset,
  detectClientPlatform,
  parseDownloadManifest,
  selectRecommendedAsset,
  sortAssetsForDisplay,
} from '../../src/ui/downloads';
import type { DownloadManifest } from '../../src/ui/downloads';

const manifest: DownloadManifest = {
  version: '1.1.1',
  tag: 'v1.1.1',
  releaseUrl: 'https://github.com/Chargou/knotdoku/releases/tag/v1.1.1',
  prerelease: true,
  assets: [
    {
      platform: 'linux',
      architecture: 'x64',
      format: 'deb',
      label: 'Linux .deb package (amd64)',
      name: 'Knotdoku-1.1.1-linux-amd64.deb',
      url: 'https://example.test/linux.deb',
    },
    {
      platform: 'linux',
      architecture: 'x64',
      format: 'AppImage',
      label: 'Linux AppImage (x86_64)',
      name: 'Knotdoku-1.1.1-linux-x86_64.AppImage',
      url: 'https://example.test/linux.AppImage',
    },
    {
      platform: 'windows',
      architecture: 'x64',
      format: 'msi',
      label: 'Windows installer (.msi)',
      name: 'Knotdoku-1.1.1-windows-x64.msi',
      url: 'https://example.test/windows.msi',
    },
    {
      platform: 'windows',
      architecture: 'x64',
      format: 'exe',
      label: 'Windows installer (.exe)',
      name: 'Knotdoku-1.1.1-windows-x64-setup.exe',
      url: 'https://example.test/windows.exe',
    },
  ],
};

describe('download platform detection', () => {
  it('detects common browser platforms and architectures', () => {
    expect(
      detectClientPlatform({
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
        platform: 'Win32',
      }),
    ).toEqual({ platform: 'windows', architecture: 'x64' });
    expect(
      detectClientPlatform({
        userAgent: 'Mozilla/5.0 (X11; Linux x86_64)',
        platform: 'Linux x86_64',
      }),
    ).toEqual({ platform: 'linux', architecture: 'x64' });
    expect(
      detectClientPlatform({
        userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7)',
        platform: 'Linux armv8l',
      }),
    ).toEqual({ platform: 'android', architecture: 'arm64' });
    expect(
      detectClientPlatform({
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
      }),
    ).toEqual({ platform: 'ios', architecture: 'arm64' });
  });

  it('detects iPadOS desktop-mode user agents via touch points', () => {
    expect(
      detectClientPlatform({
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
        platform: 'MacIntel',
        maxTouchPoints: 5,
      }),
    ).toEqual({ platform: 'ios', architecture: 'arm64' });
    expect(
      detectClientPlatform({
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
        platform: 'MacIntel',
        maxTouchPoints: 0,
      }),
    ).toEqual({ platform: 'macos', architecture: null });
  });
});

describe('download asset selection', () => {
  it('prefers the right format for the detected platform', () => {
    expect(
      selectRecommendedAsset(manifest, { platform: 'linux', architecture: 'x64' })?.format,
    ).toBe('AppImage');
    expect(
      selectRecommendedAsset(manifest, { platform: 'windows', architecture: 'x64' })?.format,
    ).toBe('exe');
    expect(
      selectRecommendedAsset(manifest, { platform: 'ios', architecture: 'arm64' }),
    ).toBeUndefined();
  });

  it('classifies both new and legacy release asset names', () => {
    expect(classifyReleaseAsset('Knotdoku-1.1.1-linux-x86_64.AppImage', 'u')?.format).toBe(
      'AppImage',
    );
    expect(classifyReleaseAsset('Knotdoku_1.1.0_x64-setup.exe', 'u')?.platform).toBe('windows');
    expect(classifyReleaseAsset('app-universal-release.apk', 'u')?.platform).toBe('android');
    expect(classifyReleaseAsset('SHA256SUMS.txt', 'u')).toBeNull();
    expect(sortAssetsForDisplay(manifest.assets)[0]?.platform).toBe('windows');
  });
});

describe('download manifest parsing', () => {
  it('accepts valid manifests and falls back for missing fields', () => {
    const parsed = parseDownloadManifest({
      version: '1.1.1',
      tag: 'v1.1.1',
      releaseUrl: 'https://example.test/release',
      prerelease: true,
      assets: manifest.assets,
    });
    expect(parsed?.version).toBe('1.1.1');
    expect(parsed?.prerelease).toBe(true);
    expect(parsed?.assets).toHaveLength(4);
    expect(parseDownloadManifest(null)).toBeUndefined();
  });
});
