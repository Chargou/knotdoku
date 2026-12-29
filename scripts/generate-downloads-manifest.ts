import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { classifyReleaseAsset, sortAssetsForDisplay } from '../src/ui/downloads';
import type { DownloadAsset, DownloadManifest } from '../src/ui/downloads';

interface GitHubAsset {
  readonly name: string;
  readonly browser_download_url: string;
  readonly state?: string;
}

interface GitHubRelease {
  readonly tag_name: string;
  readonly html_url: string;
  readonly prerelease: boolean;
  readonly draft: boolean;
  readonly published_at?: string | null;
  readonly created_at?: string;
  readonly assets: readonly GitHubAsset[];
}

const outputPath = resolve(process.argv[2] ?? 'public/downloads.json');
const repository = process.env['GITHUB_REPOSITORY'] ?? 'Chargou/knotdoku';
const token = process.env['GH_TOKEN'] ?? process.env['GITHUB_TOKEN'];

function fallbackManifest(): DownloadManifest {
  return {
    version: null,
    tag: null,
    releaseUrl: `https://github.com/${repository}/releases`,
    prerelease: false,
    assets: [],
  };
}

function manifestForRelease(release: GitHubRelease): DownloadManifest {
  const assets: DownloadAsset[] = [];
  let checksumsUrl: string | undefined;
  for (const asset of release.assets) {
    if (asset.state !== undefined && asset.state !== 'uploaded') {
      continue;
    }
    if (/^sha256sums(\.txt)?$/i.test(asset.name)) {
      checksumsUrl = asset.browser_download_url;
      continue;
    }
    const classified = classifyReleaseAsset(asset.name, asset.browser_download_url);
    if (classified !== null) {
      assets.push(classified);
    }
  }
  return {
    version: release.tag_name.replace(/^v/, ''),
    tag: release.tag_name,
    releaseUrl: release.html_url,
    prerelease: release.prerelease,
    ...(checksumsUrl === undefined ? {} : { checksumsUrl }),
    assets: sortAssetsForDisplay(assets),
  };
}

async function fetchReleases(): Promise<GitHubRelease[]> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'knotdoku-pages-manifest',
  };
  if (token !== undefined && token !== '') {
    headers['Authorization'] = `Bearer ${token}`;
  }
  const response = await fetch(`https://api.github.com/repos/${repository}/releases?per_page=30`, {
    headers,
  });
  if (!response.ok) {
    throw new Error(`GitHub API returned ${response.status} ${response.statusText}`);
  }
  const data: unknown = await response.json();
  if (!Array.isArray(data)) {
    throw new Error('GitHub releases response was not an array');
  }
  return data as GitHubRelease[];
}

async function main(): Promise<void> {
  let manifest: DownloadManifest;
  try {
    const releases = (await fetchReleases()).filter((release) => !release.draft);
    releases.sort((left, right) => {
      const leftDate = Date.parse(left.published_at ?? left.created_at ?? '') || 0;
      const rightDate = Date.parse(right.published_at ?? right.created_at ?? '') || 0;
      return rightDate - leftDate;
    });
    const latest = releases[0];
    manifest = latest === undefined ? fallbackManifest() : manifestForRelease(latest);
  } catch (error) {
    console.warn(
      `Could not read GitHub releases (${error instanceof Error ? error.message : String(error)}); using fallback manifest.`,
    );
    manifest = fallbackManifest();
  }
  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(
    manifest.tag === null
      ? `Wrote fallback download manifest to ${outputPath}`
      : `Wrote download manifest for ${manifest.tag} to ${outputPath}`,
  );
}

await main();
