import type { Repository, UserRecord } from '../src/model.js';

export class MemoryRepository implements Repository {
  private readonly users = new Map<string, UserRecord>();
  private queue: Promise<unknown> = Promise.resolve();

  async mutate<T>(email: string, operation: (user: UserRecord | undefined) => Promise<{ user?: UserRecord; result: T }>): Promise<T> {
    const work = this.queue.then(async () => {
      const saved = this.users.get(email);
      const { user, result } = await operation(saved ? structuredClone(saved) : undefined);
      if (user) this.users.set(email, structuredClone(user));
      return result;
    });
    this.queue = work.catch(() => undefined);
    return work;
  }

  async findSession(hash: string): Promise<UserRecord | undefined> {
    const user = [...this.users.values()].find(value => value.sessions.some(session => session.hash === hash));
    return user ? structuredClone(user) : undefined;
  }

  async pendingNotificationEmails(now: number, limit: number): Promise<string[]> {
    await this.queue;
    return [...this.users.values()].filter(user => user.mailOutbox?.some(item => item.nextAttemptAt <= now && (!item.lease || item.lease.until <= now))).slice(0, limit).map(user => user.email);
  }
}
