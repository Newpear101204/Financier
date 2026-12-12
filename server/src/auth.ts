import { createHash, createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import argon2 from 'argon2';
import { queueLogin } from './notifications.js';
import { ApiError, type Repository, type SendOtp, type UserRecord } from './model.js';

const OTP_LIFETIME = 10 * 60_000;
const SESSION_LIFETIME = 7 * 24 * 60 * 60_000;
export const digest = (value: string): string => createHash('sha256').update(value).digest('hex');
const failure = (): ApiError => new ApiError(401, 'INVALID_LOGIN', 'Email hoặc mật khẩu không đúng, chưa xác minh hoặc đang tạm khóa.');

export class AuthService {
  private readonly dummyHash = argon2.hash(randomBytes(32), { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
  constructor(private readonly repository: Repository, private readonly sendOtp: SendOtp, private readonly now: () => number, private readonly otpSecret: string, private readonly notifyLogin = false) {}
  private otpDigest(value: string): string { return createHmac('sha256', this.otpSecret).update(value).digest('hex'); }

  async requestCode(email: string, purpose: 'register' | 'reset', password?: string): Promise<void> {
    await this.repository.mutate(email, async saved => {
      const user: UserRecord | undefined = saved ?? (password ? {
        id: randomUUID(), email, passwordHash: await argon2.hash(password, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 }),
        verified: false, sessions: [], failures: 0, lockedUntil: 0,
        finance: { accounts: [], transactions: [], budgets: [] },
      } satisfies UserRecord : undefined);
      const eligible = user && (purpose === 'reset' ? user.verified : !user.verified);
      if (!eligible || !user || (user.otp && this.now() - user.otp.sentAt < 60_000)) return { user, result: undefined };
      const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
      const otp = { purpose, hash: this.otpDigest(`${user.id}:${purpose}:${code}`), expiresAt: this.now() + OTP_LIFETIME, attempts: 0, sentAt: this.now() };
      // Delivery must succeed before committing the challenge. Do not log the code.
      await this.sendOtp(email, code, purpose);
      return { user: { ...user, otp }, result: undefined };
    });
  }

  async verify(email: string, code: string, password?: string): Promise<void> {
    const accepted = await this.repository.mutate(email, async user => {
      const otp = user?.otp;
      const purpose = password ? 'reset' : 'register';
      if (!user || !otp || otp.purpose !== purpose || otp.expiresAt <= this.now() || otp.attempts >= 5) return { user, result: false };
      const matches = timingSafeEqual(Buffer.from(otp.hash, 'hex'), Buffer.from(this.otpDigest(`${user.id}:${purpose}:${code}`), 'hex'));
      if (!matches) return { user: { ...user, otp: { ...otp, attempts: otp.attempts + 1 } }, result: false };
      const passwordHash = password ? await argon2.hash(password, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 }) : user.passwordHash;
      return { user: { ...user, verified: true, passwordHash, otp: undefined, sessions: [], failures: 0, lockedUntil: 0 }, result: true };
    });
    if (!accepted) throw new ApiError(400, 'INVALID_OTP', 'OTP không đúng, đã hết hạn hoặc đã dùng quá số lần cho phép.');
  }

  async login(email: string, password: string): Promise<{ token: string; expiresAt: number }> {
    const result = await this.repository.mutate<{ token: string; expiresAt: number } | undefined>(email, async user => {
      if (!user || user.lockedUntil > this.now()) {
        await argon2.verify(await this.dummyHash, password);
        return { user, result: undefined };
      }
      if (!await argon2.verify(user.passwordHash, password) || !user.verified) {
        const failures = (user.lockedUntil > 0 ? 0 : user.failures) + 1;
        return { user: { ...user, failures, lockedUntil: failures >= 5 ? this.now() + 15 * 60_000 : 0 }, result: undefined };
      }
      const token = randomBytes(32).toString('base64url');
      const expiresAt = this.now() + SESSION_LIFETIME;
      const sessions = [...user.sessions.filter(item => item.expiresAt > this.now()).slice(-4), { hash: digest(token), expiresAt }];
      const updated = { ...user, sessions, failures: 0, lockedUntil: 0 };
      return { user: this.notifyLogin ? queueLogin(updated, this.now()) : updated, result: { token, expiresAt } };
    });
    if (!result) throw failure();
    return result;
  }

  async withSession<T>(token: string, operation: (user: UserRecord) => Promise<{ user?: UserRecord; result: T }>): Promise<T> {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw failure();
    const hash = digest(token);
    const saved = await this.repository.findSession(hash);
    if (!saved) throw failure();
    return this.repository.mutate(saved.email, async user => {
      if (!user || !user.verified || !user.sessions.some(item => item.hash === hash && item.expiresAt > this.now())) throw failure();
      return operation(user);
    });
  }
}
