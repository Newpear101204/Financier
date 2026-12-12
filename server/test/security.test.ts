import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApp } from '../src/app.js';
import { MemoryRepository } from './memory-repository.js';

test('login locks after five failures, expires and never exposes stored password hashes', async () => {
  let now = Date.parse('2026-11-29T00:00:00Z');
  let code = '';
  const app = await createApp({ repository: new MemoryRepository(), now: () => now, sendOtp: async (_email, value) => { code = value; } });
  const email = 'lock@example.com';
  const password = 'Long original password 42!';
  const call = (url: string, payload: unknown) => app.inject({ method: 'POST', url, payload });
  try {
    await call('/auth/register', { email, password });
    await call('/auth/verify', { email, code });
    for (let i = 0; i < 5; i++) assert.equal((await call('/auth/login', { email, password: 'Incorrect password 42!' })).statusCode, 401);
    assert.equal((await call('/auth/login', { email, password })).statusCode, 401);
    now += 15 * 60_000 + 1;
    const response = await call('/auth/login', { email, password });
    assert.equal(response.statusCode, 200);
    const token = response.json().token;
    const state = await app.inject({ url: '/state', headers: { authorization: `Bearer ${token}` } });
    assert.equal(state.statusCode, 200);
    assert.equal(state.headers['cache-control'], 'no-store');
    assert.equal(state.body.includes('passwordHash'), false);
    assert.equal(state.body.includes('sessions'), false);
    now += 7 * 24 * 60 * 60_000 + 1;
    assert.equal((await app.inject({ url: '/state', headers: { authorization: `Bearer ${token}` } })).statusCode, 401);
  } finally { await app.close(); }
});

test('assistant requires consent and sends aggregates without account names or notes', async () => {
  let code = '';
  let sent: unknown;
  const app = await createApp({ repository: new MemoryRepository(), sendOtp: async (_email, value) => { code = value; },
    askAi: async (_message, context) => { sent = context; return 'Test answer'; } });
  const email = 'private@example.com';
  const password = 'Private password value 42!';
  try {
    await app.inject({ method: 'POST', url: '/auth/register', payload: { email, password } });
    await app.inject({ method: 'POST', url: '/auth/verify', payload: { email, code } });
    const login = await app.inject({ method: 'POST', url: '/auth/login', payload: { email, password } });
    const headers = { authorization: `Bearer ${login.json().token}` };
    const account = await app.inject({ method: 'POST', url: '/accounts', headers, payload: { name: 'SECRET BANK NAME', kind: 'bank', currency: 'VND', openingMinor: 1000 } });
    await app.inject({ method: 'POST', url: '/transactions', headers, payload: { accountId: account.json().id, categoryId: 'food', amountMinor: 500, date: '2026-01-01', note: 'SECRET NOTE' } });
    const payload = { message: 'How can I save?', currency: 'VND', month: '2026-01', language: 'en' };
    assert.equal((await app.inject({ method: 'POST', url: '/assistant', headers, payload })).statusCode, 400);
    assert.equal(sent, undefined);
    assert.equal((await app.inject({ method: 'POST', url: '/assistant', headers, payload: { ...payload, consent: true } })).statusCode, 200);
    const serialized = JSON.stringify(sent);
    assert.equal(serialized.includes('SECRET'), false);
    assert.equal(serialized.includes(email), false);
    assert.ok(serialized.includes('expenseMinor'));
  } finally { await app.close(); }
});

test('SMTP failures do not activate an account or fabricate successful registration', async () => {
  const app = await createApp({ repository: new MemoryRepository(), sendOtp: async () => { throw new Error('Private SMTP error'); } });
  const payload = { email: 'mail@example.com', password: 'Strong password for mail!' };
  try {
    const response = await app.inject({ method: 'POST', url: '/auth/register', payload });
    assert.equal(response.statusCode, 503);
    assert.equal(response.body.includes('Private SMTP error'), false);
    assert.equal((await app.inject({ method: 'POST', url: '/auth/login', payload })).statusCode, 401);
  } finally { await app.close(); }
});
