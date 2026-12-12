import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApp } from '../src/app.js';
import { MemoryRepository } from './memory-repository.js';

test('registration requires single-use email OTP; reset revokes previous session', async () => {
  const messages: { email: string; code: string }[] = [];
  const app = await createApp({ repository: new MemoryRepository(), sendOtp: async (email, code) => { messages.push({ email, code }); } });
  const password = 'Correct horse battery 1!';
  const email = 'student@example.com';
  const call = (url: string, payload: unknown) => app.inject({ method: 'POST', url, payload });
  try {
    assert.equal((await call('/auth/register', { email, password })).statusCode, 202);
    assert.equal((await call('/auth/login', { email, password })).statusCode, 401);
    const code = messages.at(-1)?.code;
    assert.match(code ?? '', /^\d{6}$/);
    assert.equal((await call('/auth/verify', { email, code })).statusCode, 200);
    assert.equal((await call('/auth/verify', { email, code })).statusCode, 400);
    const login = await call('/auth/login', { email, password });
    assert.equal(login.statusCode, 200);
    const token: string = login.json().token;
    assert.equal((await app.inject({ url: '/state', headers: { authorization: `Bearer ${token}` } })).statusCode, 200);
    assert.equal((await call('/auth/forgot', { email })).statusCode, 202);
    const newPassword = 'Changed secure password 2!';
    assert.equal((await call('/auth/reset', { email, code: messages.at(-1)?.code, password: newPassword })).statusCode, 200);
    assert.equal((await app.inject({ url: '/state', headers: { authorization: `Bearer ${token}` } })).statusCode, 401);
    assert.equal((await call('/auth/login', { email, password })).statusCode, 401);
    assert.equal((await call('/auth/login', { email, password: newPassword })).statusCode, 200);
  } finally { await app.close(); }
});

test('OTP expires and fails closed after five guesses, including parallel attempts', async () => {
  let now = Date.parse('2026-11-29T00:00:00Z');
  let code = '';
  const app = await createApp({ repository: new MemoryRepository(), now: () => now, sendOtp: async (_email, value) => { code = value; } });
  const email = 'otp@example.com';
  const request = (url: string, payload: unknown) => app.inject({ method: 'POST', url, payload });
  try {
    await request('/auth/register', { email, password: 'Long password for OTP!' });
    await Promise.all(Array.from({ length: 5 }, () => request('/auth/verify', { email, code: code === '000000' ? '111111' : '000000' })));
    assert.equal((await request('/auth/verify', { email, code })).statusCode, 400);
    now += 61_000;
    await request('/auth/resend', { email });
    now += 10 * 60_000 + 1;
    assert.equal((await request('/auth/verify', { email, code })).statusCode, 400);
  } finally { await app.close(); }
});
