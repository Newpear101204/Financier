import { existsSync, mkdirSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createConnection } from 'node:net';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { prepareSettings } from './local/settings.mjs';
import { startMailInbox } from './local/mail-inbox.mjs';
import { run, waitFor } from './local/process.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const local = join(root, '.local');
mkdirSync(join(local, 'tmp'), { recursive: true });
const lock = join(local, 'run.lock');
let database;
let inbox;
let api;
let android;
let closing = false;
let ownsLock = false;
const childrenEnv = { ...process.env, TEMP: join(local, 'tmp'), TMP: join(local, 'tmp') };

async function close(code = 0) {
  if (closing) return;
  closing = true;
  if (android && android.exitCode === null) android.kill();
  if (api && api.exitCode === null) {
    const exit = new Promise(resolve => api.once('exit', resolve));
    api.kill();
    await Promise.race([exit, new Promise(resolve => setTimeout(resolve, 3000))]);
  }
  if (inbox) await inbox.close();
  if (database) await database.stop();
  if (ownsLock && existsSync(lock)) unlinkSync(lock);
  process.exitCode = code;
}
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { process.stdout.write('\nStopping Financier local services; database files are preserved...\n'); void close(); });

const occupied = port => new Promise(resolve => {
  const socket = createConnection({ host: '127.0.0.1', port });
  socket.setTimeout(1000);
  socket.once('connect', () => { socket.destroy(); resolve(true); });
  socket.once('error', () => resolve(false));
  socket.once('timeout', () => { socket.destroy(); resolve(false); });
});

try {
  if (existsSync(lock)) {
    const previous = JSON.parse(readFileSync(lock, 'utf8'));
    let running = true;
    try { process.kill(previous.pid, 0); } catch (error) { if (error.code === 'ESRCH') running = false; }
    if (running) throw new Error('A local launcher is already running (or its process cannot be inspected). Use its window; do not start a second copy.');
    unlinkSync(lock);
  }
  writeFileSync(lock, JSON.stringify({ pid: process.pid }), { flag: 'wx' });
  ownsLock = true;
  process.stdout.write('FINANCIER — local development\nPreparing private configuration and services...\n');
  for (const port of [3000, 8025]) if (await occupied(port)) throw new Error(`Local port ${port} is already in use. Existing processes have not been stopped.`);
  if (!existsSync(join(root, 'server', 'node_modules', 'pg'))) {
    process.stdout.write('Installing server dependencies (first run only)...\n');
    const install = await run('cmd.exe', ['/d', '/c', 'npm', 'install'], { cwd: join(root, 'server'), capture: false, timeout: 600_000 });
    if (install.code !== 0) throw new Error('npm install failed. Check the terminal output and Internet connection.');
  }
  const config = prepareSettings(root);
  if (closing) throw new Error('Local startup stopped.');
  if (config.managedDatabase) {
    const { startDatabase } = await import('./local/database.mjs');
    database = await startDatabase(root, config.settings);
    if (closing) { await database.stop(); throw new Error('Local startup stopped.'); }
    process.stdout.write(`PostgreSQL ${database.major} ready on 127.0.0.1:55432; dedicated Financier schema ready.\n`);
  } else process.stdout.write('Using existing DATABASE_URL from .env; it was preserved. Its existing Financier schema must already be available.\n');
  if (config.localMail) {
    inbox = await startMailInbox();
    if (closing) { await inbox.close(); inbox = undefined; throw new Error('Local startup stopped.'); }
    process.stdout.write('OTP development inbox: http://127.0.0.1:8025\n');
  } else process.stdout.write('Using your existing SMTP configuration.\n');
  process.stdout.write('Building API...\n');
  const build = await run(process.execPath, [join(root, 'server', 'node_modules', 'typescript', 'bin', 'tsc'), '-p', 'tsconfig.json'], { cwd: join(root, 'server'), capture: false });
  if (build.code !== 0) throw new Error('API build failed. See compiler errors above.');
  if (closing) throw new Error('Local startup stopped.');
  // The project's explicit config wins over unrelated DATABASE_URL/SMTP variables in the parent shell.
  api = spawn(process.execPath, ['dist/main.js'], { cwd: join(root, 'server'), env: { ...childrenEnv, ...config.env }, windowsHide: true, stdio: 'inherit' });
  api.on('error', () => { process.stderr.write('Could not start the API.\n'); void close(1); });
  api.on('exit', () => { if (!closing) { process.stderr.write('API stopped unexpectedly.\n'); void close(1); } });
  await waitFor(async () => {
    if (closing) throw new Error('Startup stopped.');
    try { const response = await fetch('http://127.0.0.1:3000/ready', { signal: AbortSignal.timeout(3000) }); return response.ok && (await response.json()).status === 'ready'; }
    catch { return false; }
  }, { timeout: 45_000 });
  process.stdout.write('\nAPI + PostgreSQL + email delivery ready.\nRegister in the Android app and read the OTP in the local inbox.\nKeep this window open. Press Ctrl+C to stop local services.\n');
  if (inbox && !process.argv.includes('--no-open')) spawn('cmd.exe', ['/d', '/c', 'start', '', 'http://127.0.0.1:8025'], { windowsHide: true, stdio: 'ignore' }).on('error', () => {});
  if (!process.argv.includes('--server-only')) {
    android = spawn(process.execPath, [join(root, 'scripts', 'android.mjs')], { cwd: root, env: childrenEnv, windowsHide: true, stdio: 'inherit' });
    android.on('error', () => process.stderr.write('Android launcher could not start. API remains available; use RUN-ANDROID.cmd.\n'));
    android.on('exit', code => { if (code && !closing) process.stderr.write('Android setup did not finish. API is still running; inspect the error above and retry RUN-ANDROID.cmd.\n'); });
  }
} catch (error) {
  // Do not print database URLs, passwords or arbitrary exception objects.
  const message = error instanceof Error ? error.message : 'Local startup failed.';
  const safe = /password|postgresql:\/\//i.test(message) ? 'Local database connection failed. Check private configuration and PostgreSQL log.' : message;
  process.stderr.write(`\n${safe}\n`);
  await close(1);
}
