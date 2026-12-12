export type Currency = 'VND' | 'USD';
export const categories = [
  { id: 'food', vi: 'Ăn uống', en: 'Food', kind: 'expense' },
  { id: 'transport', vi: 'Di chuyển', en: 'Transport', kind: 'expense' },
  { id: 'shopping', vi: 'Mua sắm', en: 'Shopping', kind: 'expense' },
  { id: 'housing', vi: 'Nhà ở', en: 'Housing', kind: 'expense' },
  { id: 'bills', vi: 'Hóa đơn', en: 'Bills', kind: 'expense' },
  { id: 'health', vi: 'Sức khỏe', en: 'Health', kind: 'expense' },
  { id: 'education', vi: 'Giáo dục', en: 'Education', kind: 'expense' },
  { id: 'entertainment', vi: 'Giải trí', en: 'Entertainment', kind: 'expense' },
  { id: 'travel', vi: 'Du lịch', en: 'Travel', kind: 'expense' },
  { id: 'other', vi: 'Khác', en: 'Other', kind: 'expense' },
  { id: 'salary', vi: 'Lương', en: 'Salary', kind: 'income' },
  { id: 'bonus', vi: 'Thưởng', en: 'Bonus', kind: 'income' },
] as const;
export interface Account { id: string; name: string; kind: 'cash' | 'bank' | 'ewallet'; currency: Currency; openingMinor: number }
export interface Transaction { id: string; accountId: string; categoryId: string; amountMinor: number; date: string; note: string }
export interface Budget { month: string; currency: Currency; limitMinor: number }
export interface Finance { accounts: Account[]; transactions: Transaction[]; budgets: Budget[] }
export interface Session { hash: string; expiresAt: number }
export interface MailEvent {
  id: string; kind: 'login' | 'budget_exceeded'; createdAt: number;
  attempts: number; nextAttemptAt: number;
  month?: string; currency?: Currency; expenseMinor?: number; limitMinor?: number;
  lease?: { token: string; until: number };
}
export type SendNotification = (email: string, event: MailEvent) => Promise<void>;
export interface UserRecord {
  id: string; email: string; passwordHash: string; verified: boolean;
  otp?: { purpose: 'register' | 'reset'; hash: string; expiresAt: number; attempts: number; sentAt: number };
  sessions: Session[]; failures: number; lockedUntil: number; finance: Finance;
  mailOutbox?: MailEvent[];
  budgetMailKeys?: string[];
}
export interface Repository {
  // Must serialize read-modify-write, including missing-email insertion.
  mutate<T>(email: string, operation: (user: UserRecord | undefined) => Promise<{ user?: UserRecord; result: T }>): Promise<T>;
  findSession(hash: string): Promise<UserRecord | undefined>;
  pendingNotificationEmails(now: number, limit: number): Promise<string[]>;
}
export type SendOtp = (email: string, code: string, purpose: 'register' | 'reset') => Promise<void>;
export class ApiError extends Error {
  constructor(public readonly statusCode: number, public readonly code: string, message: string) { super(message); }
}
