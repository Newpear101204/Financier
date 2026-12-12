import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseConfig } from '../src/config.js';

test('local .env may leave optional SMTP credentials and Gemini fields empty', () => {
  const config = parseConfig({ DATABASE_URL: 'postgresql://example:local@127.0.0.1/financier', OTP_SECRET: 'x'.repeat(32), SMTP_HOST: '127.0.0.1', SMTP_FROM: 'financier@example.com', SMTP_PORT: '1025', SMTP_USER: '', SMTP_PASSWORD: '', GEMINI_API_KEY: '', GEMINI_MODEL: '' });
  assert.equal(config.GEMINI_MODEL, undefined);
  assert.equal(config.SMTP_USER, undefined);
  assert.equal(config.PORT, 3000);
});

test('invalid config errors do not include secrets', () => {
  assert.throws(() => parseConfig({ DATABASE_URL: 'SECRET_BAD_URL' }), error => error instanceof Error && !error.message.includes('SECRET_BAD_URL'));
});
