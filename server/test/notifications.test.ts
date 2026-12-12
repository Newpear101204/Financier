import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApp } from '../src/app.js';
import { NotificationDispatcher, queueLogin, queueBudgetAlerts, notificationContent } from '../src/notifications.js';
import nodemailer from 'nodemailer';
import { MemoryRepository } from './memory-repository.js';
import type { UserRecord, MailEvent } from '../src/model.js';

const now = Date.parse('2026-12-02T05:00:00Z');
const user = (): UserRecord => ({ id: 'owner', email: 'owner@example.com', passwordHash: 'not-used', verified: true, sessions: [], failures: 0, lockedUntil: 0,
  finance: { accounts: [{ id: 'v', name: 'PRIVATE', kind: 'cash', currency: 'VND', openingMinor: 0 }, { id: 'u', name: 'PRIVATE USD', kind: 'bank', currency: 'USD', openingMinor: 0 }],
    transactions: [{ id: 't', accountId: 'v', categoryId: 'food', amountMinor: 1200, date: '2026-12-02', note: 'PRIVATE NOTE' }], budgets: [{ month: '2026-12', currency: 'VND', limitMinor: 1000 }, { month: '2026-12', currency: 'USD', limitMinor: 1000 }] } });

test('budget alert is isolated by currency/month and stays deduplicated after edits or restart', () => {
  const first = queueBudgetAlerts(user(), now);
  assert.equal(first.mailOutbox?.length, 1);
  assert.equal(first.mailOutbox?.[0]?.kind, 'budget_exceeded');
  assert.equal(first.mailOutbox?.[0]?.currency, 'VND');
  assert.equal(JSON.stringify(first.mailOutbox).includes('PRIVATE'), false);
  const lowered = { ...first, mailOutbox: [], finance: { ...first.finance, transactions: [] } };
  const recrossed = queueBudgetAlerts({ ...lowered, finance: first.finance }, now);
  assert.equal(recrossed.mailOutbox?.length, 0);
  const dollar = queueBudgetAlerts({ ...first, finance: { ...first.finance, transactions: [...first.finance.transactions, { id: 'usd', accountId: 'u', categoryId: 'food', amountMinor: 1001, date: '2026-12-02', note: '' }] } }, now);
  assert.equal(dollar.mailOutbox?.length, 2);
  const january = queueBudgetAlerts({ ...first, finance: { ...first.finance, budgets: [{ month: '2027-01', currency: 'VND', limitMinor: 1 }], transactions: [{ id: 'jan', accountId: 'v', categoryId: 'food', amountMinor: 2, date: '2027-01-01', note: '' }] } }, Date.parse('2027-01-01T05:00:00Z'));
  assert.equal(january.mailOutbox?.length, 2);
});

test('income and another user do not consume a user budget alert', () => {
  const income = user();
  income.finance = { ...income.finance, transactions: income.finance.transactions.map(item => ({ ...item, categoryId: 'salary' })) };
  assert.equal(queueBudgetAlerts(income, now).mailOutbox?.length ?? 0, 0);
  assert.equal(queueBudgetAlerts(user(), now).mailOutbox?.length, 1);
  assert.equal(queueBudgetAlerts({ ...user(), email: 'other@example.com', id: 'other' }, now).mailOutbox?.length, 1);
});

test('mail failures persist for retry after restart and concurrent drains send once', async () => {
  let clock = now;
  const repository = new MemoryRepository();
  await repository.mutate('owner@example.com', async () => ({ user: queueLogin(user(), clock), result: undefined }));
  const failed = new NotificationDispatcher(repository, async () => { throw new Error('PRIVATE SMTP FAILURE'); }, () => clock);
  await failed.drain();
  let pending: MailEvent[] = [];
  await repository.mutate('owner@example.com', async user => { pending = user?.mailOutbox ?? []; return { result: undefined }; });
  assert.equal(pending.length, 1);
  assert.equal(pending[0]?.attempts, 1);
  clock += 61_000;
  const sent: string[] = [];
  const restarted = new NotificationDispatcher(repository, async (email) => { sent.push(email); }, () => clock);
  await Promise.all([restarted.drain(), restarted.drain()]);
  assert.deepEqual(sent, ['owner@example.com']);
  await repository.mutate('owner@example.com', async user => { assert.equal(user?.mailOutbox?.length, 0); return { result: undefined }; });
});

test('only a successful password login queues notice; state remains private if mail fails', async () => {
  let code = '';
  const repository = new MemoryRepository();
  const app = await createApp({ repository, now: () => now, sendOtp: async (_email, value) => { code = value; }, sendNotification: async () => { throw new Error('mail offline'); }, automaticMail: false });
  const email = 'login@example.com', password = 'Safe password for login!';
  try {
    await app.inject({ method: 'POST', url: '/auth/register', payload: { email, password } });
    await app.inject({ method: 'POST', url: '/auth/verify', payload: { email, code } });
    assert.equal((await app.inject({ method: 'POST', url: '/auth/login', payload: { email, password: 'Wrong password long!' } })).statusCode, 401);
    await repository.mutate(email, async user => { assert.equal(user?.mailOutbox?.length ?? 0, 0); return { result: undefined }; });
    const login = await app.inject({ method: 'POST', url: '/auth/login', payload: { email, password } });
    assert.equal(login.statusCode, 200);
    await repository.mutate(email, async user => { assert.equal(user?.mailOutbox?.length, 1); return { result: undefined }; });
    const headers = { authorization: `Bearer ${login.json().token}` };
    const state = await app.inject({ url: '/state', headers });
    assert.equal(state.statusCode, 200);
    assert.equal(state.body.includes('mailOutbox'), false);
    await repository.mutate(email, async user => { assert.equal(user?.mailOutbox?.length, 1); return { result: undefined }; });
  } finally { await app.close(); }
});

test('API budget changes queue atomically, never repeat after edit/delete, and stay private per user', async () => {
  const repository = new MemoryRepository();
  let code = '';
  const app = await createApp({ repository, now: () => now, sendOtp: async (_email, value) => { code = value; }, sendNotification: async () => {}, automaticMail: false });
  const email = 'budget@example.com', password = 'A strong password here!';
  try {
    await app.inject({ method: 'POST', url: '/auth/register', payload: { email, password } });
    await app.inject({ method: 'POST', url: '/auth/verify', payload: { email, code } });
    const login = await app.inject({ method: 'POST', url: '/auth/login', payload: { email, password } });
    const headers = { authorization: `Bearer ${login.json().token}` };
    const account = await app.inject({ method: 'POST', url: '/accounts', headers, payload: { name: 'PRIVATE wallet', kind: 'cash', currency: 'VND', openingMinor: 0 } });
    assert.equal(account.statusCode, 200);
    const payload = { accountId: account.json().id, categoryId: 'food', amountMinor: 100, date: '2026-12-02', note: 'PRIVATE' };
    const transaction = await app.inject({ method: 'POST', url: '/transactions', headers, payload });
    assert.equal(transaction.statusCode, 200);
    // Setting a limit below existing spending must also trigger an alert.
    const budget = { month: '2026-12', currency: 'VND', limitMinor: 99 };
    assert.equal((await app.inject({ method: 'PUT', url: '/budgets', headers, payload: budget })).statusCode, 200);
    assert.equal((await app.inject({ method: 'PUT', url: `/transactions/${transaction.json().id}`, headers, payload: { ...payload, amountMinor: 90 } })).statusCode, 200);
    assert.equal((await app.inject({ method: 'PUT', url: '/budgets', headers, payload: { ...budget, limitMinor: 80 } })).statusCode, 200);
    assert.equal((await app.inject({ method: 'DELETE', url: `/transactions/${transaction.json().id}`, headers })).statusCode, 200);
    await repository.mutate(email, async saved => {
      assert.equal(saved?.mailOutbox?.filter(item => item.kind === 'budget_exceeded').length, 1);
      assert.equal(saved?.finance.transactions.length, 0);
      return { result: undefined };
    });
    assert.equal((await app.inject({ method: 'POST', url: '/transactions', headers, payload: { ...payload, categoryId: 'salary' } })).statusCode, 200);
    const state = await app.inject({ url: '/state', headers });
    assert.equal(state.body.includes('budgetMailKeys'), false);
  } finally { await app.close(); }
});

test('independent dispatchers respect a live lease and recover an expired lease', async () => {
  let clock = now;
  const repository = new MemoryRepository();
  await repository.mutate('owner@example.com', async () => ({ user: queueLogin(user(), clock), result: undefined }));
  let release!: () => void;
  let entered!: () => void;
  const started = new Promise<void>(resolve => { entered = resolve; });
  const gate = new Promise<void>(resolve => { release = resolve; });
  let count = 0;
  const first = new NotificationDispatcher(repository, async () => { count++; entered(); await gate; }, () => clock);
  const second = new NotificationDispatcher(repository, async () => { count++; }, () => clock);
  const draining = first.drain();
  await started;
  await second.drain();
  assert.equal(count, 1);
  release();
  await draining;
  await repository.mutate('owner@example.com', async saved => {
    const queued = queueLogin(saved!, clock);
    queued.mailOutbox![0]!.lease = { token: 'interrupted-process', until: clock + 1000 };
    return { user: queued, result: undefined };
  });
  await second.drain();
  assert.equal(count, 1);
  clock += 1001;
  await second.drain();
  assert.equal(count, 2);
});

test('login and budget notifications reach the local SMTP inbox with stable IDs and no private ledger text', async () => {
  const { startMailInbox } = await import(new URL('../../scripts/local/mail-inbox.mjs', import.meta.url).href);
  const inbox = await startMailInbox({ smtpPort: 0, webPort: 0 });
  const repository = new MemoryRepository();
  const queued = queueBudgetAlerts(queueLogin(user(), now), now);
  await repository.mutate(queued.email, async () => ({ user: queued, result: undefined }));
  const transport = nodemailer.createTransport({ host: '127.0.0.1', port: inbox.smtpPort, secure: false });
  const dispatcher = new NotificationDispatcher(repository, async (email, event) => {
    const content = notificationContent(event);
    assert.equal(content.messageId, notificationContent(event).messageId);
    assert.equal(content.text.includes('PRIVATE'), false);
    await transport.sendMail({ from: 'financier@example.com', to: email, ...content });
  }, () => now);
  try {
    await dispatcher.drain();
    await dispatcher.drain();
    await dispatcher.drain();
    const messages = await (await fetch(`http://127.0.0.1:${inbox.webPort}/api/messages`)).json() as { recipient: string; raw: string; text: string }[];
    assert.equal(messages.length, 2);
    assert.ok(messages.every(item => item.recipient.includes(queued.email)));
    assert.ok(messages.every(item => item.raw.includes('@financier.local>')));
    assert.ok(messages.some(item => item.text.includes('đăng nhập thành công')));
    assert.ok(messages.some(item => item.text.includes('đã vượt hạn mức')));
  } finally { transport.close(); await inbox.close(); }
});

test('automatic delivery does not hold the user lock or delay financial requests', async () => {
  const repository = new MemoryRepository();
  let code = '';
  let release!: () => void;
  let entered!: () => void;
  const started = new Promise<void>(resolve => { entered = resolve; });
  const gate = new Promise<void>(resolve => { release = resolve; });
  const app = await createApp({ repository, now: () => now, sendOtp: async (_email, value) => { code = value; }, sendNotification: async () => { entered(); await gate; } });
  const email = 'automatic@example.com', password = 'A strong automatic password!';
  try {
    await app.inject({ method: 'POST', url: '/auth/register', payload: { email, password } });
    await app.inject({ method: 'POST', url: '/auth/verify', payload: { email, code } });
    const login = await app.inject({ method: 'POST', url: '/auth/login', payload: { email, password } });
    assert.equal(login.statusCode, 200);
    await started;
    const result = await app.inject({ method: 'POST', url: '/accounts', headers: { authorization: `Bearer ${login.json().token}` }, payload: { name: 'Wallet', kind: 'cash', currency: 'VND', openingMinor: 0 } });
    assert.equal(result.statusCode, 200);
  } finally { release(); await app.close(); }
});
