import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { parseEnv } from 'node:util';

export function prepareSettings(root) {
  const local = join(root, '.local');
  mkdirSync(local, { recursive: true });
  const path = join(local, 'settings.json');
  let settings;
  if (existsSync(path)) settings = JSON.parse(readFileSync(path, 'utf8'));
  else {
    settings = { version: 1, adminPassword: randomBytes(32).toString('hex'), databasePassword: randomBytes(32).toString('hex'), otpSecret: randomBytes(32).toString('hex') };
    settings.databaseUrl = `postgresql://financier:${settings.databasePassword}@127.0.0.1:55432/financier`;
    writeFileSync(path, JSON.stringify(settings, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
  }
  for (const key of ['adminPassword', 'databasePassword', 'otpSecret']) if (!/^[a-f0-9]{64}$/.test(settings[key] ?? '')) throw new Error('Local settings are invalid. Preserve .local/settings.json and inspect it; no automatic reset.');
  const expected = `postgresql://financier:${settings.databasePassword}@127.0.0.1:55432/financier`;
  if (settings.databaseUrl !== expected) throw new Error('Managed local database settings do not match. No database changes were made.');
  const envPath = join(root, 'server', '.env');
  if (!existsSync(envPath)) {
    writeFileSync(envPath, [
      '# Generated private local configuration. Keep this file and .local/settings.json together.',
      `DATABASE_URL=${settings.databaseUrl}`, `OTP_SECRET=${settings.otpSecret}`,
      'HOST=127.0.0.1', 'PORT=3000', 'SMTP_HOST=127.0.0.1', 'SMTP_PORT=1025',
      'SMTP_FROM=financier@example.com', 'SMTP_USER=', 'SMTP_PASSWORD=',
      '# Optional: set both values to enable the real Gemini assistant.',
      'GEMINI_API_KEY=', 'GEMINI_MODEL=', '',
    ].join('\n'), { mode: 0o600, flag: 'wx' });
  }
  const env = parseEnv(readFileSync(envPath, 'utf8'));
  const managedDatabase = env.DATABASE_URL === settings.databaseUrl;
  if (env.HOST !== '127.0.0.1' || env.PORT !== '3000') throw new Error('START-LOCAL expects HOST=127.0.0.1 and PORT=3000. Existing .env was preserved.');
  const localMail = ['127.0.0.1', 'localhost'].includes(env.SMTP_HOST) && env.SMTP_PORT === '1025';
  return { settings, env, managedDatabase, localMail };
}
