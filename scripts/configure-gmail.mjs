import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve, join } from 'node:path';

const require = createRequire(new URL('../server/package.json', import.meta.url));
const nodemailer = require('nodemailer');

export function parseAppPassword(input) {
  const value = input.replace(/\s/g, '');
  if (!/^[a-zA-Z0-9]{16}$/.test(value)) throw new Error('Use the 16-character Google App Password, not the main Gmail password.');
  return value;
}

export function updateSmtpEnvironment(contents, sender, password) {
  if (!/^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@gmail\.com$/i.test(sender)) throw new Error('Sender must be a valid Gmail address.');
  const appPassword = parseAppPassword(password);
  const fields = { SMTP_HOST: 'smtp.gmail.com', SMTP_PORT: '465', SMTP_USER: sender, SMTP_PASSWORD: appPassword, SMTP_FROM: sender };
  let result = contents;
  for (const [key, value] of Object.entries(fields)) {
    const pattern = new RegExp(`^${key}\\s*=.*$`, 'gm');
    const line = `${key}=${JSON.stringify(value)}`;
    result = pattern.test(result) ? result.replace(pattern, () => line) : result.replace(/\s*$/, '\n') + line + '\n';
  }
  return result;
}

async function main() {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const envPath = join(root, 'server', '.env');
  const temporaryPath = join(root, 'server', '.env.gmail-pending');
  let password = '';
  let transport;
  try {
    const metadata = JSON.parse(readFileSync(join(root, '.local', 'gmail-setup.json'), 'utf8'));
    const sender = String(metadata.sender ?? '').trim();
    const before = readFileSync(envPath, 'utf8');
    const fingerprint = value => createHash('sha256').update(value).digest('hex');
    password = parseAppPassword(readFileSync(0, 'utf8'));
    const updated = updateSmtpEnvironment(before, sender, password);
    transport = nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user: sender, pass: password }, connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 20_000 });
    process.stdout.write('Checking Gmail SMTP authentication (no email will be sent)...\n');
    await transport.verify();
    if (fingerprint(readFileSync(envPath, 'utf8')) !== fingerprint(before)) throw new Error('ENV_CHANGED');
    writeFileSync(temporaryPath, updated, { flag: 'wx', mode: 0o600 });
    renameSync(temporaryPath, envPath);
    process.stdout.write('Gmail SMTP configured successfully. Existing database/OTP/Gemini settings were preserved.\nRestart START-LOCAL to use Gmail delivery. No test email was sent.\n');
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
    if (code === 'EAUTH') process.stderr.write('Google rejected SMTP sign-in. Check 2-Step Verification and generate a new App Password.\n');
    else if (error instanceof Error && error.message === 'ENV_CHANGED') process.stderr.write('.env changed while verifying SMTP. Existing configuration was preserved; run setup again.\n');
    else process.stderr.write('Gmail setup did not complete. Check sender metadata, the 16-character App Password, Internet access and file permissions. Existing configuration was not replaced.\n');
    process.exitCode = 1;
  } finally { password = ''; transport?.close(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main();
