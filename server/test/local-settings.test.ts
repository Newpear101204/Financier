import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, resolve, sep } from 'node:path';

test('local setup generates persistent private config and preserves user edits', async () => {
  const modulePath = new URL('../../scripts/local/settings.mjs', import.meta.url).href;
  const { prepareSettings } = await import(modulePath);
  const base = fileURLToPath(new URL('../../.local/tmp/', import.meta.url));
  mkdirSync(base, { recursive: true });
  const root = mkdtempSync(join(base, 'settings-test-'));
  mkdirSync(join(root, 'server'));
  try {
    const first = prepareSettings(root);
    assert.equal(first.managedDatabase, true);
    assert.equal(first.localMail, true);
    assert.equal(first.settings.adminPassword.length, 64);
    assert.equal(existsSync(join(root, '.local', 'settings.json')), true);
    appendFileSync(join(root, 'server', '.env'), '# Keep my own configuration\n');
    const before = readFileSync(join(root, 'server', '.env'), 'utf8');
    const second = prepareSettings(root);
    assert.equal(first.settings.databaseUrl, second.settings.databaseUrl);
    assert.equal(first.settings.otpSecret, second.settings.otpSecret);
    assert.equal(before, readFileSync(join(root, 'server', '.env'), 'utf8'));
  } finally {
    if (!resolve(root).startsWith(resolve(base) + sep)) throw new Error('Unsafe test cleanup path');
    rmSync(root, { recursive: true, force: true });
  }
});
