import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';

function fail(message: string): never {
  console.error(`release preflight failed: ${message}`);
  process.exit(1);
}

function readMatch(path: string, pattern: RegExp, label: string): string {
  const text = readFileSync(path, 'utf8');
  const match = pattern.exec(text);
  const value = match?.[1];
  if (value === undefined) {
    fail(`could not read ${label} from ${path}`);
  }
  return value;
}

const tag = process.argv[2];
if (tag === undefined || tag.length === 0) {
  fail('usage: release-preflight.ts <vX.Y.Z> [release-notes.md]');
}
const tagMatch = /^v(\d+)\.(\d+)\.(\d+)$/.exec(tag);
if (tagMatch === null) {
  fail(`tag '${tag}' must look like vX.Y.Z`);
}
const tagVersion = `${tagMatch[1]}.${tagMatch[2]}.${tagMatch[3]}`;
const expectedVersionCode =
  Number(tagMatch[1]) * 1_000_000 + Number(tagMatch[2]) * 1_000 + Number(tagMatch[3]);

const packageVersion = JSON.parse(readFileSync('package.json', 'utf8')) as { version?: unknown };
if (packageVersion.version !== tagVersion) {
  fail(`package.json version '${String(packageVersion.version)}' does not match tag '${tag}'`);
}

const tauriConfig = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8')) as {
  version?: unknown;
  bundle?: { android?: { versionCode?: unknown } };
};
if (tauriConfig.version !== tagVersion) {
  fail(
    `src-tauri/tauri.conf.json version '${String(tauriConfig.version)}' does not match tag '${tag}'`,
  );
}
if (tauriConfig.bundle?.android?.versionCode !== expectedVersionCode) {
  fail(
    `src-tauri/tauri.conf.json versionCode '${String(tauriConfig.bundle?.android?.versionCode)}' should be ${expectedVersionCode}`,
  );
}

const cargoVersion = readMatch(
  'src-tauri/Cargo.toml',
  /^\[package\][\s\S]*?^version\s*=\s*"([^"]+)"/m,
  'Cargo package version',
);
if (cargoVersion !== tagVersion) {
  fail(`src-tauri/Cargo.toml version '${cargoVersion}' does not match tag '${tag}'`);
}

const cargoLockVersion = readMatch(
  'src-tauri/Cargo.lock',
  /\[\[package\]\]\nname = "knotdoku"\nversion = "([^"]+)"/,
  'Cargo.lock knotdoku version',
);
if (cargoLockVersion !== tagVersion) {
  fail(`src-tauri/Cargo.lock knotdoku version '${cargoLockVersion}' does not match tag '${tag}'`);
}

const releaseConfig = JSON.parse(readFileSync('release.json', 'utf8')) as {
  version?: unknown;
  prerelease?: unknown;
};
if (releaseConfig.version !== tagVersion) {
  fail(`release.json version '${String(releaseConfig.version)}' does not match tag '${tag}'`);
}
if (typeof releaseConfig.prerelease !== 'boolean') {
  fail('release.json prerelease must be true or false');
}
const override = process.env['PRERELEASE_OVERRIDE'] ?? 'auto';
let prerelease = releaseConfig.prerelease;
if (override === 'true') {
  prerelease = true;
} else if (override === 'false') {
  prerelease = false;
} else if (override !== 'auto') {
  fail(`PRERELEASE_OVERRIDE must be auto, true, or false; got '${override}'`);
}

const changelog = readFileSync('docs/CHANGELOG.md', 'utf8');
const headingPattern = new RegExp(
  `^## \\[${tagVersion.replace(/\./g, '\\.')}\\](?:\\s+-\\s+.*)?$`,
  'm',
);
const headingMatch = headingPattern.exec(changelog);
if (headingMatch === null || headingMatch.index === undefined) {
  fail(`docs/CHANGELOG.md has no '## [${tagVersion}]' section`);
}
const sectionStart = headingMatch.index + headingMatch[0].length;
const rest = changelog.slice(sectionStart);
const nextHeading = rest.search(/^## \[/m);
const section = (nextHeading === -1 ? rest : rest.slice(0, nextHeading)).trim();
if (section.length === 0) {
  fail(`docs/CHANGELOG.md section for ${tagVersion} is empty`);
}

const notesPath = process.argv[3];
if (notesPath !== undefined && notesPath.length > 0) {
  writeFileSync(notesPath, `${section}\n`);
}

const githubOutput = process.env['GITHUB_OUTPUT'];
if (githubOutput !== undefined && githubOutput.length > 0) {
  appendFileSync(
    githubOutput,
    `tag=${tag}\nversion=${tagVersion}\nprerelease=${String(prerelease)}\n`,
  );
}
console.log(`release preflight ok: ${tag} (${prerelease ? 'pre-release' : 'stable'})`);
