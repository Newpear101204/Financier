import { readdirSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const serverDirectory = fileURLToPath(new URL('../', import.meta.url));
const testFiles = readdirSync(new URL('../test/', import.meta.url))
  .filter(name => name.endsWith('.test.ts'))
  .sort()
  .map(name => `test/${name}`);

if (testFiles.length === 0) {
  process.stderr.write('No TypeScript test files found in server/test.\n');
  process.exit(1);
}

const runner = spawn(process.execPath, ['--import', 'tsx', '--test', ...process.argv.slice(2), ...testFiles], {
  cwd: serverDirectory,
  stdio: 'inherit',
  shell: false,
});
runner.on('error', () => {
  process.stderr.write('Could not start the test runner. Check Node.js and installed dependencies.\n');
  process.exitCode = 1;
});
runner.on('exit', code => { process.exitCode = code ?? 1; });
