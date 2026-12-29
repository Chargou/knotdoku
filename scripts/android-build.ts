import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const unsigned = args.includes('--unsigned');
const passthrough = args.filter((arg) => arg !== '--unsigned');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const keystore = resolve(root, 'src-tauri/gen/android/keystore.properties');

if (!unsigned && !existsSync(keystore)) {
  console.error('Missing src-tauri/gen/android/keystore.properties (Android release signing).');
  console.error(
    'Create it as described in README.md, or run npm run android:build:unsigned for an unsigned release build (e.g. for F-Droid).',
  );
  process.exit(1);
}

const result = spawnSync('npx', ['tauri', 'android', 'build', '--apk', ...passthrough], {
  cwd: root,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
process.exit(result.status ?? 1);
