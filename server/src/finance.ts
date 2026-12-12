import { categories, type Currency, type Finance, type Transaction } from './model.js';

export function isIncome(transaction: Transaction): boolean {
  return categories.find(item => item.id === transaction.categoryId)?.kind === 'income';
}

export function summarize(finance: Finance, currency: Currency, month: string, today: string): {
  balanceMinor: number; incomeMinor: number; expenseMinor: number; limitMinor: number | null; forecastMinor: number;
  trend: { date: string; expenseMinor: number }[]; byCategory: { categoryId: string; amountMinor: number }[];
} {
  const ids = new Set(finance.accounts.filter(item => item.currency === currency).map(item => item.id));
  const transactions = finance.transactions.filter(item => ids.has(item.accountId));
  const period = transactions.filter(item => item.date.startsWith(month));
  const sum = (items: Transaction[]): number => items.reduce((total, item) => total + item.amountMinor, 0);
  const expenseMinor = sum(period.filter(item => !isIncome(item)));
  const daysInMonth = new Date(`${month}-01T00:00:00Z`);
  daysInMonth.setUTCMonth(daysInMonth.getUTCMonth() + 1, 0);
  const elapsed = today.startsWith(month) ? Number(today.slice(-2)) : daysInMonth.getUTCDate();
  return {
    balanceMinor: finance.accounts.filter(item => ids.has(item.id)).reduce((sum, item) => sum + item.openingMinor, 0) + transactions.reduce((sum, item) => sum + (isIncome(item) ? item.amountMinor : -item.amountMinor), 0),
    incomeMinor: sum(period.filter(isIncome)), expenseMinor,
    limitMinor: finance.budgets.find(item => item.month === month && item.currency === currency)?.limitMinor ?? null,
    forecastMinor: Math.round(expenseMinor / elapsed * daysInMonth.getUTCDate()),
    trend: Array.from({ length: 7 }, (_, index) => {
      const date = new Date(`${today}T00:00:00Z`);
      date.setUTCDate(date.getUTCDate() - 6 + index);
      const day = date.toISOString().slice(0, 10);
      return { date: day, expenseMinor: sum(transactions.filter(item => item.date === day && !isIncome(item))) };
    }),
    byCategory: categories.filter(item => item.kind === 'expense').map(item => ({ categoryId: item.id, amountMinor: sum(period.filter(transaction => transaction.categoryId === item.id)) })),
  };
}
