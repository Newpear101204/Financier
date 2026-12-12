import { randomUUID } from 'node:crypto';
import { summarize } from './finance.js';
import type { MailEvent, Repository, SendNotification, UserRecord } from './model.js';

const event = (kind: MailEvent['kind'], now: number): MailEvent => ({ id: randomUUID(), kind, createdAt: now, attempts: 0, nextAttemptAt: now });

export function queueLogin(user: UserRecord, now: number): UserRecord {
  return { ...user, mailOutbox: [...user.mailOutbox ?? [], event('login', now)] };
}

export function queueBudgetAlerts(user: UserRecord, now: number): UserRecord {
  const today = new Date(now).toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });
  const month = today.slice(0, 7);
  const keys = new Set(user.budgetMailKeys ?? []);
  const outbox = [...user.mailOutbox ?? []];
  for (const currency of ['VND', 'USD'] as const) {
    const key = `${month}:${currency}`;
    if (keys.has(key)) continue;
    const summary = summarize(user.finance, currency, month, today);
    if (summary.limitMinor === null || summary.expenseMinor <= summary.limitMinor) continue;
    keys.add(key);
    outbox.push({ ...event('budget_exceeded', now), month, currency, expenseMinor: summary.expenseMinor, limitMinor: summary.limitMinor });
  }
  return { ...user, mailOutbox: outbox, budgetMailKeys: [...keys] };
}

// Events commit with the user mutation; SMTP runs outside the ledger lock.
// Delivery is at least once: a crash after SMTP acceptance can cause a retry.
export class NotificationDispatcher {
  private running?: Promise<void>;
  constructor(private readonly repository: Repository, private readonly send: SendNotification, private readonly now: () => number) {}

  drain(): Promise<void> {
    if (this.running) return this.running;
    this.running = this.deliverBatch().catch(() => {
      // DB outages leave events durable for the next polling cycle.
    }).finally(() => { this.running = undefined; });
    return this.running;
  }

  private async deliverBatch(): Promise<void> {
    const emails = await this.repository.pendingNotificationEmails(this.now(), 10);
    for (const email of emails) {
      const claimed = await this.repository.mutate(email, async user => {
        const pending = user?.mailOutbox?.find(item => item.nextAttemptAt <= this.now() && (!item.lease || item.lease.until <= this.now()));
        if (!user || !pending) return { result: undefined };
        const lease = { token: randomUUID(), until: this.now() + 120_000 };
        const message = { ...pending, lease };
        return { user: { ...user, mailOutbox: user.mailOutbox!.map(item => item.id === pending.id ? message : item) }, result: message };
      });
      if (!claimed) continue;
      let delivered = false;
      try { await this.send(email, claimed); delivered = true; } catch { /* Retry without persisting provider errors or secrets. */ }
      await this.repository.mutate(email, async user => {
        if (!user) return { result: undefined };
        const outbox = user.mailOutbox?.flatMap(item => {
          if (item.id !== claimed.id || item.lease?.token !== claimed.lease.token) return [item];
          if (delivered) return [];
          const attempts = item.attempts + 1;
          return [{ ...item, lease: undefined, attempts, nextAttemptAt: this.now() + Math.min(3_600_000, 60_000 * 2 ** Math.min(attempts - 1, 6)) }];
        });
        return { user: { ...user, mailOutbox: outbox }, result: undefined };
      });
    }
  }
}

export function notificationContent(message: MailEvent): { subject: string; text: string; messageId: string } {
  const timestamp = new Date(message.createdAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
  const money = (minor: number): string => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: message.currency! }).format(minor / (message.currency === 'USD' ? 100 : 1));
  return {
    messageId: `<${message.id}@financier.local>`,
    subject: message.kind === 'login' ? 'Financier — Đăng nhập thành công' : 'Financier — Cảnh báo vượt ngân sách',
    text: message.kind === 'login'
      ? `Tài khoản Financier của bạn vừa đăng nhập thành công bằng email/mật khẩu lúc ${timestamp} (giờ Việt Nam). Nếu không phải bạn, hãy mở Financier, chọn Quên mật khẩu để đổi mật khẩu và thu hồi các phiên đăng nhập.`
      : `Ngân sách Financier tháng ${message.month} (${message.currency}) đã vượt hạn mức. Tổng chi: ${money(message.expenseMinor!)}. Hạn mức: ${money(message.limitMinor!)}. Số liệu ghi nhận lúc ${timestamp} (giờ Việt Nam). Bạn chỉ nhận một email cảnh báo cho tháng và loại tiền này.`,
  };
}
