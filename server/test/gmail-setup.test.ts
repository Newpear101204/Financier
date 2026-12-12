import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseEnv } from 'node:util';

const modulePath = new URL('../../scripts/configure-gmail.mjs', import.meta.url).href;
const { parseAppPassword, updateSmtpEnvironment } = await import(modulePath);

test('Gmail setup accepts grouped App Passwords and never echoes rejected input', () => {
  assert.equal(parseAppPassword('abcd efgh ijkl mnop'), 'abcdefghijklmnop');
  const rejected = 'private-main-password!';
  assert.throws(() => parseAppPassword(rejected), error => error instanceof Error && !error.message.includes(rejected));
});

test('Gmail setup updates only SMTP while preserving existing project secrets and comments', () => {
  const before = '# private config\nDATABASE_URL="postgresql://example:local@localhost/financier"\nOTP_SECRET="keep-this-value"\nGEMINI_API_KEY="keep-ai-value"\nSMTP_HOST=127.0.0.1\nSMTP_PORT=1025\nSMTP_USER=\nSMTP_PASSWORD=\nSMTP_FROM=financier@example.com\n';
  const updated = updateSmtpEnvironment(before, 'sender@gmail.com', 'abcd efgh ijkl mnop');
  const env = parseEnv(updated);
  assert.equal(env.DATABASE_URL, parseEnv(before).DATABASE_URL);
  assert.equal(env.OTP_SECRET, 'keep-this-value');
  assert.equal(env.GEMINI_API_KEY, 'keep-ai-value');
  assert.equal(env.SMTP_HOST, 'smtp.gmail.com');
  assert.equal(env.SMTP_PORT, '465');
  assert.equal(env.SMTP_PASSWORD, 'abcdefghijklmnop');
  assert.equal(env.SMTP_USER, env.SMTP_FROM);
  assert.ok(updated.startsWith('# private config\n'));
});
