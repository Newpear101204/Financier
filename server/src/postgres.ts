import type { Pool } from 'pg';
import type { Repository, UserRecord } from './model.js';

// A per-user document keeps ledger mutations atomic. Split relational tables as volume grows.
export class PostgresRepository implements Repository {
  constructor(private readonly pool: Pool) {}

  async mutate<T>(email: string, operation: (user: UserRecord | undefined) => Promise<{ user?: UserRecord; result: T }>): Promise<T> {
    const connection = await this.pool.connect();
    try {
      await connection.query('BEGIN');
      // Includes registration races where no row exists yet. Lock is released by transaction completion.
      await connection.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [email]);
      const rows = await connection.query<{ payload: UserRecord }>('SELECT payload FROM financier_users WHERE email = $1 FOR UPDATE', [email]);
      const { user, result } = await operation(rows.rows[0]?.payload);
      if (user) await connection.query('INSERT INTO financier_users (id, email, payload) VALUES ($1,$2,$3::jsonb) ON CONFLICT (email) DO UPDATE SET payload = EXCLUDED.payload', [user.id, user.email, JSON.stringify(user)]);
      await connection.query('COMMIT');
      return result;
    } catch (error) {
      await connection.query('ROLLBACK');
      throw error;
    } finally { connection.release(); }
  }

  async findSession(hash: string): Promise<UserRecord | undefined> {
    const result = await this.pool.query<{ payload: UserRecord }>('SELECT payload FROM financier_users WHERE payload @> $1::jsonb LIMIT 1', [JSON.stringify({ sessions: [{ hash }] })]);
    return result.rows[0]?.payload;
  }

  async pendingNotificationEmails(now: number, limit: number): Promise<string[]> {
    const result = await this.pool.query<{ email: string }>(`
      SELECT email FROM financier_users WHERE EXISTS (
        SELECT 1 FROM jsonb_array_elements(COALESCE(payload->'mailOutbox', '[]'::jsonb)) event
        WHERE (event->>'nextAttemptAt')::bigint <= $1
          AND COALESCE((event->'lease'->>'until')::bigint, 0) <= $1
      ) ORDER BY email LIMIT $2`, [now, limit]);
    return result.rows.map(row => row.email);
  }
}
