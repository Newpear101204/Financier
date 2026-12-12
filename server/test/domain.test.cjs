const { test } = require('node:test');
const assert = require('node:assert/strict');
const { summarize } = require('../../.cache/domain/finance.js');

test('separate ledgers never mix VND with USD; periods exclude earlier expenses', () => {
  const finance = {
    accounts: [
      { id: 'v', currency: 'VND', openingMinor: 1000 },
      { id: 'u', currency: 'USD', openingMinor: 99900 },
    ],
    transactions: [
      { accountId: 'v', categoryId: 'food', amountMinor: 1200, date: '2026-11-29' },
      { accountId: 'u', categoryId: 'salary', amountMinor: 100, date: '2026-11-29' },
      { accountId: 'v', categoryId: 'bills', amountMinor: 500, date: '2026-10-29' },
    ], budgets: [{ month: '2026-11', currency: 'VND', limitMinor: 1000 }],
  };
  const summary = summarize(finance, 'VND', '2026-11', '2026-11-29');
  assert.equal(summary.balanceMinor, -700);
  assert.equal(summary.incomeMinor, 0);
  assert.equal(summary.expenseMinor, 1200);
  assert.equal(summary.forecastMinor, 1241);
  assert.equal(summary.limitMinor, 1000);
  assert.equal(summary.byCategory.find(item => item.categoryId === 'food').amountMinor, 1200);
  assert.equal(summary.trend.length, 7);
  assert.equal(summary.trend.at(-1).expenseMinor, 1200);
  assert.equal(summarize(finance, 'USD', '2026-11', '2026-11-29').balanceMinor, 100000);
});

test('empty ledger has no artificial balances or budget and handles leap month', () => {
  const summary = summarize({ accounts: [], transactions: [], budgets: [] }, 'USD', '2024-02', '2024-02-01');
  assert.equal(summary.balanceMinor, 0);
  assert.equal(summary.limitMinor, null);
  assert.equal(summary.forecastMinor, 0);
  assert.equal(summary.trend[0].date, '2024-01-26');
  assert.equal(summary.trend[6].date, '2024-02-01');
});

test('forecast uses actual leap month length', () => {
  const summary = summarize({
    accounts: [{ id: 'a', currency: 'VND', openingMinor: 0 }],
    transactions: [{ accountId: 'a', categoryId: 'food', amountMinor: 100, date: '2024-02-01' }], budgets: [],
  }, 'VND', '2024-02', '2024-02-01');
  assert.equal(summary.forecastMinor, 2900);
});
