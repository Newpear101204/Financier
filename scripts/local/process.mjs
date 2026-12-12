import { spawn } from 'node:child_process';
import { setTimeout as pause } from 'node:timers/promises';

export function run(program, args, { cwd, env = process.env, capture = true, timeout = 120_000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(program, args, { cwd, env, windowsHide: true, shell: false, stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit' });
    let output = '';
    if (capture) for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { output = (output + chunk).slice(-120_000); });
    const timer = setTimeout(() => { child.kill(); reject(new Error(`Timed out: ${program.split(/[\\/]/).at(-1)}`)); }, timeout);
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.once('exit', code => { clearTimeout(timer); resolve({ code: code ?? 1, output }); });
  });
}

export async function waitFor(check, { timeout = 90_000, interval = 1000 } = {}) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await check()) return;
    await pause(interval);
  }
  throw new Error('Startup timed out. Check the local service logs.');
}
