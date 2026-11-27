import { readFileSync } from 'node:fs';
import { LevelParseError, parseLevel } from '../src/core/level';
import { validateLevel } from '../src/core/validation';

function main(): void {
  const file = process.argv.slice(2)[0];
  if (file === undefined) {
    console.error('usage: npm run validate:level -- <level-file.kdoku>');
    process.exitCode = 2;
    return;
  }

  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch (error) {
    console.error(`could not read '${file}': ${String(error)}`);
    process.exitCode = 1;
    return;
  }

  try {
    const level = parseLevel(text);
    const result = validateLevel(level);

    console.log(`file: ${file}`);
    console.log(`id: ${level.puzzle.id ?? '(none)'}`);
    console.log(`size: ${level.puzzle.size}`);
    console.log(`regions: ${level.puzzle.connectivity}`);
    console.log(`pins: ${level.solution === undefined ? 'absent' : 'present'}`);
    console.log(`uniqueness: ${result.uniqueness?.status ?? 'not checked'}`);

    if (result.ok) {
      console.log('OK');
    } else {
      console.error('INVALID');
      for (const issue of result.issues) {
        console.error(`- [${issue.code}] ${issue.message}`);
      }
      process.exitCode = 1;
    }
  } catch (error) {
    if (error instanceof LevelParseError) {
      console.error(`parse error: ${error.message}`);
    } else {
      console.error(`validation error: ${String(error)}`);
    }
    process.exitCode = 1;
  }
}

main();
