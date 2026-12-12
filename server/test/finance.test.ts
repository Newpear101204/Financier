import assert from 'node:assert/strict';
import { test } from 'node:test';
import { summarize } from '../src/finance.js';
import { accountInput, transactionInput, isoDate } from '../src/validation.js';
import { createApp } from '../src/app.js';
import { MemoryRepository } from './memory-repository.js';

test('currencies stay separate and ledger arithmetic survives edits and negative balances', () => {
  const summary = summarize({ accounts: [
    { id: 'v', name: 'Cash', kind: 'cash', currency: 'VND', openingMinor: 1000 },
    { id: 'u', name: 'Bank', kind: 'bank', currency: 'USD', openingMinor: 99900 },
  ], transactions: [
    { id: '1', accountId: 'v', categoryId: 'food', amountMinor: 1200, date: '2026-11-29', note: '' },
    { id: '2', accountId: 'u', categoryId: 'salary', amountMinor: 100, date: '2026-11-29', note: '' },
  ], budgets: [{ month: '2026-11', currency: 'VND', limitMinor: 1000 }] }, 'VND', '2026-11', '2026-11-29');
  assert.equal(summary.balanceMinor, -200);
  assert.equal(summary.expenseMinor, 1200);
  assert.equal(summary.incomeMinor, 0);
  assert.equal(summary.limitMinor, 1000);
  assert.equal(summary.trend.length, 7);
  assert.equal(summary.trend.at(-1)?.expenseMinor, 1200);
  assert.equal(summary.forecastMinor, 1241);
});

test('validation rejects impossible dates, fractions and unknown categories', () => {
  assert.equal(isoDate.safeParse('2026-02-30').success, false);
  assert.equal(accountInput.safeParse({ name: 'Cash', kind: 'cash', currency: 'VND', openingMinor: 0.1 }).success, false);
  assert.equal(transactionInput.safeParse({ accountId: '05ea204c-ab32-4229-8af7-b17c6ee08cc9', categoryId: 'bogus', amountMinor: -1, date: '2026-11-29' }).success, false);
});

test('two users cannot read, edit, delete or link each other’s finances', async () => {
  let code = '';
  const app = await createApp({ repository: new MemoryRepository(), sendOtp: async (_email, value) => { code = value; } });
  const request = (method: 'POST' | 'PUT' | 'DELETE' | 'GET', url: string, token?: string, payload?: unknown) => app.inject({ method, url, headers: token ? { authorization: `Bearer ${token}` } : {}, payload });
  async function signup(email: string): Promise<string> {
    const password = 'Secure test password 42!';
    await request('POST', '/auth/register', undefined, { email, password });
    await request('POST', '/auth/verify', undefined, { email, code });
    return (await request('POST', '/auth/login', undefined, { email, password })).json().token;
  }
  try {
    const a = await signup('a@example.com');
    const b = await signup('b@example.com');
    const account = (await request('POST', '/accounts', a, { name: 'Cash', kind: 'cash', currency: 'VND', openingMinor: 1000 })).json();
    const transaction = { accountId: account.id, categoryId: 'food', amountMinor: 500, date: '2026-01-01', note: 'Private note' };
    assert.equal((await request('POST', '/transactions', b, transaction)).statusCode, 404);
    const created = (await request('POST', '/transactions', a, transaction)).json();
    assert.equal((await request('PUT', `/transactions/${created.id}`, b, transaction)).statusCode, 404);
    assert.equal((await request('DELETE', `/transactions/${created.id}`, b)).statusCode, 404);
    assert.deepEqual((await request('GET', '/state', b)).json().transactions, []);
    assert.equal((await request('GET', '/state')).statusCode, 401);
    assert.equal((await request('PUT', `/transactions/${created.id}`, a, { ...transaction, amountMinor: 600 })).statusCode, 200);
    assert.equal((await request('DELETE', `/transactions/${created.id}`, a)).statusCode, 200);
    assert.equal((await request('POST', '/auth/logout', a)).statusCode, 200);
    assert.equal((await request('GET', '/state', a)).statusCode, 401);
  } finally { await app.close(); }
});
